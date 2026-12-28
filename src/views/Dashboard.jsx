import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { addDays, diffDays, today } from '../lib/dates'
import { ficheScore } from '../lib/method'
import { Empty, Rate } from '../components/ui'
import CoachTraining from '../components/CoachTraining'
import { isOpen, lateSteps } from '../components/Followup'
import Impact from './Impact'

const euros = (c) => Math.round(c / 100).toLocaleString('fr-FR') + ' €'
const s = (n) => (n > 1 ? 's' : '')

/** Tableau de bord d'une salle : ses chiffres du moment, puis l'avant / après de l'accompagnement. */
export default function Dashboard(props) {
  const { box, data, goTo, isAdmin } = props
  const [progress, setProgress] = useState(null)
  const loadProgress = useCallback(async () => {
    setProgress(null)
    const { data: p, error } = await supabase.rpc('academy_progress', { p_box: box.id })
    setProgress(error ? { error: error.message } : p)
  }, [box.id])
  useEffect(() => { loadProgress() }, [loadProgress])
  const [more, setMore] = useState(null)
  useEffect(() => {
    let on = true
    Promise.all([
      supabase.from('subscriptions').select('price_cents, period, kind').eq('box_id', box.id).eq('status', 'active'),
      supabase.from('box_retention').select('active, kept').eq('box_id', box.id).order('month', { ascending: false }).limit(3),
    ]).then(([a, b]) => { if (on) setMore({ subs: a.data || [], ret: b.data || [] }) })
    return () => { on = false }
  }, [box.id, data])

  const t = today(), from = addDays(t, -90)
  const members = data.members.filter((m) => m.active)
  const fresh = members.filter((m) => m.joined && diffDays(t, m.joined) <= 60).length
  const risk = members.filter((m) => !(m.joined && diffDays(t, m.joined) <= 60) && (!m.last_visit || diffDays(t, m.last_visit) > 14)).length
  const recent = data.trials.filter((e) => e.day >= from && e.day <= t)
  const signed = recent.filter((e) => e.result === 'oui').length, done = recent.filter((e) => e.result !== 'att').length
  // même calcul que la lecture du remplissage : moyenne de chaque créneau, créneaux test à part
  const start = (box.settings || {}).suivi_debut, since = start && start > addDays(t, -91) ? start : addDays(t, -91)
  let people = 0, places = 0
  data.courses.filter((c) => !c.test_since).forEach((c) => {
    const a = data.attendance.filter((x) => x.course_id === c.id && x.day >= since && x.day <= t)
    if (a.length) { people += a.reduce((n, x) => n + x.present, 0) / a.length; places += c.capacity }
  })
  const evals = data.coaches.map((c) => ({ c, o: ficheScore(data.observations.find((o) => o.coach_id === c.id)) }))
  const ev = evals.filter((x) => x.o).reduce((a, x) => ({ ok: a.ok + x.o.ok, n: a.n + x.o.n }), { ok: 0, n: 0 })
  const subs = (more?.subs || []).filter((x) => x.kind !== 'carnet' && x.period !== 'unique')
  const mrr = subs.reduce((a, x) => a + x.price_cents / (x.period === 'trimestre' ? 3 : x.period === 'annee' ? 12 : 1), 0)
  const act = (more?.ret || []).reduce((a, x) => a + x.active, 0), kept = (more?.ret || []).reduce((a, x) => a + x.kept, 0)
  const pct = (a, b) => (b ? Math.round(a / b * 100) + ' %' : '—')

  const follow = data.onboarding.filter((o) => isOpen(o, t)), behind = follow.filter((o) => lateSteps(o, t)).length

  const tiles = [
    ['members', 'Adhérents', members.length, fresh + ' nouveau' + (fresh > 1 ? 'x' : '') + ' · ' + risk + ' à relancer'],
    ['planning', 'Rétention', more ? pct(kept, act) : '…', act ? 'd’un mois à l’autre, 3 derniers mois connus' : 'dépose l’export des réservations'],
    ['trials', 'Transformation', pct(signed, done), done ? signed + ' inscrit' + s(signed) + ' sur ' + done + ' essai' + s(done) + ' terminé' + s(done) + ', 90 jours' : 'aucun essai terminé en 90 jours'],
    ['trials', 'Essais', recent.filter((e) => e.day >= addDays(t, -30)).length, 'sur les 30 derniers jours'],
    ['planning', 'Remplissage', pct(people, places), places ? 'des places, 3 derniers mois' : 'pas encore de fréquentation'],
    ['team', 'Cours évalués', pct(ev.ok, ev.n), ev.n ? 'de points efficaces, dernière évaluation' : 'aucune évaluation'],
    ['members', 'Suivi 60 jours', follow.length, follow.length ? (behind ? behind + ' en retard' : 'à jour') : 'aucun nouveau en ce moment'],
    ['finance', 'Revenu mensuel', more ? euros(mrr) : '…', subs.length + ' abonnement' + s(subs.length) + ' suivi' + s(subs.length) + ' dans DS Box'],
  ]

  return (
    <div className="stack">
      <div className="card">
        <div><h2>En ce moment</h2><p className="sub">Clique sur un chiffre pour voir le détail.</p></div>
        <div className="impact">{tiles.map(([k, l, v, n]) => <button type="button" className="kpi" key={l} onClick={() => goTo(k)}><span>{l}</span><b>{v}</b><span>{n}</span></button>)}</div>
      </div>
      {!box.support_start && (
        <div className="card">
          <h3>Les coachs</h3>
          {data.coaches.length ? <div className="scroll"><table>
            <thead><tr><th>Coach</th><th>Transformation 90 j</th><th>Essais amenés</th><th>Dernier cours évalué</th></tr></thead>
            <tbody>{evals.map(({ c, o }) => { const mine = recent.filter((e) => e.coach_id === c.id && e.result !== 'att'); return (
              <tr key={c.id}><td><b>{c.name}</b></td><td><Rate ok={mine.filter((e) => e.result === 'oui').length} n={mine.length} /></td><td>{recent.filter((e) => e.brought_by === c.id).length}</td><td>{o ? o.txt : '—'}</td></tr>
            ) })}</tbody>
          </table></div> : <Empty>Aucun coach pour l’instant : ajoute-les dans Équipe.</Empty>}
        </div>
      )}
      <CoachTraining p={progress} coaches={data.coaches} isAdmin={isAdmin} onRetry={loadProgress} />
      <Impact {...props} progress={progress?.linked ? progress : null} />
    </div>
  )
}
