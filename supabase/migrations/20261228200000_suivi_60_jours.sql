-- ============ Suivi des 60 premiers jours : démarre tout seul à chaque nouvelle inscription ============
alter table public.onboarding add column trial_id uuid references public.trials(id) on delete cascade;
alter table public.onboarding add column member_id uuid references public.members(id) on delete cascade;
create unique index onboarding_trial on public.onboarding(trial_id) where trial_id is not null;
create unique index onboarding_member on public.onboarding(member_id) where member_id is not null;

-- Étapes déjà dépassées de plus de 7 jours au démarrage (essais importés après coup) : marquées « passe », sans rappel
create function private.start_onboarding(p_box uuid, p_name text, p_day date, p_coach uuid, p_trial uuid, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_day < current_date - 60 or p_day > current_date + 60 then return; end if;
  insert into public.onboarding(box_id, member_name, start_day, coach_id, trial_id, member_id, steps)
  values (p_box, coalesce(nullif(trim(p_name), ''), 'Nouvel adhérent'), p_day, p_coach, p_trial, p_member,
    (select coalesce(jsonb_object_agg(k, 'passe'), '{}') from (values ('j1', 0), ('s1', 7), ('s2', 14), ('j30', 30), ('j60', 60)) v(k, n) where p_day + n < current_date - 7))
  on conflict do nothing;
end; $$;
revoke all on function private.start_onboarding(uuid, text, date, uuid, uuid, uuid) from public, anon, authenticated;

-- Essai transformé : suivi confié au coach de l'essai. Résultat corrigé : suivi retiré s'il n'a pas commencé.
create function private.onboarding_from_trial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.result = 'oui' and (tg_op = 'INSERT' or old.result <> 'oui') then
    perform private.start_onboarding(new.box_id, new.prospect, case when tg_op = 'INSERT' then new.day else greatest(new.day, current_date) end, new.coach_id, new.id, new.member_id);
  elsif tg_op = 'UPDATE' and new.result <> 'oui' and old.result = 'oui' then
    delete from public.onboarding o where o.trial_id = new.id and not exists (select 1 from jsonb_each_text(o.steps) s where s.value <> 'passe');
  elsif tg_op = 'UPDATE' and new.coach_id is distinct from old.coach_id then
    update public.onboarding set coach_id = new.coach_id where trial_id = new.id and coach_id is not distinct from old.coach_id;
  end if;
  return new;
end; $$;
create trigger trials_onboarding after insert or update of result, coach_id on public.trials for each row execute function private.onboarding_from_trial();

-- Première formule d'un nouvel adhérent (module réservations), sans passer par un essai
create function private.onboarding_from_sub() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return new; end if;
  if exists (select 1 from public.subscriptions s where s.member_id = new.member_id and s.id <> new.id and s.status in ('active', 'suspendue', 'terminee')) then return new; end if;
  select * into m from public.members where id = new.member_id;
  if m.joined >= current_date - 60 and not exists (select 1 from public.onboarding where member_id = m.id) then
    perform private.start_onboarding(new.box_id, m.name, greatest(new.start_date, m.joined), null, null, m.id);
  end if;
  return new;
end; $$;
-- « z » : après subscriptions_trial_converted, qui démarre déjà le suivi quand il y a eu un essai
create trigger subscriptions_z_onboarding after insert or update of status on public.subscriptions for each row execute function private.onboarding_from_sub();

-- Suivi terminé depuis longtemps : le prénom n'a plus à être gardé
do $$
declare src text := pg_get_functiondef('private.erase_old_prospects()'::regprocedure); k text := '-- le journal de la salle reprend aussi ces noms';
begin
  if position(k in src) = 0 then raise exception 'repère introuvable dans erase_old_prospects'; end if;
  execute replace(src, k, 'delete from public.onboarding where start_day < current_date - 180;' || E'\n  ' || k);
end $$;

-- ============ Avancée des coachs dans l'Academy, visible par l'owner ============
create function public.academy_progress(p_box uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r extensions.http_response;
begin
  if not private.is_owner(p_box) then raise exception 'Réservé à l''owner de la salle'; end if;
  if (select is_demo from public.boxes where id = p_box) then
    return jsonb_build_object('linked', true, 'coaches', (
      select jsonb_agg(jsonb_build_object('coach_id', c.id, 'name', c.name, 'joined', c.i < 4, 'done', (array[21, 14, 9, 0])[c.i], 'total', 30,
        'validated', (array[5, 3, 1, 0])[c.i], 'pending', (array[1, 0, 2, 0])[c.i], 'last', case when c.i < 4 then now() - make_interval(days => (array[1, 4, 16])[c.i]) end,
        'courses', jsonb_build_array(jsonb_build_object('title', 'Mois 1', 'done', (array[10, 10, 9, 0])[c.i], 'total', 10), jsonb_build_object('title', 'Mois 2', 'done', (array[10, 4, 0, 0])[c.i], 'total', 10), jsonb_build_object('title', 'Mois 3', 'done', (array[1, 0, 0, 0])[c.i], 'total', 10))) order by c.i)
      from (select id, name, row_number() over (order by name)::int i from public.coaches where box_id = p_box) c where c.i <= 4));
  end if;
  begin
    perform set_config('http.timeout_msec', '5000', true);
    r := extensions.http(('POST', 'https://gxjczriuuqbfvawzbbsq.supabase.co/rest/v1/rpc/link_box_progress',
      array[extensions.http_header('apikey', 'sb_publishable_2TYqLGXVZIQyh-nU-MMFFA__gU-M5av')], 'application/json',
      jsonb_build_object('p_key', (select decrypted_secret from vault.decrypted_secrets where name = 'academy_call_key'), 'p_socle', p_box)::text)::extensions.http_request);
  exception when others then raise exception 'L''Academy ne répond pas, réessaie dans un instant';
  end;
  if r.status not between 200 and 299 then raise exception 'L''Academy a refusé la demande (code %)', r.status; end if;
  return r.content::jsonb;
end; $$;
revoke all on function public.academy_progress(uuid) from public, anon;
grant execute on function public.academy_progress(uuid) to authenticated;

-- Démo : quelques nouveaux adhérents à différentes étapes
do $$
declare src text := pg_get_functiondef('private.demo_impact(uuid)'::regprocedure); k text := 'delete from public.box_retention where box_id = b;'; r record;
begin
  if position(k in src) = 0 then raise exception 'repère introuvable dans demo_impact'; end if;
  execute replace(src, k, $x$delete from public.onboarding where box_id = b;
  insert into public.onboarding(box_id, member_name, start_day, coach_id, steps)
    select b, v.n, current_date - v.d, ids[1 + v.i % array_length(ids, 1)], v.s::jsonb from (values
      ('Emma R.', 1, 0, '{}'), ('Karim B.', 8, 1, '{"j1":"fait"}'), ('Chloé D.', 16, 2, '{"j1":"fait","s1":"fait"}'),
      ('Nathan P.', 33, 3, '{"j1":"fait","s1":"fait","s2":"fait"}'), ('Inès L.', 47, 0, '{"j1":"fait","s1":"fait","s2":"fait","j30":"fait"}')) v(n, d, i, s);
  $x$ || k);
  for r in select id from public.boxes where is_demo loop
    delete from public.onboarding where box_id = r.id;
    insert into public.onboarding(box_id, member_name, start_day, coach_id, steps)
      select r.id, v.n, current_date - v.d, (select id from public.coaches where box_id = r.id order by name offset v.i limit 1), v.s::jsonb from (values
        ('Emma R.', 1, 0, '{}'), ('Karim B.', 8, 1, '{"j1":"fait"}'), ('Chloé D.', 16, 2, '{"j1":"fait","s1":"fait"}'),
        ('Nathan P.', 33, 3, '{"j1":"fait","s1":"fait","s2":"fait"}'), ('Inès L.', 47, 0, '{"j1":"fait","s1":"fait","s2":"fait","j30":"fait"}')) v(n, d, i, s);
  end loop;
end $$;
