-- Septième critère « Respect de la Charte » (point cha1) ajouté à la fiche : données de démo complétées.
do $$
declare src text := pg_get_functiondef('public.admin_create_demo()'::regprocedure);
begin
  if position('"cha1"' in src) = 0 then
    if position('"mev3":' in src) = 0 then raise exception 'repère introuvable dans admin_create_demo'; end if;
    execute regexp_replace(src, '("mev3":[12])\}', '\1,"cha1":2}', 'g');
  end if;
  update public.observations o set scores = o.scores || '{"cha1":2}'::jsonb
    from public.boxes b where b.id = o.box_id and b.is_demo and o.scores ? 'mev3' and not o.scores ? 'cha1';
end $$;
