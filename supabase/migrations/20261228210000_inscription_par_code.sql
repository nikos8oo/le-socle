-- ============ Inscription par code, sans e-mail ============
-- Un seul champ code : code de la salle (adhérent) ou code owner / coach, le même que dans l'Academy.
-- Le compte est créé par la fonction serveur `signup`, qui compte les essais.
create table public.code_attempts (id bigint generated always as identity primary key, ip text not null, at timestamptz not null default now());
create index code_attempts_at on public.code_attempts(at);
create table public.used_codes (code text primary key, user_id uuid not null references auth.users(id) on delete cascade, box_id uuid not null references public.boxes(id) on delete cascade, created_at timestamptz not null default now());
alter table public.code_attempts enable row level security;
alter table public.used_codes enable row level security;
revoke all on public.code_attempts, public.used_codes from public, anon, authenticated;

create function public.signup_gate(p_ip text) returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) filter (where ip = p_ip) < 20 and count(*) < 300 from public.code_attempts where at > now() - interval '1 hour';
$$;
create function public.signup_log(p_ip text) returns void language sql security definer set search_path = '' as $$
  delete from public.code_attempts where at < now() - interval '1 day';
  insert into public.code_attempts(ip) values (p_ip);
$$;

-- Ce qu'ouvre un code. p_academy : réponse de link_check_code (null si inconnu là-bas)
create function public.code_info(p_code text, p_academy jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.boxes; k text := upper(trim(p_code));
begin
  select * into b from public.boxes where join_code = k;
  if b.id is not null then
    if b.status in ('suspendue', 'archivee') then return jsonb_build_object('error', 'Cette salle n''est pas ouverte en ce moment.'); end if;
    if not b.booking_module then return jsonb_build_object('error', b.name || ' n''a pas encore ouvert son espace adhérents.'); end if;
    return jsonb_build_object('box_id', b.id, 'box_name', b.name, 'role', 'adherent');
  end if;
  if p_academy is null or p_academy = 'null'::jsonb then return jsonb_build_object('error', 'Code inconnu. Vérifie-le auprès de ta salle.', 'unknown', true); end if;
  if (p_academy->>'solo')::boolean then return jsonb_build_object('error', 'Ce code ouvre l''Academy. DS Box est réservée aux salles.'); end if;
  select * into b from public.boxes where id = (p_academy->>'socle_box_id')::uuid;
  if b.id is null then return jsonb_build_object('error', 'Cette salle n''est pas encore ouverte dans DS Box. Préviens Drill''s & Skills.'); end if;
  if b.status in ('suspendue', 'archivee') then return jsonb_build_object('error', 'Cette salle n''est pas ouverte en ce moment.'); end if;
  return jsonb_build_object('box_id', b.id, 'box_name', b.name, 'role', p_academy->>'kind', 'used', exists (select 1 from public.used_codes where code = k));
end; $$;

-- Rattache un compte à sa salle. Tout ou rien.
create function public.claim_code(p_user uuid, p_code text, p_academy jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i jsonb := public.code_info(p_code, p_academy); k text := upper(trim(p_code)); b uuid; r text; nm text; mail text; c uuid; made boolean := false; ids uuid[];
begin
  if i ? 'error' then raise exception '%', i->>'error'; end if;
  b := (i->>'box_id')::uuid; r := i->>'role';
  select left(coalesce(nullif(trim(p.full_name), ''), split_part(u.email, '@', 1)), 60), lower(u.email) into nm, mail from auth.users u left join public.profiles p on p.id = u.id where u.id = p_user;
  if mail is null then raise exception 'Compte introuvable'; end if;

  if r = 'adherent' then
    if exists (select 1 from public.box_members where box_id = b and user_id = p_user) then return i; end if;
    insert into public.members(box_id, name, joined, user_id, email) values (b, nm, current_date, p_user, mail) on conflict (box_id, user_id) where user_id is not null do nothing;
    insert into public.box_members(box_id, user_id, role) values (b, p_user, 'adherent');
    return i;
  end if;

  -- code owner ou coach : une seule personne, la même que dans l'Academy si elle y est déjà inscrite
  if p_academy->>'email' is not null and lower(p_academy->>'email') <> mail then raise exception 'Ce code est déjà utilisé dans l''Academy avec une autre adresse. Utilise la même adresse ici.'; end if;
  insert into public.used_codes(code, user_id, box_id) values (k, p_user, b) on conflict do nothing;
  if not exists (select 1 from public.used_codes where code = k and user_id = p_user) then raise exception 'Ce code a déjà été utilisé. Demande un nouveau code.'; end if;

  if r = 'coach' then
    select id into c from public.coaches where id = (p_academy->>'coach_id')::uuid and box_id = b;
    if c is null then
      select array_agg(x.id) into ids from public.coaches x where x.box_id = b and private.norm_name(x.name) in (private.norm_name(nm), private.norm_name(split_part(nm, ' ', 1)), private.norm_name(p_academy->>'label'))
        and not exists (select 1 from public.box_members m where m.coach_id = x.id);
      if array_length(ids, 1) = 1 then c := ids[1]; end if;
    end if;
    if c is null then insert into public.coaches(box_id, name) values (b, nm) returning id into c; made := true; end if;
    if exists (select 1 from public.box_members where coach_id = c and user_id <> p_user) then raise exception 'Cette fiche coach est déjà reliée à un autre compte. Préviens ton owner.'; end if;
  end if;
  insert into public.box_members(box_id, user_id, role, coach_id) values (b, p_user, r, c)
    on conflict (box_id, user_id) do update set role = case when public.box_members.role = 'owner' then 'owner' else excluded.role end, coach_id = coalesce(excluded.coach_id, public.box_members.coach_id);
  return i || jsonb_build_object('coach_id', c, 'coach_name', nm);
end; $$;

-- Lien d'invitation déjà envoyé : même inscription directe, le jeton du lien remplace le code
create function public.claim_invitation(p_user uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.invitations;
begin
  select * into v from public.invitations where token = p_token and accepted_at is null for update;
  if v.id is null then raise exception 'Invitation introuvable ou déjà utilisée'; end if;
  if lower(v.email) <> (select lower(email) from auth.users where id = p_user) then raise exception 'Utilise l''adresse e-mail qui a reçu l''invitation'; end if;
  insert into public.box_members(box_id, user_id, role, coach_id) values (v.box_id, p_user, v.role, v.coach_id)
    on conflict (box_id, user_id) do update set role = excluded.role, coach_id = excluded.coach_id;
  update public.invitations set accepted_at = now() where id = v.id;
  return jsonb_build_object('box_id', v.box_id, 'role', v.role);
end; $$;

revoke all on function public.signup_gate(text), public.signup_log(text), public.code_info(text, jsonb), public.claim_code(uuid, text, jsonb), public.claim_invitation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.signup_gate(text), public.signup_log(text), public.code_info(text, jsonb), public.claim_code(uuid, text, jsonb), public.claim_invitation(uuid, uuid) to service_role;
