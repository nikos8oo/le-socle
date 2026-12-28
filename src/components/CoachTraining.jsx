import { diffDays, iso, today } from '../lib/dates'
import { Pill } from './ui'

const ago = (ts) => { const d = diffDays(today(), iso(ts)); return d <= 0 ? 'aujourd’hui' : d === 1 ? 'hier' : 'il y a ' + d + ' j' }

/** Avancée de chaque coach dans la formation (Academy). `p` : réponse de academy_progress, null = chargement, { error } = panne */
export default function CoachTraining({ p, coaches = [], isAdmin, onRetry }) {
  if (p && !p.error && !p.linked && !isAdmin) return null
  const list = p?.coaches || [], idle = (c) => c.joined && Number(c.done) < Number(c.total) && (!c.last || diffDays(today(), iso(c.last)) > 14)
  return (
    <div className="card">
      <div><h2>La formation des coachs</h2><p className="sub">Où en est chacun dans l’Academy. Ses réponses et ses rendus restent entre lui et Drill’s &amp; Skills.</p></div>
      {!p ? <p className="sub">Chargement…</p>
        : p.error ? <p className="notice">{p.error} <button className="btn small ghost" onClick={onRetry}>Réessayer</button></p>
          : !p.linked ? <p className="sub">Cette salle n’est pas encore reliée à l’Academy : console, « Gérer », « Créer dans l’Academy ».</p>
            : !list.length ? <p className="sub">Aucun code coach pour cette salle.</p>
              : <div className="scroll"><table>
                <thead><tr><th>Coach</th><th>Avancée</th><th>Par mois</th><th>Mises en pratique</th><th>Dernière leçon</th></tr></thead>
                <tbody>{list.map((c, i) => { const v = Number(c.total) ? Math.round(c.done / c.total * 100) : 0; return (
                  <tr key={i}>
                    <td><b>{(coaches.find((x) => x.id === c.coach_id) || c).name || 'Code sans prénom'}</b></td>
                    {c.joined ? <>
                      <td style={{ minWidth: 130 }}><b>{v} %</b> <span className="sub">{c.done} sur {c.total}</span><div className="track" style={{ height: 6, marginTop: 4 }}><div className="fill" style={{ width: v + '%' }} /></div></td>
                      <td><span className="sub">{c.courses.map((m, k) => 'M' + (k + 1) + ' ' + (m.total ? Math.round(m.done / m.total * 100) : 0) + ' %').join(' · ')}</span></td>
                      <td>{c.validated} validée{c.validated > 1 ? 's' : ''}{c.pending > 0 && <span className="sub"> · {c.pending} en correction</span>}</td>
                      <td>{c.last ? ago(c.last) : 'Pas commencé'} {idle(c) && <Pill cls="warn">À relancer</Pill>}</td>
                    </> : <td colSpan={4}><Pill>Pas encore inscrit</Pill></td>}
                  </tr>
                ) })}</tbody>
              </table></div>}
    </div>
  )
}
