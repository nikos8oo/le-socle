import { useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { JOURS, addDays, fmt, parse, today } from '../lib/dates'
import { PALETTE } from '../lib/method'
import { IGNORE, ROLES, coachDays, detect, findCoach, findTrials, findVisits, guessType, isSolo, isTrial, joinSheets, norm, plan, readFile, retention, sessions, topCoach } from '../lib/importSheet'
import { Modal } from './ui'

const NEW = '__new'
const isSet = (v) => v !== undefined && v !== null

/** Zone de dépôt : l'export Excel ou CSV du logiciel de réservation remplit le planning et la fréquentation. */
export default function ImportSheet(props) {
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sheet, setSheet] = useState(null)
  const input = useRef(null)

  async function take(list) {
    const files = [...(list || [])]
    if (!files.length) return
    setErr(''); setBusy(true)
    try {
      const parts = []
      for (const file of files) {
        const sheets = (await readFile(file)).filter((s) => s.length > 1)
        const d = detect(sheets)
        // un coach sans cours sur la période donne un fichier vide : on garde les autres
        if (d) parts.push({ name: file.name, rows: sheets[d.sheet], header: d.header, cols: d.cols, score: d.score })
      }
      if (!parts.length) throw new Error('Ce fichier est vide.')
      parts.sort((a, b) => b.score - a.score)
      setSheet(joinSheets(parts))
    } catch (e) {
      setErr(/[àéèêùç’:]/.test(e.message || '') ? e.message : e.message === 'Ce fichier est vide.' ? e.message : 'Fichier illisible. Dépose un export Excel (.xlsx) ou CSV.')
    }
    setBusy(false)
    if (input.current) input.current.value = ''
  }

  return (
    <>
      <label className={'dropzone' + (over ? ' over' : '')}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
        <input ref={input} type="file" multiple accept=".xlsx,.xls,.csv,.txt" className="sr" disabled={busy} onChange={(e) => take(e.target.files)} />
        <b>{busy ? 'Lecture du fichier…' : 'Dépose ici l’export de ton logiciel de réservation'}</b>
        <span className="sub">Une fois par semaine, en Excel (.xls ou .xlsx) ou CSV. Un fichier par coach ? Dépose-les tous ensemble. Planning, remplissage, séances d’essai et dernière venue des adhérents se mettent à jour. La liste des réservations reste sur ton appareil.</span>
        {err && <span className="droperr" role="alert">{err}</span>}
      </label>
      {sheet && <Review key={sheet.name + sheet.rows.length} sheet={sheet} onClose={() => setSheet(null)} {...props} />}
    </>
  )
}

function Review({ sheet, onClose, box, data, types, reload, onBoxChange, toast, log }) {
  const { rows, header } = sheet
  const saved = (box.settings || {}).import_noms || {}
  const typeNames = types.map((t) => t.name)
  const [cols, setCols] = useState(sheet.cols)
  const [names, setNames] = useState({})
  const [off, setOff] = useState({})
  const [caps, setCaps] = useState({})
  const [trialSet, setTrialSet] = useState({})
  const [moveStart, setMoveStart] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ready = isSet(cols.date) && isSet(cols.time)
  const [showCols, setShowCols] = useState(!ready)

  const read = useMemo(() => (ready ? sessions(rows, header, cols, today()) : { list: [], skipped: 0, later: 0, cancelled: 0, empty: 0, people: [] }), [rows, header, cols, ready])
  // nom lu dans le fichier → type de cours choisi (mémorisé par salle pour les prochains imports)
  const found = useMemo(() => {
    const m = new Map()
    read.list.forEach((s) => { const k = norm(s.name); const x = m.get(k) || { key: k, name: s.name, n: 0 }; x.n++; m.set(k, x) })
    return [...m.values()].sort((a, b) => b.n - a.n)
  }, [read])
  const choice = (f) => names[f.key] ?? (saved[f.key] === IGNORE || typeNames.includes(saved[f.key]) ? saved[f.key] : guessType(f.name, typeNames) || (isSolo(f.name) || (isTrial(f.name) && read.people.length) ? IGNORE : NEW))
  const target = (f) => { const c = choice(f); return c === NEW ? f.name.slice(0, 60) : c }
  const map = Object.fromEntries(found.map((f) => [f.key, target(f)]))
  const p = plan(read.list, data.courses, map)
  const trials = useMemo(() => findTrials(read.people, { trials: data.trials, members: data.members, courses: data.courses, coaches: data.coaches, since: addDays(today(), -365) }), [read, data])
  const visits = useMemo(() => findVisits(read.people, data.members), [read, data])
  const verdict = (x) => trialSet[x.key] ?? (x.back ? 'oui' : 'att')
  const newTrials = trials.filter((x) => verdict(x) !== IGNORE)

  const nbDays = (x) => Object.keys(x.days).length
  const allDays = [...new Set(read.list.map((s) => s.day))].sort()
  const short = allDays.length > 0 && allDays.length <= 7
  // sur plus de deux mois de fichier, deux fois ne suffisent pas à faire un créneau régulier
  const often = allDays.length && addDays(allDays[0], 60) < allDays[allDays.length - 1] ? 3 : 2
  // un cours vu une seule fois est souvent un événement : décoché par défaut, sauf si le fichier ne couvre qu'une semaine
  // de même pour un cours arrêté depuis plus d'un mois, ou qui a juste changé d'horaire
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const stopped = (x) => Object.keys(x.days).sort().pop() < addDays(allDays[allDays.length - 1], -28)
  const moved = (x) => data.courses.find((c) => c.weekday === x.weekday && norm(c.type_name) === norm(x.type) && Math.abs(mins(c.start_time) - mins(x.time)) <= 30)
  const wanted = (x) => (off[x.key] === undefined ? (nbDays(x) >= often || short) && !stopped(x) && !moved(x) : !off[x.key])
  const cap = (x) => Math.max(1, Number(caps[x.key] ?? (x.cap || 15)) || 1)
  const left = {}
  const fresh = p.fresh.map((x) => {
    const k = x.weekday + '|' + x.time
    if (left[k] === undefined) left[k] = x.room
    const want = wanted(x), full = want && left[k] <= 0
    if (want && !full) left[k]--
    return { ...x, on: want && !full, full }
  })
  const adding = fresh.filter((x) => x.on)
  const total = [...p.known, ...adding].reduce((a, x) => a + nbDays(x), 0)
  const kept = useMemo(() => { const d = read.list.map((s) => s.day).sort(); return retention(read.people, d[0], d[d.length - 1]) }, [read])
  const old = Object.fromEntries(data.attendance.map((a) => [a.course_id + '|' + a.day, a.present]))
  const replaced = p.known.reduce((a, x) => a + Object.entries(x.days).filter(([d, n]) => { const o = old[x.course.id + '|' + d]; return o !== undefined && o !== n }).length, 0)
  const strangers = [...new Set([...p.known, ...adding].flatMap((x) => Object.values(x.dayCoach)))].filter((n) => !findCoach(n, data.coaches))
  const start = (box.settings || {}).suivi_debut
  const canMove = allDays.length > 0 && (!start || start > allDays[0])

  async function save() {
    setBusy(true); setErr('')
    try {
      const must = (r) => { if (r.error) throw r.error; return r.data }
      const newTypes = [...new Set(adding.map((x) => x.type))].filter((t) => !data.course_types.some((y) => norm(y.name) === norm(t)))
      if (newTypes.length) {
        const known = types.map((t) => t.name)
        must(await supabase.from('course_types').upsert(newTypes.map((name, i) => ({ box_id: box.id, name, color_index: known.includes(name) ? types.find((t) => t.name === name).color_index : (types.length + i) % PALETTE.length })), { onConflict: 'box_id,name', ignoreDuplicates: true }))
      }
      const att = p.known.flatMap((x) => Object.entries(x.days).map(([day, present]) => ({ course_id: x.course.id, box_id: box.id, day, present })))
      const slots = [...p.known]
      if (adding.length) {
        const made = must(await supabase.from('courses').insert(adding.map((x) => ({ box_id: box.id, weekday: x.weekday, start_time: x.time, type_name: x.type, capacity: cap(x), coach_id: findCoach(topCoach(x.coaches), data.coaches) }))).select('id, weekday, start_time, type_name, coach_id'))
        for (const x of adding) {
          const c = made.find((y) => y.weekday === x.weekday && y.start_time.slice(0, 5) === x.time && y.type_name === x.type)
          if (c) slots.push({ ...x, course: c })
          if (c) Object.entries(x.days).forEach(([day, present]) => att.push({ course_id: c.id, box_id: box.id, day, present }))
        }
      }
      for (let i = 0; i < att.length; i += 500) must(await supabase.from('attendance').upsert(att.slice(i, i + 500)))
      const subs = coachDays(slots, data.coaches, data.overrides || [])
      for (let i = 0; i < subs.set.length; i += 500) must(await supabase.from('course_coach_overrides').upsert(subs.set.slice(i, i + 500).map((s) => ({ box_id: box.id, ...s }))))
      for (const s of subs.unset) must(await supabase.from('course_coach_overrides').delete().eq('course_id', s.course_id).eq('day', s.day))
      if (newTrials.length) must(await supabase.from('trials').insert(newTrials.map((x) => ({ box_id: box.id, day: x.day, prospect: x.short, coach_id: x.coach_id, result: verdict(x) }))))
      const byDay = {}
      visits.forEach((v) => (byDay[v.day] = byDay[v.day] || []).push(v.id))
      for (const [day, ids] of Object.entries(byDay)) for (let i = 0; i < ids.length; i += 100) must(await supabase.from('members').update({ last_visit: day }).in('id', ids.slice(i, i + 100)))
      if (kept.length) must(await supabase.from('box_retention').upsert(kept.map((x) => ({ box_id: box.id, ...x }))))
      const settings = { ...(box.settings || {}), import_noms: { ...saved, ...map } }
      if (canMove && moveStart) settings.suivi_debut = allDays[0]
      must(await supabase.from('boxes').update({ settings }).eq('id', box.id))
      await log('Import du planning : ' + att.length + ' séances du ' + fmt(allDays[0]) + ' au ' + fmt(allDays[allDays.length - 1]))
      toast(att.length + ' séances importées' + (newTrials.length ? ', ' + newTrials.length + ' essai(s) ajouté(s)' : ''))
      onClose()
      await onBoxChange?.()
      reload()
    } catch (e) {
      setErr('L’import s’est arrêté : ' + (e.message || 'erreur') + '. Tu peux redéposer le fichier, rien ne sera compté deux fois.')
      setBusy(false)
      reload()
    }
  }

  const titles = rows[header].map((t, i) => [i, String(t ?? '').trim() || 'Colonne ' + (i + 1)])
  const slot = (x) => JOURS[x.weekday] + ' ' + x.time
  return (
    <Modal title="Importer mes réservations" onClose={onClose} wide>
      <div className="stack">
        {ready && read.list.length > 0 ? (
          <div className="kpis">
            <div className="kpi"><span>Période</span><b>{allDays.length} j</b><span>{fmt(allDays[0])} au {fmt(allDays[allDays.length - 1])}</span></div>
            <div className="kpi"><span>Séances</span><b>{total}</b><span>à enregistrer</span></div>
            <div className="kpi"><span>Présences</span><b>{[...p.known, ...adding].reduce((a, x) => a + Object.values(x.days).reduce((m, n) => m + n, 0), 0)}</b><span>{isSet(cols.count) ? 'total lu dans le fichier' : 'une ligne = une personne'}</span></div>
            <div className="kpi"><span>Nouveaux créneaux</span><b>{adding.length}</b><span>ajoutés au planning</span></div>
          </div>
        ) : <p className="notice">{ready ? (read.later && !read.skipped ? 'Ce fichier ne contient que des cours d’aujourd’hui ou à venir. Exporte une période passée.' : 'Aucune séance lisible avec ces colonnes : vérifie la date et l’heure ci-dessous.') : 'Je n’ai pas reconnu la date ou l’heure des cours. Indique les bonnes colonnes ci-dessous.'}</p>}

        <div>
          <button type="button" className="linkbtn" aria-expanded={showCols} onClick={() => setShowCols(!showCols)}>{showCols ? 'Masquer les colonnes' : 'Vérifier les colonnes lues'}</button>
          {showCols && <div className="form">
            {ROLES.map(([k, l]) => (
              <label key={k}>{l}{k === 'date' || k === 'time' ? '' : ' (facultatif)'}
                <select value={cols[k] ?? ''} onChange={(e) => setCols({ ...cols, [k]: e.target.value === '' ? null : Number(e.target.value) })}>
                  <option value="">Aucune</option>{titles.map(([i, t]) => <option key={i} value={i}>{t}</option>)}
                </select></label>
            ))}
          </div>}
        </div>

        {read.list.length > 0 && <>
          {!isSet(cols.count) && !isSet(cols.status) && <p className="notice">Pas de colonne « présent » ou « annulé » trouvée : chaque ligne compte comme une personne venue.</p>}
          <div>
            <p className="phase">Cours trouvés dans le fichier</p>
            {found.map((f) => (
              <div className="prow" key={f.key}>
                <div style={{ flex: 1, minWidth: 160 }}><b>{f.name}</b><div className="sub">{f.n} séance{f.n > 1 ? 's' : ''}</div></div>
                <select aria-label={'Type de cours pour ' + f.name} value={choice(f)} onChange={(e) => setNames({ ...names, [f.key]: e.target.value })}>
                  {typeNames.map((t) => <option key={t} value={t}>{t}</option>)}
                  <option value={NEW}>Nouveau type : {f.name.slice(0, 40)}</option>
                  <option value={IGNORE}>Ne pas importer</option>
                </select>
              </div>
            ))}
          </div>

          {fresh.length > 0 && <div>
            <p className="phase">Créneaux absents de ton planning</p>
            <p className="sub">Vérifie le nombre de places : le taux de remplissage en dépend.</p>
            {fresh.map((x) => (
              <div className="prow" key={x.key}>
                <label className="inline" style={{ flex: 1, minWidth: 200 }}><input type="checkbox" checked={x.on} disabled={x.full} onChange={(e) => setOff({ ...off, [x.key]: !e.target.checked })} /> <span><b>{slot(x)}</b> · {x.type}<span className="sub"> · {x.full ? 'déjà 3 cours à cette heure' : 'vu ' + nbDays(x) + ' fois' + (topCoach(x.coaches) ? ' avec ' + topCoach(x.coaches) : '') + (moved(x) ? ' · même cours déjà au planning à ' + moved(x).start_time.slice(0, 5) : stopped(x) ? ' · semble arrêté depuis le ' + fmt(Object.keys(x.days).sort().pop()) : '')}</span></span></label>
                <label className="inline"><input type="number" min="1" className="capin" aria-label={'Places ' + slot(x) + ' ' + x.type} value={caps[x.key] ?? (x.cap || 15)} onChange={(e) => setCaps({ ...caps, [x.key]: e.target.value })} /> places</label>
              </div>
            ))}
          </div>}

          {trials.length > 0 && <div>
            <p className="phase">Séances d’essai repérées</p>
            <p className="sub">Repérées grâce aux mots « essai » ou « découverte ». « Inscrit » est proposé quand la personne est revenue ensuite, ou a une fiche adhérent : corrige si besoin. Seuls le prénom et l’initiale sont enregistrés.</p>
            {trials.map((x) => (
              <div className="prow" key={x.key}>
                <div style={{ flex: 1, minWidth: 160 }}><b>{x.short}</b><div className="sub">{fmt(x.day)} · {x.coach_id ? (data.coaches.find((c) => c.id === x.coach_id) || {}).name : 'coach à préciser'}</div></div>
                <select aria-label={'Résultat de l’essai de ' + x.short} value={verdict(x)} onChange={(e) => setTrialSet({ ...trialSet, [x.key]: e.target.value })}>
                  <option value="att">En attente</option><option value="oui">Inscrit</option><option value="non">Pas inscrit</option><option value={IGNORE}>Ne pas importer</option>
                </select>
              </div>
            ))}
          </div>}
          {kept.length > 0 ? <p className="sub">Rétention calculée : {kept.map((x) => Math.round(x.kept / x.active * 100) + ' % des personnes venues en ' + parse(x.month).toLocaleDateString('fr-FR', { month: 'long' }) + ' sont revenues le mois suivant').join(', ')}. Seuls les totaux sont enregistrés.</p>
            : read.people.length > 0 && <p className="sub">Pas de rétention avec ce fichier : il faut au moins deux mois complets, avec le nom des personnes.</p>}
          {visits.length > 0 && <p className="sub">Dernière venue mise à jour pour {visits.length} adhérent{visits.length > 1 ? 's' : ''}.</p>}

          {p.unclear.length > 0 && <p className="notice">Non importé, car deux cours du même type ont lieu en même temps dans ton planning : {p.unclear.map(slot).join(', ')}.</p>}
          {strangers.length > 0 && <p className="notice">Pas de fiche pour {strangers.join(', ')} : ses cours seront importés sans son nom. Crée sa fiche dans Équipe avant d’importer pour les lui attribuer.</p>}
          {(read.later > 0 || read.skipped > 0 || read.cancelled > 0 || read.empty > 0) && <p className="sub">{[read.cancelled > 0 && read.cancelled + ' cours annulé(s) non compté(s)', read.empty > 0 && read.empty + ' séance(s) sans présence notée laissée(s) de côté', read.later > 0 && read.later + ' ligne(s) d’aujourd’hui ou à venir laissée(s) de côté', read.skipped > 0 && read.skipped + ' ligne(s) sans date ou heure lisible ignorée(s)'].filter(Boolean).join(' · ')}.</p>}
          {replaced > 0 && <p className="notice">{replaced} chiffre{replaced > 1 ? 's' : ''} déjà saisi{replaced > 1 ? 's' : ''} ser{replaced > 1 ? 'ont' : 'a'} remplacé{replaced > 1 ? 's' : ''} par ceux du fichier.</p>}
          {canMove && <label className="inline"><input type="checkbox" checked={moveStart} onChange={(e) => setMoveStart(e.target.checked)} /> Démarrer le suivi du remplissage au {fmt(allDays[0])}, pour compter tout l’historique du fichier</label>}
        </>}
        {err && <p className="notice" role="alert">{err}</p>}
        <div className="row end"><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={busy || !(total + newTrials.length)} onClick={save}>{busy ? 'Import en cours…' : 'Importer ' + total + ' séance' + (total > 1 ? 's' : '')}</button></div>
      </div>
    </Modal>
  )
}
