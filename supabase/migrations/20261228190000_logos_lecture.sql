-- L'envoi d'un logo (avec remplacement) et sa suppression exigent aussi le droit de lire le dossier :
-- sans cette règle, tout envoi était refusé (« new row violates row-level security policy »).
create policy "logos : owner lit" on storage.objects for select to authenticated
  using (bucket_id = 'box-logos' and private.is_owner(((storage.foldername(name))[1])::uuid));
