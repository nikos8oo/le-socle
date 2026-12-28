-- La fiche d'évaluation devient celle du Note Book Coach 2.0 (14 points, 2 niveaux, voir src/lib/method.js).
-- Seules des salles de démo avaient des évaluations à l'ancien format (7 critères notés sur 3) : on les remplace.
do $$
declare src text := pg_get_functiondef('public.admin_create_demo()'::regprocedure); r record;
begin
  for r in select * from (values
    ('{"ens":3,"obs":3,"cor":2,"grp":3,"pre":3,"mev":2,"cha":3}', '{"ens1":2,"ens2":2,"obs1":2,"obs2":2,"cor1":2,"cor2":2,"cor3":1,"grp1":2,"grp2":2,"pre1":2,"pre2":2,"mev1":1,"mev2":2,"mev3":2}'),
    ('{"ens":2,"obs":3,"cor":3,"grp":2,"pre":3,"mev":2,"cha":3}', '{"ens1":2,"ens2":1,"obs1":2,"obs2":2,"cor1":2,"cor2":2,"cor3":2,"grp1":1,"grp2":2,"pre1":2,"pre2":2,"mev1":2,"mev2":2,"mev3":1}'),
    ('{"ens":2,"obs":2,"cor":2,"grp":2,"pre":3,"mev":2,"cha":2}', '{"ens1":1,"ens2":2,"obs1":2,"obs2":1,"cor1":2,"cor2":1,"cor3":1,"grp1":1,"grp2":2,"pre1":2,"pre2":2,"mev1":2,"mev2":1,"mev3":2}'),
    ('{"ens":1,"obs":2,"cor":1,"grp":2,"pre":3,"mev":1,"cha":2}', '{"ens1":1,"ens2":1,"obs1":2,"obs2":1,"cor1":1,"cor2":1,"cor3":1,"grp1":1,"grp2":2,"pre1":2,"pre2":2,"mev1":1,"mev2":1,"mev3":2}')) v(old, new)
  loop
    if position(r.old in src) = 0 then raise exception 'repère introuvable dans admin_create_demo : %', r.old; end if;
    src := replace(src, r.old, r.new);
    update public.observations o set scores = r.new::jsonb from public.boxes b where b.id = o.box_id and b.is_demo and o.scores = r.old::jsonb;
  end loop;
  execute src;
end $$;
