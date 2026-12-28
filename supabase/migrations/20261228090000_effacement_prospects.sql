-- RGPD : un an après une séance d'essai sans inscription, le nom du prospect est effacé.
-- L'essai (date, coach, résultat) reste, pour garder les taux de transformation.
create extension if not exists pg_cron;

create or replace function private.erase_old_prospects() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.trials set prospect = null
   where result <> 'oui' and prospect is not null and day < current_date - interval '1 year';
  -- le journal de la salle reprend aussi ces noms
  update public.journal set text = 'Essai ajouté'
   where text like 'Essai ajouté : %' and created_at < now() - interval '1 year';
  update public.journal set text = 'Fait : relance après un essai'
   where text like 'Fait : Relancer % après son essai' and created_at < now() - interval '1 year';
end $$;
revoke execute on function private.erase_old_prospects() from public, anon, authenticated;

select cron.schedule('effacement-prospects', '17 3 * * *', 'select private.erase_old_prospects()');
