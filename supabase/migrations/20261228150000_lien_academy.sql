-- Lien avec Drill's & Skills Academy : le coach voit ses deux chiffres (transformation, évaluation) sur son profil de formation.
-- Appelé uniquement par la fonction serveur `box-stats` de l'Academy, avec une clé dont seule l'empreinte est gardée ici.
create table private.academy_link (
  id boolean primary key default true check (id),
  key_hash text not null
);
revoke all on private.academy_link from public, anon, authenticated;

create function private.check_academy_key(p_key text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.academy_link where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end; $$;
revoke all on function private.check_academy_key(text) from public, anon, authenticated;

-- Fiches coach à proposer à l'admin de l'Academy
create function public.academy_coaches(p_key text) returns table(id uuid, name text, box_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.check_academy_key(p_key);
  return query select c.id, c.name, b.name from public.coaches c join public.boxes b on b.id = c.box_id order by b.is_demo, b.name, c.name;
end; $$;

-- Chiffres d'un coach : mêmes calculs que Séances d'essai (90 jours, essais terminés) et que la fiche d'évaluation (points « Efficace »).
-- Ni nom de prospect, ni note d'observation. null si la fiche n'existe plus.
create function public.academy_coach_stats(p_key text, p_coach uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
declare t date := (now() at time zone 'Europe/Paris')::date;
begin
  perform private.check_academy_key(p_key);
  return (
    select json_build_object(
      'name', c.name,
      'signed', (select count(*) from public.trials x where x.coach_id = c.id and x.day >= t - 90 and x.result = 'oui'),
      'finished', (select count(*) from public.trials x where x.coach_id = c.id and x.day >= t - 90 and x.result in ('oui', 'non')),
      'review', (
        select json_build_object('day', o.day,
          'ok', (select count(*) from jsonb_each_text(o.scores) s where s.value = '2'),
          'total', (select count(*) from jsonb_each_text(o.scores) s where s.value in ('1', '2')))
        from public.observations o where o.coach_id = c.id and o.scores <> '{}'::jsonb order by o.day desc, o.created_at desc limit 1))
    from public.coaches c where c.id = p_coach);
end; $$;

revoke all on function public.academy_coaches(text), public.academy_coach_stats(text, uuid) from public, authenticated;
grant execute on function public.academy_coaches(text), public.academy_coach_stats(text, uuid) to anon;
