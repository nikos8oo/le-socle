-- Primes à la transformation décidées par l'owner. Table à part : les fiches coachs sont lisibles par toute l'équipe,
-- le montant d'une prime ne doit l'être que par l'owner.
create table if not exists public.coach_bonuses (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references public.boxes(id) on delete cascade,
  coach_id uuid not null references public.coaches(id) on delete cascade,
  day date not null default current_date,
  amount_cents int not null check (amount_cents > 0 and amount_cents <= 1000000),
  reason text,
  paid_on date,
  created_at timestamptz not null default now()
);
create index if not exists coach_bonuses_box on public.coach_bonuses(box_id, day);
create index if not exists coach_bonuses_coach on public.coach_bonuses(coach_id);
alter table public.coach_bonuses enable row level security;
revoke all on public.coach_bonuses from anon;
grant select, insert, update, delete on public.coach_bonuses to authenticated;
create policy "primes : owner" on public.coach_bonuses for all to authenticated using (private.is_owner(box_id))
  with check (private.is_owner(box_id) and exists (select 1 from public.coaches c where c.id = coach_id and c.box_id = coach_bonuses.box_id));

-- Salle de démo : une prime payée et une à verser, plus l'évaluation prévue d'un coach en formation
do $$
declare src text := pg_get_functiondef('public.admin_create_demo()'::regprocedure); mark text := '  update public.coaches set last_review =';
begin
  if position('coach_bonuses' in src) = 0 then
    if position(mark in src) = 0 then raise exception 'repère introuvable dans admin_create_demo'; end if;
    execute replace(src, mark, $add$  insert into public.coach_bonuses(box_id, coach_id, day, amount_cents, reason, paid_on) values
    (b, c_hugo, current_date - 32, 10000, 'Transformation du mois', current_date - 25), (b, c_lea, current_date - 2, 8000, 'Transformation du mois', null);
  insert into public.reminders(box_id, title, due) values (b, 'Évaluer un cours de Mehdi', current_date + 6);
$add$ || mark);
  end if;
end $$;

-- Démos déjà créées
insert into public.coach_bonuses(box_id, coach_id, day, amount_cents, reason, paid_on)
select c.box_id, c.id, current_date - 2, 8000, 'Transformation du mois', null
from public.coaches c join public.boxes b on b.id = c.box_id
where b.is_demo and c.name = 'Léa' and not exists (select 1 from public.coach_bonuses x where x.box_id = c.box_id);
