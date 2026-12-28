-- Espace personnalisé : couleurs de la salle (null = couleurs Drill's & Skills)
alter table public.boxes add column brand_color text check (brand_color ~ '^#[0-9a-f]{6}$');  -- boutons, liens, repères
alter table public.boxes add column brand_side text check (brand_side ~ '^#[0-9a-f]{6}$');    -- fond du menu
grant select (brand_color, brand_side) on public.boxes to authenticated;

-- Page d'invitation aux couleurs de la salle, avant la connexion : il faut le jeton secret du lien
create function public.invitation_brand(invite_token uuid) returns table(name text, logo_url text, brand_color text, brand_side text)
language sql stable security definer set search_path = '' as $$
  select b.name, b.logo_url, b.brand_color, b.brand_side
  from public.invitations i join public.boxes b on b.id = i.box_id
  where i.token = invite_token and i.accepted_at is null;
$$;
revoke all on function public.invitation_brand(uuid) from public;
grant execute on function public.invitation_brand(uuid) to anon, authenticated;

-- Console : les deux leviers de la formation, salle par salle (transformation sur 90 jours, dernière évaluation de chaque coach)
create function public.admin_box_quality() returns table(box_id uuid, signed int, finished int, eval_ok int, eval_total int)
language plpgsql stable security definer set search_path = '' as $$
declare t date := (now() at time zone 'Europe/Paris')::date;
begin
  if not private.is_platform_admin() then raise exception 'Réservé à l''administrateur Drill''s & Skills'; end if;
  return query
  select b.id,
    (select count(*)::int from public.trials x where x.box_id = b.id and x.day >= t - 90 and x.result = 'oui'),
    (select count(*)::int from public.trials x where x.box_id = b.id and x.day >= t - 90 and x.result in ('oui', 'non')),
    coalesce(e.ok, 0), coalesce(e.total, 0)
  from public.boxes b
  left join lateral (
    select count(*) filter (where s.value = '2')::int ok, count(*) filter (where s.value in ('1', '2'))::int total
    from (select distinct on (o.coach_id) o.scores from public.observations o
          where o.box_id = b.id and o.scores <> '{}'::jsonb order by o.coach_id, o.day desc, o.created_at desc) l
    cross join lateral jsonb_each_text(l.scores) s
  ) e on true;
end; $$;
revoke all on function public.admin_box_quality() from public, anon;
grant execute on function public.admin_box_quality() to authenticated;

-- La salle de démo montre un espace personnalisé
update public.boxes set brand_color = '#c9402b', brand_side = '#1f2a37' where is_demo;
do $$
declare src text := pg_get_functiondef('public.admin_create_demo()'::regprocedure); k text := 'insert into public.box_private(box_id) values (b);';
begin
  if position(k in src) = 0 then raise exception 'repère introuvable dans admin_create_demo'; end if;
  execute replace(src, k, 'update public.boxes set brand_color = ''#c9402b'', brand_side = ''#1f2a37'' where id = b;' || E'\n  ' || k);
end $$;
