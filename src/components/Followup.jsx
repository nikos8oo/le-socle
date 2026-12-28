import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { addDays, diffDays, fmt, fmtShort, today } from '../lib/dates'
import { ONB_MSG, ONB_STEPS, whoName } from '../lib/method'
import { Empty } from './ui'

const SHORT = { j1: 'Jour 1', s1: 'Sem. 1', s2: 'Sem. 2', j30: '30 j', j60: '60 j' }
export const lateSteps = (o, t = today()) => ONB_STEPS.filter(([k, off]) => !(o.steps || {})[k] && addDays(o.start_day, off) < t).length
export const isOpen = (o, t = today()) => diffDays(t, o.start_day) <= 75 && ONB_STEPS.some(([k]) => !(o.steps || {})[k])

/** Suivi des 60 premiers jours : démarre tout seul quand un essai devient une inscription. Owner : tous ; coach : les siens. */
export default function Followup({ box, role, data, reload, toast }) {
  const t = today()
  const [f, setF] = useState(null)
  const list = data.onboarding.filter((o) => isOpen(o, t)).sort((a, b) => lateSteps(b, t) - lateSteps(a, t) || b.start_day.localeCompare(a.start_day))
  const run = async (q, msg) => { const { error } = await q; if (error) return toast(error.message); if (msg) toast(msg); reload() }
  const toggle = (o, k) => { const steps = { ...(o.steps || {}) }; if (steps[k]) delete steps[k]; else steps[k] = t; run(supabase.from('onboarding').update({ steps }).eq('id', o.id)) }
  const next = (o) => ONB_STEPS.find(([k]) => !(o.steps || {})[k])
  async function copy(o) {
    const text = ONB_MSG[next(o)[0]].replace('{prenom}', o.member_name.split(' ')[0]).replace('{salle}', box.name)
    try { await navigator.clipboard.writeText(text); toast('Message copié : colle-le dans WhatsApp ou SMS') } catch { window.prompt('Copie ce message', text) }
  }
  async function add(e) {
    e.preventDefault()
    // étapes largement dépassées : pas de rappel en retard pour quelqu'un inscrit il y a plusieurs semaines
    const steps = Object.fromEntries(ONB_STEPS.filter(([, off]) => addDays(f.start_day, off) < addDays(t, -7)).map(([k]) => [k, 'passe']))
    await run(supabase.from('onboarding').insert({ box_id: box.id, member_name: f.member_name.trim().slice(0, 60), start_day: f.start_day, coach_id: f.coach_id || null, steps }), 'Suivi démarré')
    setF(null)
  }
  return (
    <div className="card">
      <div className="spread">
        <div style={{ flex: 1, minWidth: 240 }}><h2>{role === 'owner' ? 'Suivi des 60 premiers jours' : 'Mes nouveaux adhérents'}</h2><p className="sub">Démarre tout seul quand un essai passe en « Inscrit », avec le coach de l’essai. Chaque étape arrive à son heure dans « Aujourd’hui ».</p></div>
        {role === 'owner' && !f && <button className="btn small ghost" onClick={() => setF({ member_name: '', start_day: t, coach_id: '' })}>Ajouter quelqu’un</button>}
      </div>
      {f && <form className="form" onSubmit={add}>
        <label>Prénom et initiale<input required maxLength={60} value={f.member_name} onChange={(e) => setF({ ...f, member_name: e.target.value })} placeholder="Ex. : Julie M." /></label>
        <label>Inscrit le<input type="date" required min={addDays(t, -60)} max={t} value={f.start_day} onChange={(e) => setF({ ...f, start_day: e.target.value })} /></label>
        <label>Coach qui le suit<select value={f.coach_id} onChange={(e) => setF({ ...f, coach_id: e.target.value })}><option value="">Personne pour l’instant</option>{data.coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="row end full"><button type="button" className="btn small ghost" onClick={() => setF(null)}>Annuler</button><button className="btn small">Démarrer le suivi</button></div>
      </form>}
      <div className="list">
        {list.map((o) => { const n = lateSteps(o, t); return (
          <div className="prow" key={o.id}>
            <div style={{ flex: 1, minWidth: 170 }}><b>{o.member_name}</b><div className="sub">Jour {Math.max(1, diffDays(t, o.start_day) + 1)} · inscrit le {fmt(o.start_day)}{n > 0 && <span className="warntxt"> · {n} étape{n > 1 ? 's' : ''} en retard</span>}</div></div>
            {role === 'owner' && <select aria-label={'Coach qui suit ' + o.member_name} value={o.coach_id || ''} onChange={(e) => run(supabase.from('onboarding').update({ coach_id: e.target.value || null }).eq('id', o.id))}><option value="">Quel coach ?</option>{data.coaches.map((c) => <option key={c.id} value={c.id}>{whoName(c.id, data.coaches)}</option>)}</select>}
            <div className="row" style={{ gap: 5 }}>{ONB_STEPS.map(([k, off, ti, de]) => { const v = (o.steps || {})[k], due = addDays(o.start_day, off); return (
              <button key={k} className={'stepbtn ' + (v === 'passe' ? '' : v ? 'ok' : due < t ? 'late' : due <= addDays(t, 3) ? 'soon' : '')} aria-pressed={!!v} disabled={v === 'passe'} title={ti + ' : ' + de + (v === 'passe' ? ' (déjà passé au début du suivi)' : ' · prévu le ' + fmtShort(due))} onClick={() => toggle(o, k)}>{v && v !== 'passe' ? '✓ ' : ''}{SHORT[k]}</button>
            ) })}</div>
            <button className="btn small ghost" onClick={() => copy(o)}>Copier le message</button>
            {role === 'owner' && <button className="btn small ghost" aria-label={'Arrêter le suivi de ' + o.member_name} onClick={() => window.confirm('Arrêter le suivi de ' + o.member_name + ' ?') && run(supabase.from('onboarding').delete().eq('id', o.id))}>×</button>}
          </div>
        ) })}
        {!list.length && <Empty>{role === 'owner' ? 'Personne en ce moment. Le prochain essai transformé apparaîtra ici.' : 'Personne en ce moment. Tes prochains essais transformés apparaîtront ici.'}</Empty>}
      </div>
    </div>
  )
}
