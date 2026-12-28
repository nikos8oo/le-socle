import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { addDays, fmt, num, today } from '../lib/dates'
import { CRITS } from '../lib/method'
import { Modal, Pill } from './ui'
import { ObsModal } from '../views/Team'

const euros = (c) => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' €'
export const evalTitle = (c) => 'Évaluer un cours de ' + c.name
// en dessous, un taux ne veut pas dire grand-chose : 1 essai sur 1 fait 100 %
const ENOUGH = 5

/** Selon le taux de transformation, l'owner choisit : une prime, ou la suite de la formation. Le conseil n'impose rien. */
export default function CoachDecision({ coach: c, stats, value, tone, box, data, reload, toast, log }) {
  const [open, setOpen] = useState(null)
  const judged = stats.oui + stats.non
  const bonuses = data.coach_bonuses.filter((b) => b.coach_id === c.id)
  const due = bonuses.filter((b) => !b.paid_on)
  const obs = data.observations.filter((o) => o.coach_id === c.id)
  const planned = data.reminders.find((r) => !r.done && r.title === evalTitle(c))
  const avg = (o) => { const v = Object.values(o.scores || {}).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
  const last = obs[0] && avg(obs[0]), before = obs[1] && avg(obs[1])
  const hint = value == null ? 'Aucun essai terminé sur la période.'
    : judged < ENOUGH ? 'Seulement ' + judged + ' essai' + (judged > 1 ? 's' : '') + ' : attends un peu avant de juger.'
      : value >= 0.75 ? 'Transforme bien : une prime peut le reconnaître.' : 'Sous la cible : évalue un cours pour voir quoi travailler.'

  async function done(error, msg, text) {
    if (error) return toast(error.message)
    if (text) await log(text)
    toast(msg)
    setOpen(null)
    reload()
  }
  const setPath = (path) => supabase.from('coaches').update({ path, path_since: today() }).eq('id', c.id)
  async function closePlan() {
    if (planned) await supabase.from('reminders').update({ done: true }).eq('id', planned.id)
  }

  return (
    <div className="kpi">
      <div className="spread"><b className="big">{c.name}</b>{value != null && <Pill cls={judged < ENOUGH ? 'neutral' : tone}>{num(value * 100)} %</Pill>}</div>
      <span>{hint}</span>
      {due.map((b) => (
        <div className="spread" key={b.id}><span>Prime de {euros(b.amount_cents)} à verser</span>
          <button className="btn small ghost" onClick={async () => { const { error } = await supabase.from('coach_bonuses').update({ paid_on: today() }).eq('id', b.id); done(error, 'Prime marquée comme versée') }}>Versée</button></div>
      ))}
      {!due.length && bonuses[0] && <span>Dernière prime : {euros(bonuses[0].amount_cents)}, versée le {fmt(bonuses[0].paid_on)}</span>}
      {last != null && obs[0] && <span>Dernier cours évalué le {fmt(obs[0].day)} : {num(last, 1)} / 3{before != null && obs[1] ? ' (avant : ' + num(before, 1) + ')' : ''}</span>}
      {planned && <span>Évaluation prévue le {fmt(planned.due)}</span>}
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn small" onClick={() => setOpen('prime')}>Donner une prime</button>
        <button className="btn small ghost" onClick={() => setOpen('formation')}>Continuer la formation</button>
      </div>

      {open === 'prime' && <BonusModal coach={c} bonuses={bonuses} value={value} judged={judged} onClose={() => setOpen(null)}
        onDelete={async (b) => { if (!window.confirm('Supprimer cette prime de ' + euros(b.amount_cents) + ' ?')) return; const { error } = await supabase.from('coach_bonuses').delete().eq('id', b.id); done(error, 'Prime supprimée') }}
        onSave={async (row) => {
          const { error } = await supabase.from('coach_bonuses').insert({ box_id: box.id, coach_id: c.id, day: today(), ...row })
          if (!error) await setPath('prime')
          done(error, 'Prime enregistrée')
        }} />}
      {open === 'formation' && <PlanModal coach={c} obs={obs} planned={planned} onClose={() => setOpen(null)} onNow={() => setOpen('eval')}
        onPlan={async (day) => {
          const { error } = planned ? await supabase.from('reminders').update({ due: day }).eq('id', planned.id) : await supabase.from('reminders').insert({ box_id: box.id, title: evalTitle(c), due: day })
          if (!error) await setPath('formation')
          done(error, 'Évaluation prévue le ' + fmt(day))
        }} />}
      {open === 'eval' && <ObsModal coach={c} box={box} toast={toast} log={log} onClose={() => setOpen(null)} onSaved={async () => { await setPath('formation'); await closePlan(); setOpen(null); reload() }} />}
    </div>
  )
}

function BonusModal({ coach, bonuses, value, judged, onClose, onSave, onDelete }) {
  const [f, setF] = useState({ amount: '', reason: value != null ? 'Transformation : ' + num(value * 100) + ' % sur ' + judged + ' essai' + (judged > 1 ? 's' : '') : '', paid: false })
  const [busy, setBusy] = useState(false)
  async function save(e) {
    e.preventDefault()
    setBusy(true)
    await onSave({ amount_cents: Math.round(Number(f.amount) * 100), reason: f.reason.trim() || null, paid_on: f.paid ? today() : null })
    setBusy(false)
  }
  return (
    <Modal title={'Prime pour ' + coach.name} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Montant (€)<input type="number" min="1" max="10000" step="0.01" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="Ex. : 100" /></label>
        <label className="full">Motif<input value={f.reason} maxLength={200} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
        <label className="inline full"><input type="checkbox" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} /> Déjà versée</label>
        <p className="sub full">Toi seul vois les primes. C’est un pense-bête : pour un salarié, la prime doit aussi figurer sur la fiche de paie.</p>
        <div className="row full end"><button className="btn" disabled={busy}>Enregistrer la prime</button></div>
      </form>
      {bonuses.length > 0 && <div>
        <p className="phase">Primes précédentes</p>
        {bonuses.slice(0, 8).map((b) => (
          <div className="prow" key={b.id}><div style={{ flex: 1 }}><b>{euros(b.amount_cents)}</b><div className="sub">{fmt(b.day)}{b.reason ? ' · ' + b.reason : ''}</div></div>
            <Pill cls={b.paid_on ? 'good' : 'warn'}>{b.paid_on ? 'Versée' : 'À verser'}</Pill><button className="btn small ghost" onClick={() => onDelete(b)} aria-label="Supprimer">×</button></div>
        ))}
      </div>}
    </Modal>
  )
}

function PlanModal({ coach, obs, planned, onClose, onNow, onPlan }) {
  const [day, setDay] = useState(planned ? planned.due : addDays(today(), 7))
  const o = obs[0]
  const weak = o ? CRITS.filter((x) => o.scores && o.scores[x.k]).sort((a, b) => o.scores[a.k] - o.scores[b.k]).filter((x) => o.scores[x.k] < 3).slice(0, 2) : []
  return (
    <Modal title={'Continuer la formation de ' + coach.name} onClose={onClose}>
      <div className="stack">
        {o ? <div><p className="phase">À travailler depuis le dernier cours évalué</p>
          <p>{o.note || 'Pas de plan d’action noté.'}</p>
          {weak.length > 0 && <p className="sub">Critères les plus bas : {weak.map((x) => x.n.toLowerCase()).join(', ')}.</p>}
        </div> : <p className="sub">{coach.name} n’a pas encore été évalué. Observe un cours complet avec la fiche des {CRITS.length} critères.</p>}
        <button className="btn" onClick={onNow}>Évaluer un cours maintenant</button>
        <form className="row" onSubmit={(e) => { e.preventDefault(); onPlan(day) }}>
          <label className="inline">Ou prévoir l’évaluation le <input type="date" required min={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <button className="btn ghost">{planned ? 'Déplacer' : 'Prévoir'}</button>
        </form>
        <p className="sub">Un rappel s’affichera ce jour-là dans « Aujourd’hui ».</p>
      </div>
    </Modal>
  )
}
