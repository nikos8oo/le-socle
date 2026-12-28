import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { diffDays, fmt, today } from '../lib/dates'
import { ficheScore } from '../lib/method'
import { Empty, Rate } from '../components/ui'

const pct = (a, b) => (b ? Math.round(a / b * 100) : null)

function Delta({ was, now, unit = 'pts' }) {
  if (was == null || now == null) return null
  const d = now - was
  return <span className={'delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat')}>{d > 0 ? '+' : d < 0 ? '−' : '='}{d ? Math.abs(d) + (unit ? ' ' + unit : '') : ''}</span>
}
function Tile({ label, was, now, suffix = '', unit, note }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <b><span className="was">{was == null ? '—' : was + suffix}</span><span className="was">→</span><span className="now">{now == null ? '—' : now + suffix}</span><Delta was={was} now={now} unit={unit} /></b>
      <span>{note}</span>
    </div>
  )
}

/** Avant / après l'accompagnement : les deux leviers (rétention, transformation), le volume d'essais et les cours évalués. */
export default function Impact({ box, data, isAdmin }) {
  const [x, setX] = useState(undefined)
  const [err, setErr] = useState('')
  useEffect(() => {
    let on = true
    supabase.rpc('box_impact', { p_box: box.id }).then(({ data: r, error }) => { if (on) { setErr(error?.message || ''); setX(r || null) } })
    return () => { on = false }
  }, [box.id, data])

  if (err) return <p className="notice">Erreur de chargement : {err}</p>
  if (x === undefined) return <div className="loading">Chargement…</div>
  if (!x) return <div className="card"><h2>Avant / après</h2><p className="sub">{isAdmin ? 'Indique le début de l’accompagnement : retourne dans la console, puis « Gérer » sur cette salle.' : 'Ton avant / après s’affichera ici dès que Drill’s & Skills aura fixé le début de l’accompagnement.'}</p></div>

  const t = x.trials, r = x.retention, soon = diffDays(x.start, today()) > 0
  // essais ramenés à 30 jours : les deux périodes n'ont pas la même longueur
  const per30 = (n, d) => (d >= 14 ? Math.round(n / d * 30) : null)
  const sum = (k) => x.coaches.reduce((a, c) => { const s = c.last ? ficheScore({ scores: c[k] }) : null; return s ? { ok: a.ok + s.ok, n: a.n + s.n } : a }, { ok: 0, n: 0 })
  const e0 = sum('first'), e1 = sum('last')
  return (
    <div className="stack">
      <div className="card">
        <div><h2>Avant / après</h2><p className="sub">{soon ? 'L’accompagnement commence le ' + fmt(x.start) + '. Voici ton point de départ.' : 'Accompagnement commencé le ' + fmt(x.start) + '. Avant : les 90 jours qui précèdent. Après : les ' + x.days + ' derniers jours.'}</p></div>
        <div className="impact">
          <Tile label="Transformation" was={pct(t.b_signed, t.b_done)} now={soon ? null : pct(t.a_signed, t.a_done)} suffix=" %" note={t.b_signed + ' sur ' + t.b_done + ' avant' + (soon ? '' : ', ' + t.a_signed + ' sur ' + t.a_done + ' après')} />
          <Tile label="Rétention d’un mois à l’autre" was={pct(r.b_kept, r.b_active)} now={pct(r.a_kept, r.a_active)} suffix=" %" note={!r.b_active ? 'Importe un export nominatif couvrant au moins deux mois complets avant le début.' : !r.a_active ? 'L’après s’affichera avec un mois complet suivi d’un autre.' : 'Personnes venues un mois et revenues le suivant'} />
          <Tile label="Essais par mois" was={per30(t.b_all, 90)} now={soon ? null : per30(t.a_all, x.days)} unit="" note={!soon && x.days < 14 ? 'L’après s’affichera au bout de deux semaines' : 'Plus d’essais, des chiffres plus solides'} />
          <Tile label="Cours évalués" was={pct(e0.ok, e0.n)} now={pct(e1.ok, e1.n)} suffix=" %" note={e0.n ? 'Points efficaces, premier et dernier cours évalués' : 'Il faut deux évaluations par coach'} />
        </div>
      </div>
      <div className="card">
        <div><h3>Coach par coach</h3><p className="sub">Sous 10 essais terminés, un taux est une tendance, pas un verdict. Montre ces chiffres à chacun en tête-à-tête ; devant l’équipe, garde ceux de la salle.</p></div>
        <div className="scroll"><table>
          <thead><tr><th>Coach</th><th>Transfo avant</th><th>Transfo après</th><th>Essais amenés</th><th>1er cours évalué</th><th>Dernier</th></tr></thead>
          <tbody>{x.coaches.map((c) => { const f = ficheScore({ scores: c.first }), l = ficheScore({ scores: c.last }); return (
            <tr key={c.id}><td><b>{c.name}</b></td>
              <td><Rate ok={c.b_signed} n={c.b_done} /><div className="sub">{c.b_done ? c.b_signed + ' sur ' + c.b_done : ''}</div></td>
              <td>{soon ? '—' : <><Rate ok={c.a_signed} n={c.a_done} /><div className="sub">{c.a_done ? c.a_signed + ' sur ' + c.a_done : ''}</div></>}</td>
              <td>{c.brought}</td><td>{f ? f.txt : '—'}</td><td>{l ? l.txt : '—'}</td></tr>
          ) })}</tbody>
        </table></div>
        {!x.coaches.length && <Empty>Ajoute les coachs dans Équipe.</Empty>}
      </div>
    </div>
  )
}
