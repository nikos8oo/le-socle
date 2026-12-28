import { diffDays, today } from './dates'
import { SOLID, ficheScore } from './method'

const pct = (a, b) => (b ? Math.round(a / b * 100) : null)
// essais ramenés à 30 jours : les deux périodes n'ont pas la même longueur
const per30 = (n, d) => (d >= 14 ? Math.round(n / d * 30) : null)

/** Les quatre mesures avant / après, à partir de box_impact. Utilisé par le tableau de bord et par le bilan PDF. */
export function measures(x) {
  const t = x.trials, r = x.retention, soon = diffDays(x.start, today()) > 0
  const sum = (k) => x.coaches.reduce((a, c) => { const s = c.last ? ficheScore({ scores: c[k] }) : null; return s ? { ok: a.ok + s.ok, n: a.n + s.n } : a }, { ok: 0, n: 0 })
  const e0 = sum('first'), e1 = sum('last')
  return { soon, list: [
    { k: 'transfo', label: 'Transformation', was: pct(t.b_signed, t.b_done), now: soon ? null : pct(t.a_signed, t.a_done), suffix: ' %', unit: 'pts', weak: t.b_done < SOLID || t.a_done < SOLID,
      note: t.b_signed + ' sur ' + t.b_done + ' avant' + (soon ? '' : ', ' + t.a_signed + ' sur ' + t.a_done + ' après') },
    { k: 'retention', label: 'Rétention d’un mois à l’autre', was: pct(r.b_kept, r.b_active), now: pct(r.a_kept, r.a_active), suffix: ' %', unit: 'pts',
      note: !r.b_active ? 'Importe un export nominatif couvrant au moins deux mois complets avant le début.' : !r.a_active ? 'L’après s’affichera avec un mois complet suivi d’un autre.' : 'Personnes venues un mois et revenues le suivant' },
    { k: 'essais', label: 'Essais par mois', was: per30(t.b_all, 90), now: soon ? null : per30(t.a_all, x.days), suffix: '', unit: '',
      note: !soon && x.days < 14 ? 'L’après s’affichera au bout de deux semaines' : 'Plus d’essais, des chiffres plus solides' },
    { k: 'cours', label: 'Cours évalués', was: pct(e0.ok, e0.n), now: pct(e1.ok, e1.n), suffix: ' %', unit: 'pts',
      note: e0.n ? 'Points efficaces, premier et dernier cours évalués' : 'Il faut deux évaluations par coach' },
  ] }
}
