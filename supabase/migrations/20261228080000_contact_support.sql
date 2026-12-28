-- « Contacter le support » : numéro WhatsApp de Drill's & Skills (une seule ligne), saisi dans la console admin.
-- Lisible par les owners, les coachs et l'admin plateforme ; pas par les adhérents. Vide = bouton masqué.
create table if not exists public.support_contact (
  id boolean primary key default true check (id),
  whatsapp text,
  updated_at timestamptz not null default now()
);
alter table public.support_contact enable row level security;
revoke all on public.support_contact from anon;
grant select, insert, update on public.support_contact to authenticated;

create policy "support : équipe lit" on public.support_contact for select to authenticated using (
  private.is_platform_admin()
  or exists (select 1 from public.box_members m where m.user_id = (select auth.uid()) and m.role in ('owner', 'coach')));
create policy "support : admin crée" on public.support_contact for insert to authenticated with check (private.is_platform_admin());
create policy "support : admin modifie" on public.support_contact for update to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());
