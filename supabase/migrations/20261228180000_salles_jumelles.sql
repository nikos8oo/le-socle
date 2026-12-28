-- ============ Une salle créée ici l'est aussi dans l'Academy, et inversement ============
-- Le lien est gardé par l'Academy (boxes.socle_box_id). Chaque sens a sa clé : la clé reste dans le coffre
-- de celui qui appelle, l'autre n'en garde que l'empreinte.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'academy_call_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'academy_call_key');
  end if;
end $$;

create function private.norm_name(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(translate(coalesce(t, ''), 'àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '[^a-z0-9]', '', 'g');
$$;

-- Box → Academy. p_create : crée la salle et ses codes si besoin, un code par fiche coach. Sinon, simple état.
-- p_rename : recopie le nom et la ville.
create function public.admin_sync_academy(p_box uuid, p_create boolean default false, p_rename boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.boxes; r extensions.http_response;
begin
  if not private.is_platform_admin() then raise exception 'Réservé à l''administrateur Drill''s & Skills'; end if;
  select * into b from public.boxes where id = p_box;
  if b.id is null then raise exception 'Salle introuvable'; end if;
  if b.is_demo then raise exception 'Une salle de démo n''est pas recopiée dans l''Academy'; end if;
  begin
    perform set_config('http.timeout_msec', '8000', true);
    r := extensions.http(('POST', 'https://gxjczriuuqbfvawzbbsq.supabase.co/rest/v1/rpc/link_upsert_box',
      array[extensions.http_header('apikey', 'sb_publishable_2TYqLGXVZIQyh-nU-MMFFA__gU-M5av')], 'application/json',
      jsonb_build_object('p_key', (select decrypted_secret from vault.decrypted_secrets where name = 'academy_call_key'),
        'p_socle', b.id, 'p_name', b.name, 'p_city', b.city, 'p_create', p_create, 'p_rename', p_rename,
        'p_coaches', case when p_create then (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.created_at, c.name), '[]') from public.coaches c where c.box_id = b.id) else '[]'::jsonb end)::text)::extensions.http_request);
  exception when others then raise exception 'L''Academy ne répond pas, réessaie dans un instant';
  end;
  if r.status not between 200 and 299 then raise exception 'L''Academy a refusé la demande (code %)', r.status; end if;
  return r.content::jsonb;
end; $$;
revoke all on function public.admin_sync_academy(uuid, boolean, boolean) from public, anon;
grant execute on function public.admin_sync_academy(uuid, boolean, boolean) to authenticated;

-- Academy → Box : retrouve la salle (lien, sinon même nom pas encore relié) ou la crée, avec ses fiches coach.
create function public.academy_upsert_box(p_key text, p_id uuid, p_taken uuid[], p_name text, p_city text, p_coaches jsonb, p_email text, p_rename boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b uuid; made boolean := false; found_ids uuid[]; x jsonb; c uuid; used uuid[] := '{}'; links jsonb := '[]'; invited boolean := false;
begin
  perform private.check_academy_key(p_key);
  select id into b from public.boxes where id = p_id;
  if b is not null and p_rename then
    update public.boxes set name = left(trim(p_name), 60), city = coalesce(nullif(trim(p_city), ''), city) where id = b;
  end if;
  if b is null then
    select array_agg(id) into found_ids from public.boxes
      where not is_demo and status <> 'archivee' and not (id = any(coalesce(p_taken, '{}'))) and private.norm_name(name) = private.norm_name(p_name);
    if array_length(found_ids, 1) = 1 then b := found_ids[1];
      update public.boxes set city = coalesce(city, nullif(trim(p_city), '')) where id = b;
    else
      insert into public.boxes(name, city, created_by) values (left(trim(p_name), 60), nullif(trim(p_city), ''), (select user_id from public.platform_admins limit 1)) returning id into b;
      insert into public.box_private(box_id) values (b);
      made := true;
    end if;
  end if;
  for x in select * from jsonb_array_elements(coalesce(p_coaches, '[]')) loop
    c := null;
    select id into c from public.coaches where box_id = b and not (id = any(used)) and private.norm_name(name) = private.norm_name(x->>'name') limit 1;
    if c is null then insert into public.coaches(box_id, name) values (b, left(trim(x->>'name'), 60)) returning id into c; end if;
    used := used || c;
    links := links || jsonb_build_object('code', x->>'code', 'id', c);
  end loop;
  if nullif(trim(p_email), '') is not null and not exists (select 1 from public.invitations where box_id = b and email = lower(trim(p_email)) and role = 'owner') then
    insert into public.invitations(box_id, email, role, created_by) values (b, lower(trim(p_email)), 'owner', (select user_id from public.platform_admins limit 1));
    invited := true;
  end if;
  return jsonb_build_object('id', b, 'created', made, 'coaches', links, 'invited', invited);
end; $$;
revoke all on function public.academy_upsert_box(text, uuid, uuid[], text, text, jsonb, text, boolean) from public, authenticated;
grant execute on function public.academy_upsert_box(text, uuid, uuid[], text, text, jsonb, text, boolean) to anon;
