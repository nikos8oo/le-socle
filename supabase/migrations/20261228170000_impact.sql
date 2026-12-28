-- ============ Impact de la formation : avant / après, essais amenés, rétention ============

-- « Comment tu nous as connus ? » et, si c'est un coach qui a fait venir la personne, lequel
alter table public.trials add column source text check (source in ('bouche', 'google', 'instagram', 'passage', 'evenement', 'coach', 'autre'));
alter table public.trials add column brought_by uuid references public.coaches(id) on delete set null;
-- le coach pose la question à l'essai : il peut noter la réponse
drop trigger guard_trials on public.trials;
create trigger guard_trials before update on public.trials for each row execute function private.guard_coach_update('result', 'prospect', 'source', 'brought_by');
create index trials_brought_by on public.trials(brought_by);

-- Premier jour de l'accompagnement : sépare l'avant de l'après. Réservé à l'admin.
alter table public.boxes add column support_start date;
grant select (support_start) on public.boxes to authenticated;
do $$
declare src text := pg_get_functiondef('private.guard_box_admin_columns()'::regprocedure); k text := 'new.admin_notes is distinct from old.admin_notes';
begin
  if position(k in src) = 0 then raise exception 'repère introuvable dans guard_box_admin_columns'; end if;
  execute replace(src, k, k || ' or new.support_start is distinct from old.support_start');
end $$;

-- Rétention : sur les personnes venues un mois, combien sont revenues le mois suivant.
-- Calculée dans le navigateur à l'import ; seuls ces totaux sont enregistrés, jamais les noms.
create table public.box_retention (
  box_id uuid not null references public.boxes(id) on delete cascade,
  month date not null check (extract(day from month) = 1),   -- mois de départ (M), comparé à M+1
  active int not null check (active >= 0),
  kept int not null check (kept between 0 and active),
  primary key (box_id, month)
);
alter table public.box_retention enable row level security;
revoke all on public.box_retention from anon;
create policy "rétention : owner" on public.box_retention for all to authenticated using (private.is_owner(box_id)) with check (private.is_owner(box_id));

-- Avant : les 90 jours qui précèdent l'accompagnement. Après : depuis le début, 90 derniers jours au plus.
create function public.box_impact(p_box uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
declare t date := (now() at time zone 'Europe/Paris')::date; s date; a0 date; m0 date;
begin
  if not private.is_owner(p_box) then raise exception 'Réservé à l''owner de la salle'; end if;
  select support_start into s from public.boxes where id = p_box;
  if s is null then return null; end if;
  a0 := greatest(s, t - 90); m0 := date_trunc('month', s)::date;
  return json_build_object(
    'start', s, 'days', greatest(t - a0 + 1, 0),
    'trials', (select json_build_object(
        'b_all', count(*) filter (where x.day >= s - 90 and x.day < s),
        'b_signed', count(*) filter (where x.day >= s - 90 and x.day < s and x.result = 'oui'),
        'b_done', count(*) filter (where x.day >= s - 90 and x.day < s and x.result <> 'att'),
        'a_all', count(*) filter (where x.day >= a0 and x.day <= t),
        'a_signed', count(*) filter (where x.day >= a0 and x.day <= t and x.result = 'oui'),
        'a_done', count(*) filter (where x.day >= a0 and x.day <= t and x.result <> 'att'))
      from public.trials x where x.box_id = p_box),
    -- un mois à cheval sur le début n'est compté ni avant ni après
    'retention', (select json_build_object(
        'b_active', coalesce(sum(r.active) filter (where r.month + interval '2 months' <= m0), 0),
        'b_kept', coalesce(sum(r.kept) filter (where r.month + interval '2 months' <= m0), 0),
        'a_active', coalesce(sum(r.active) filter (where r.month >= m0), 0),
        'a_kept', coalesce(sum(r.kept) filter (where r.month >= m0), 0))
      from public.box_retention r where r.box_id = p_box),
    'coaches', (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name,
        'b_signed', q.b_signed, 'b_done', q.b_done, 'a_signed', q.a_signed, 'a_done', q.a_done,
        'brought', (select count(*) from public.trials y where y.brought_by = c.id and y.day >= a0 and y.day <= t),
        'first', e.first, 'last', e.last) order by c.name), '[]'::json)
      from public.coaches c
      cross join lateral (select
          count(*) filter (where x.day >= s - 90 and x.day < s and x.result = 'oui') b_signed,
          count(*) filter (where x.day >= s - 90 and x.day < s and x.result <> 'att') b_done,
          count(*) filter (where x.day >= a0 and x.day <= t and x.result = 'oui') a_signed,
          count(*) filter (where x.day >= a0 and x.day <= t and x.result <> 'att') a_done
        from public.trials x where x.coach_id = c.id) q
      cross join lateral (select
          (array_agg(o.scores order by o.day, o.created_at))[1] as first,
          case when count(*) > 1 then (array_agg(o.scores order by o.day desc, o.created_at desc))[1] end as last
        from public.observations o where o.coach_id = c.id and o.scores <> '{}'::jsonb) e
      where c.box_id = p_box));
end; $$;
revoke all on function public.box_impact(uuid) from public, anon;
grant execute on function public.box_impact(uuid) to authenticated;

-- Console : rétention en plus, sur les trois derniers mois connus
drop function public.admin_box_quality();
create function public.admin_box_quality() returns table(box_id uuid, signed int, finished int, eval_ok int, eval_total int, ret_active int, ret_kept int)
language plpgsql stable security definer set search_path = '' as $$
declare t date := (now() at time zone 'Europe/Paris')::date;
begin
  if not private.is_platform_admin() then raise exception 'Réservé à l''administrateur Drill''s & Skills'; end if;
  return query
  select b.id,
    (select count(*)::int from public.trials x where x.box_id = b.id and x.day >= t - 90 and x.result = 'oui'),
    (select count(*)::int from public.trials x where x.box_id = b.id and x.day >= t - 90 and x.result in ('oui', 'non')),
    coalesce(e.ok, 0), coalesce(e.total, 0), coalesce(r.active, 0), coalesce(r.kept, 0)
  from public.boxes b
  left join lateral (
    select count(*) filter (where s.value = '2')::int ok, count(*) filter (where s.value in ('1', '2'))::int total
    from (select distinct on (o.coach_id) o.scores from public.observations o
          where o.box_id = b.id and o.scores <> '{}'::jsonb order by o.coach_id, o.day desc, o.created_at desc) l
    cross join lateral jsonb_each_text(l.scores) s
  ) e on true
  left join lateral (
    select sum(l.active)::int active, sum(l.kept)::int kept
    from (select k.active, k.kept from public.box_retention k where k.box_id = b.id order by k.month desc limit 3) l
  ) r on true;
end; $$;
revoke all on function public.admin_box_quality() from public, anon;
grant execute on function public.admin_box_quality() to authenticated;

-- Academy : le coach voit aussi les essais qu'il a amenés et son point de départ.
-- Moins de 10 essais terminés en 90 jours : on élargit à 180 jours, le chiffre est plus solide.
create or replace function public.academy_coach_stats(p_key text, p_coach uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
declare t date := (now() at time zone 'Europe/Paris')::date; n int := 90; s date;
begin
  perform private.check_academy_key(p_key);
  select b.support_start into s from public.coaches c join public.boxes b on b.id = c.box_id where c.id = p_coach;
  if (select count(*) from public.trials x where x.coach_id = p_coach and x.day >= t - 90 and x.result <> 'att') < 10 then n := 180; end if;
  return (
    select json_build_object(
      'name', c.name, 'days', n,
      'signed', (select count(*) from public.trials x where x.coach_id = c.id and x.day >= t - n and x.result = 'oui'),
      'finished', (select count(*) from public.trials x where x.coach_id = c.id and x.day >= t - n and x.result <> 'att'),
      'brought', (select count(*) from public.trials x where x.brought_by = c.id and x.day >= t - n),
      'before', case when s is not null then (select json_build_object('signed', count(*) filter (where x.result = 'oui'), 'finished', count(*))
        from public.trials x where x.coach_id = c.id and x.day >= s - 90 and x.day < s and x.result <> 'att') end,
      'review', (
        select json_build_object('day', o.day,
          'ok', (select count(*) from jsonb_each_text(o.scores) v where v.value = '2'),
          'total', (select count(*) from jsonb_each_text(o.scores) v where v.value in ('1', '2')))
        from public.observations o where o.coach_id = c.id and o.scores <> '{}'::jsonb order by o.day desc, o.created_at desc limit 1),
      'first_review', (
        select json_build_object('day', o.day,
          'ok', (select count(*) from jsonb_each_text(o.scores) v where v.value = '2'),
          'total', (select count(*) from jsonb_each_text(o.scores) v where v.value in ('1', '2')))
        from public.observations o where o.coach_id = c.id and o.scores <> '{}'::jsonb order by o.day, o.created_at limit 1))
    from public.coaches c where c.id = p_coach);
end; $$;

-- Démo : accompagnement commencé il y a 60 jours, essais et rétention en progrès
create function private.demo_impact(b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; k int; d date; after boolean; c uuid; first_scores jsonb;
begin
  if not exists (select 1 from public.boxes where id = b and is_demo) then return; end if;
  select array_agg(id order by name) into ids from public.coaches where box_id = b;
  update public.boxes set support_start = current_date - 60 where id = b;
  delete from public.trials where box_id = b;
  for k in 1..75 loop
    d := current_date - 2 * k; after := d >= current_date - 60; c := ids[1 + k % array_length(ids, 1)];
    insert into public.trials(box_id, day, prospect, coach_id, result, source, brought_by) values (b, d,
      (array['Julie','Karim','Emma','Lucas','Chloé','Nathan','Inès','Hugo','Manon','Théo'])[1 + k % 10] || ' ' || chr(65 + (k * 7) % 26) || '.', c,
      case when k <= 2 then 'att' when (k * 7) % 10 < (case when after then 7 else 5 end) then 'oui' else 'non' end,
      (array['bouche','google','bouche','instagram','coach','passage','google','evenement'])[1 + k % 8],
      case when k % 8 = 4 then ids[1 + (k / 8) % array_length(ids, 1)] end);
  end loop;
  -- premier cours évalué au départ, un peu moins bon que le dernier
  foreach c in array ids loop
    select o.scores || '{"cor1":1,"cor2":1,"mev2":1,"grp2":1}'::jsonb into first_scores from public.observations o where o.coach_id = c order by o.day desc limit 1;
    if first_scores is not null then
      insert into public.observations(box_id, coach_id, observer, day, scores, note) values (b, c, 'Drill''s & Skills', least(current_date - 60, (select min(day) from public.observations where coach_id = c) - 1), first_scores, 'Point de départ de l''accompagnement');
    end if;
  end loop;
  delete from public.box_retention where box_id = b;
  insert into public.box_retention(box_id, month, active, kept)
    select b, (date_trunc('month', current_date) - make_interval(months => m))::date, a, x from (values (6, 74, 65), (5, 73, 64), (4, 75, 66), (2, 77, 71), (1, 79, 74)) v(m, a, x);
end; $$;
revoke all on function private.demo_impact(uuid) from public, anon, authenticated;

do $$
declare src text := pg_get_functiondef('public.admin_create_demo()'::regprocedure); k text := E'  return b;\nend'; r record;
begin
  if position(k in src) = 0 then raise exception 'repère introuvable dans admin_create_demo'; end if;
  execute replace(src, k, E'  perform private.demo_impact(b);\n' || k);
  for r in select id from public.boxes where is_demo loop perform private.demo_impact(r.id); end loop;
end $$;
