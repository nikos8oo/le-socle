// Lecture d'un export de réservations (Excel, CSV) d'un autre logiciel. Tout se passe dans le navigateur :
// la liste des réservations n'est jamais envoyée. Partent en base : les totaux par cours, les séances d'essai
// et la date de dernière venue des adhérents qui ont déjà une fiche.
import { iso, wdOf } from './dates'

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim()
const isSet = (v) => v !== undefined && v !== null
const blank = (v) => v === null || v === undefined || String(v).trim() === ''

/* ---------- fichier → feuilles de cellules ---------- */

export function parseCsv(text) {
  const t = text.replace(/^\uFEFF/, '')
  const head = t.split(/\r?\n/).slice(0, 10).join('\n').replace(/"[^"]*"/g, '')
  const sep = [';', '\t', ','].map((c) => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0]
  const rows = [[]]
  let cell = '', q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c
    } else if (c === '"' && cell === '') q = true
    else if (c === sep) { rows[rows.length - 1].push(cell); cell = '' }
    else if (c === '\n') { rows[rows.length - 1].push(cell.replace(/\r$/, '')); cell = ''; rows.push([]) }
    else cell += c
  }
  rows[rows.length - 1].push(cell)
  return rows.filter((r) => r.some((v) => !blank(v)))
}

function decode(buf) {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('windows-1252').decode(buf) }
}

/** Renvoie la liste des feuilles, chacune étant un tableau de lignes. */
export async function readFile(file) {
  if (file.size > 20e6) throw new Error('Fichier trop lourd (20 Mo maximum) : exporte une période plus courte.')
  const buf = await file.arrayBuffer()
  const b = new Uint8Array(buf)
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const { default: readXlsx, readSheetNames } = await import('read-excel-file')
    const names = await readSheetNames(file)
    const out = []
    for (const n of names.slice(0, 10)) out.push((await readXlsx(file, { sheet: n })).filter((r) => r.some((v) => !blank(v))))
    return out
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('Ancien format Excel (.xls) : ouvre le fichier, fais « Enregistrer sous », choisis .xlsx, puis dépose-le à nouveau.')
  if (b[0] === 0x25 && b[1] === 0x50) throw new Error('C’est un PDF : il faut l’export Excel ou CSV.')
  const text = decode(buf)
  // certains logiciels nomment « .xls » un simple tableau web
  if (/<table/i.test(text.slice(0, 20000))) {
    const doc = new DOMParser().parseFromString(text, 'text/html')
    return [...doc.querySelectorAll('table')].map((t) => [...t.rows].map((r) => [...r.cells].map((c) => c.textContent.trim())).filter((r) => r.some((v) => !blank(v))))
  }
  return [parseCsv(text)]
}

/* ---------- lecture des valeurs ---------- */

const MONTHS = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec']
const pad = (n) => String(n).padStart(2, '0')
function mk(y, m, d) {
  const x = new Date(y, m - 1, d)
  return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d && y > 2000 && y < 2100 ? iso(x) : null
}
export function toDay(v) {
  if (v instanceof Date) return mk(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate())
  const s = norm(v)
  let m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return mk(+m[1], +m[2], +m[3])
  m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/)
  if (m) return mk(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = s.match(/\b(\d{1,2})(?:er)? ([a-z]+)\.? (\d{4})/)
  if (m) { const k = MONTHS.findIndex((x) => m[2].startsWith(x) || (x === 'fevr' && m[2].startsWith('fev'))); if (k >= 0) return mk(+m[3], k + 1, +m[1]) }
  return null
}
export function toTime(v) {
  if (v instanceof Date) { const r = Math.round(v.getTime() / 6e4) * 6e4; const x = new Date(r); return pad(x.getUTCHours()) + ':' + pad(x.getUTCMinutes()) }
  if (typeof v === 'number') { if (v < 0 || v >= 1) return null; const k = Math.round(v * 1440); return pad(Math.floor(k / 60) % 24) + ':' + pad(k % 60) }
  const m = norm(v).match(/(?:^|[^\d:])([01]?\d|2[0-3]) ?(?:h|:) ?([0-5]\d)?(?![\d])/)
  return m ? pad(m[1]) + ':' + (m[2] || '00') : null
}
function toCount(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 ? v : null
  const m = String(v ?? '').trim().match(/^(\d{1,3})(?:\s*(?:\/|sur)\s*\d{1,3})?$/)
  return m ? +m[1] : null
}
function toCap(v) {
  const m = String(v ?? '').match(/(?:\/|sur)\s*(\d{1,3})\s*$/)
  return m ? +m[1] : null
}
// « venu » sauf mention contraire : annulé, absent, liste d'attente…
const NOT_CAME = /\bannu\b|annul|cancel|absen|no.?show|attente|waiting|refus|desinscri|non venu|pas venu|excuse|supprim/
export const came = (v) => { const s = norm(v); return !(NOT_CAME.test(s) || ['non', 'no', '0', 'false', 'faux', 'n'].includes(s)) }

/* ---------- reconnaissance des colonnes ---------- */

export const ROLES = [['date', 'Date du cours'], ['time', 'Heure de début'], ['course', 'Nom du cours'], ['count', 'Nombre de présents'], ['capacity', 'Nombre de places'], ['status', 'Présence ou statut'], ['person', 'Nom de la personne'], ['first', 'Prénom'], ['coach', 'Coach']]
const RULES = {
  date: [[/^(date|jour)$/, 5], [/date.*(cours|seance|activite|creneau|debut)/, 6], [/^(debut|start)/, 4], [/date|jour/, 3], [/creneau|seance/, 1]],
  time: [[/^(heure|horaire|heures|horaires)$/, 5], [/(heure|horaire).*(debut|cours|seance)/, 6], [/debut|start/, 4], [/heure|horaire|creneau/, 3], [/^date|seance/, 1]],
  course: [[/^(cours|activite|seance|discipline|prestation|classe)$/, 5], [/(nom|type|libelle|intitule).*(cours|activite|seance)/, 6], [/libelle|intitule|discipline|activite|prestation/, 4], [/cours|seance|class/, 3], [/^(nom|type|titre)$/, 1]],
  count: [[/present|venus|participants/, 6], [/nb|nombre|total/, 3], [/inscrits|reservations|reserves|reserve|frequentation|remplissage/, 4]],
  capacity: [[/capacite|jauge/, 6], [/places? (max|total)|(nb|nombre).*places|max/, 5], [/^places$/, 4]],
  person: [[/^(nom complet|adherent|client|membre|participant|nom et prenom|prenom et nom|nom prenom|prenom nom|nom)$/, 6], [/nom.*(client|adherent|membre|participant)|(client|adherent|membre|participant).*nom/, 5]],
  first: [[/^prenom/, 6]],
  coach: [[/coach|moniteur|professeur|enseignant|animateur|encadrant|intervenant/, 6]],
  status: [[/statut|status|etat/, 6], [/presence|present|venu/, 5], [/annul/, 3]],
}
const WRONG = {
  date: /reservation|creation|inscription|paiement|naissance|annulation|achat|fin\b|expir/, time: /reservation|creation|inscription|annulation|fin\b/,
  course: /date|heure|coach|client|nombre|\bnb\b/, count: /annul|absent|attente|dispo|restant|max|capacite|%|taux|date|heure/, capacity: /dispo|restant|libre/, status: /paiement|abonnement|nombre|\bnb\b/,
  person: /cours|activite|seance|coach|nombre|\bnb\b|salle|numero/, first: /coach| et nom| nom$/, coach: /nombre|\bnb\b|mail|tel/,
}
const sample = (rows, h, i) => rows.slice(h + 1, h + 201).map((r) => r[i]).filter((v) => !blank(v))
const share = (vals, f) => (vals.length ? vals.filter((v) => f(v)).length / vals.length : 0)

function fits(role, vals) {
  if (!vals.length) return false
  if (role === 'date') return share(vals, toDay) > 0.7
  if (role === 'time') return share(vals, (v) => toTime(v) && !(v instanceof Date && toDay(v) && toTime(v) === '00:00')) > 0.7
  if (role === 'count') return share(vals, (v) => toCount(v) !== null) > 0.8 && vals.some((v) => toCount(v) > 1)
  if (role === 'capacity') return share(vals, (v) => toCount(v) !== null) > 0.8 && vals.some((v) => toCount(v) > 1)
  if (role === 'person' || role === 'first' || role === 'coach') return share(vals, (v) => typeof v === 'string' && /[a-z]/i.test(v)) > 0.7
  if (role === 'status') return share(vals, (v) => toCount(v) !== null && toCount(v) > 1) < 0.1 && new Set(vals.map(norm)).size <= 15
  return share(vals, (v) => typeof v === 'string' && /[a-z]/i.test(v)) > 0.7 && share(vals, toDay) < 0.5
}

function detectAt(rows, h) {
  const head = rows[h].map(norm)
  const cols = {}
  let score = 0
  for (const [role] of ROLES) {
    let best = null
    head.forEach((t, i) => {
      if (!t || WRONG[role].test(t)) return
      if (role === 'course' && t === 'nom' && head.some((x) => x.startsWith('prenom'))) return
      const s = Math.max(0, ...RULES[role].filter(([re]) => re.test(t)).map(([, n]) => n))
      if (s && (!best || s > best.s) && fits(role, sample(rows, h, i))) best = { i, s }
    })
    // une même colonne peut donner la date et l'heure, pas deux autres rôles
    if (best && !(role !== 'time' && Object.values(cols).includes(best.i))) { cols[role] = best.i; score += best.s }
  }
  // Deciplus, export par coach : la date du cours s'appelle « Date de Réservations ». Seulement si le fichier donne des totaux
  // par séance : dans une liste nominative, ce serait la date à laquelle la personne a réservé.
  if (cols.date === undefined && cols.count !== undefined) {
    const i = head.findIndex((t, k) => /^date/.test(t) && !/creation|inscription|paiement|naissance|annulation|achat|fin\b|expir/.test(t) && fits('date', sample(rows, h, k)))
    if (i >= 0) { cols.date = i; score += 3 }
  }
  // « lundi 04/01/2027 18:00 » : l'heure est dans la colonne date
  if (cols.time === undefined && cols.date !== undefined && fits('time', sample(rows, h, cols.date))) cols.time = cols.date
  return { header: h, cols, score }
}

/** Choisit la feuille, la ligne de titres et les colonnes les plus vraisemblables. */
export function detect(sheets) {
  let best = null
  sheets.forEach((rows, sheet) => {
    for (let h = 0; h < Math.min(rows.length - 1, 15); h++) {
      const d = detectAt(rows, h)
      const full = (d.cols.date !== undefined) * 20 + (d.cols.time !== undefined) * 10
      if (!best || d.score + full > best.rank) best = { ...d, sheet, rank: d.score + full }
    }
  })
  return best
}

/**
 * « Julie M. » : ce qui est enregistré à la place du nom complet (RGPD, minimisation).
 * `last` vide quand le fichier n'a qu'une colonne : le NOM en majuscules ou le titre « Nom Prénom » donne l'ordre.
 */
export function shortName(full, first, last, title = '') {
  const cut = (f, l) => (f + (l ? ' ' + l.trim()[0].toUpperCase() + '.' : '')).slice(0, 60)
  if (first && last) return cut(first, last)
  const w = full.trim().split(/\s+/)
  if (w.length < 2) return full.slice(0, 60)
  const caps = (x) => /[A-ZÀ-Ý]{2}/.test(x) && x === x.toUpperCase()
  const given = w.filter((x) => !caps(x)), family = w.filter(caps)
  if (given.length && family.length) return cut(given.join(' '), family[0])
  return /^nom\b.*prenom/.test(norm(title)) ? cut(w.slice(1).join(' '), w[0]) : cut(w[0], w[1])
}

const TRIAL = /\bessais?\b|decouverte|\btrial\b/
export const isTrial = (v) => TRIAL.test(norm(v))

/** Coaching individuel, bilan, accès libre : pas des cours collectifs, ils fausseraient le remplissage. */
export const isSolo = (v) => /coaching (perso|indiv|prive)|\bbilans?\b|\bacces (muscu|libre)|personal training/.test(norm(v))

/** Une ligne par séance : { day, time, name, present, cap, coaches } et, si le fichier est nominatif, qui est venu : { day, time, who, coach, trial } */
export function sessions(rows, header, cols, before) {
  const map = new Map()
  let skipped = 0, later = 0, cancelled = 0, empty = 0
  const people = []
  const counted = isSet(cols.count)
  const at = (r, k) => (cols[k] === undefined || cols[k] === null ? undefined : r[cols[k]])
  for (const r of rows.slice(header + 1)) {
    const day = toDay(at(r, 'date')), time = toTime(at(r, 'time'))
    if (!day || !time) { skipped++; continue }
    if (day >= before) { later++; continue }
    // totaux par séance : un cours annulé n'a pas eu lieu, et une case vide n'est pas « 0 présent »
    if (counted && isSet(cols.status) && !came(at(r, 'status'))) { cancelled++; continue }
    if (counted && blank(at(r, 'count'))) { empty++; continue }
    const name = String(at(r, 'course') ?? '').trim() || 'Cours'
    const k = day + '|' + time + '|' + norm(name)
    const s = map.get(k) || { day, time, name, present: 0, cap: 0, coaches: {} }
    const coach = String(at(r, 'coach') ?? '').trim()
    if (coach) s.coaches[coach] = (s.coaches[coach] || 0) + 1
    if (counted) { s.present += toCount(at(r, 'count')) || 0; s.cap = Math.max(s.cap, toCap(at(r, 'count')) || 0) }
    else if (!isSet(cols.status) || came(at(r, 'status'))) {
      s.present++
      const [first, last] = ['first', 'person'].map((k) => (blank(at(r, k)) ? '' : String(at(r, k)).trim()))
      const who = (first + ' ' + last).trim().slice(0, 80)
      if (who) people.push({ day, time, who, short: shortName(who, first, last, rows[header][cols.person]), coach, trial: r.some((v, i) => i !== cols.person && i !== cols.first && i !== cols.coach && typeof v === 'string' && isTrial(v)) })
    }
    s.cap = Math.max(s.cap, toCount(at(r, 'capacity')) || 0)
    map.set(k, s)
  }
  return { list: [...map.values()].sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time)), skipped, later, cancelled, empty, people }
}

/** Type de cours de la salle qui correspond le mieux au nom lu dans le fichier (null si aucun). */
export function guessType(name, types) {
  const n = norm(name)
  return (types.find((t) => norm(t) === n) || [...types].sort((a, b) => b.length - a.length).find((t) => norm(t).length > 2 && (' ' + n + ' ').includes(' ' + norm(t) + ' ')) || null)
}

export const IGNORE = '__ignore'
/**
 * Rattache les séances du fichier au planning. `names` : nom du fichier → type de cours (ou IGNORE).
 * Renvoie la fréquentation à écrire, les créneaux absents du planning et les séances ambiguës.
 */
export function plan(list, courses, names) {
  const slots = new Map()
  for (const s of list) {
    const type = names[norm(s.name)]
    if (!type || type === IGNORE) continue
    const wd = wdOf(s.day), k = wd + '|' + s.time + '|' + norm(type)
    const x = slots.get(k) || { key: k, weekday: wd, time: s.time, type, cap: 0, days: {}, coaches: {}, dayCoach: {} }
    Object.entries(s.coaches || {}).forEach(([c, n]) => { x.coaches[c] = (x.coaches[c] || 0) + n })
    if (topCoach(s.coaches)) x.dayCoach[s.day] = topCoach(s.coaches)
    x.days[s.day] = (x.days[s.day] || 0) + s.present
    x.cap = s.cap || x.cap // les séances sont triées par date : la jauge la plus récente gagne
    slots.set(k, x)
  }
  const known = [], fresh = [], unclear = []
  for (const x of slots.values()) {
    const c = courses.filter((y) => y.weekday === x.weekday && y.start_time.slice(0, 5) === x.time && norm(y.type_name) === norm(x.type))
    if (c.length === 1) known.push({ ...x, course: c[0] })
    else if (c.length > 1) unclear.push(x)
    else fresh.push({ ...x, room: 3 - courses.filter((y) => y.weekday === x.weekday && y.start_time.slice(0, 5) === x.time).length })
  }
  const order = (a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time) || a.type.localeCompare(b.type)
  return { known: known.sort(order), fresh: fresh.sort(order), unclear: unclear.sort(order) }
}

const words = (s) => norm(s).split(/[^a-z0-9]+/).filter(Boolean).sort()
const same = (a, b) => a.length > 0 && a.join(' ') === b.join(' ')
// une initiale (« Julie M. ») vaut pour le mot qui commence par elle
const within = (a, b) => a.length > 0 && a.every((w) => (w.length === 1 && !/\d/.test(w) ? b.some((x) => x.startsWith(w)) : b.includes(w)))

/** Fiche coach correspondant au nom lu (« Léa » ou « Léa Martin »), seulement s'il n'y a qu'un candidat. */
export function findCoach(name, coaches) {
  const n = words(name)
  if (!n.length) return null
  const exact = coaches.filter((c) => same(words(c.name), n))
  const ok = exact.length ? exact : coaches.filter((c) => within(words(c.name), n) || within(n, words(c.name)))
  return ok.length === 1 ? ok[0].id : null
}
export const topCoach = (tally) => (Object.entries(tally || {}).sort((a, b) => b[1] - a[1])[0] || [''])[0]

/** Plusieurs fichiers de même format (un par coach, un par semaine) → un seul tableau. */
export function joinSheets(parts) {
  const [a, ...rest] = parts
  const key = (p) => p.rows[p.header].map(norm).join('|')
  const odd = rest.find((p) => key(p) !== key(a))
  if (odd) throw new Error('« ' + odd.name + ' » n’a pas les mêmes colonnes que les autres : dépose-le à part.')
  // la même ligne dans deux fichiers (périodes qui se chevauchent) ne compte qu'une fois
  const seen = new Set(), rows = a.rows.slice(0, a.header + 1)
  for (const p of parts) {
    const mine = new Set()
    for (const r of p.rows.slice(p.header + 1)) {
      const k = JSON.stringify(r)
      if (seen.has(k)) continue
      mine.add(k); rows.push(r)
    }
    mine.forEach((k) => seen.add(k))
  }
  return { ...a, rows, name: parts.map((p) => p.name).join(', ') }
}

/** Séances données par un autre coach que le titulaire (remplacements), et remplacements notés que le fichier contredit. */
export function coachDays(slots, coaches, overrides) {
  const set = [], unset = []
  for (const x of slots) for (const [day, name] of Object.entries(x.dayCoach || {})) {
    const id = findCoach(name, coaches), was = overrides.find((o) => o.course_id === x.course.id && o.day === day)
    if (!id) continue
    if (id !== x.course.coach_id) { if (!was || was.coach_id !== id) set.push({ course_id: x.course.id, day, coach_id: id }) }
    else if (was) unset.push({ course_id: x.course.id, day })
  }
  return { set, unset }
}

/** Séances d'essai du fichier pas encore notées. `back` : la personne est revenue ensuite, ou a une fiche adhérent. */
export function findTrials(people, { trials, members, courses, coaches, since }) {
  const out = []
  // les essais de plus d'un an ne sont pas repris : leur nom serait aussitôt effacé
  for (const p of people.filter((x) => x.trial && (!since || x.day >= since))) {
    const w = words(p.who)
    const known = trials.some((t) => t.day === p.day && t.prospect && (within(words(t.prospect), w) || within(w, words(t.prospect))))
    if (known || out.some((t) => t.day === p.day && same(words(t.who), w))) continue
    const slot = courses.filter((c) => c.weekday === wdOf(p.day) && c.start_time.slice(0, 5) === p.time)
    out.push({
      key: p.day + '|' + w.join(' '), day: p.day, who: p.who, short: p.short,
      coach_id: findCoach(p.coach, coaches) || (!p.coach && slot.length === 1 ? slot[0].coach_id : null) || null,
      back: people.some((x) => !x.trial && x.day > p.day && same(words(x.who), w)) || members.some((m) => same(words(m.name), w)),
    })
  }
  return out
}

/** Dernière venue des adhérents qui ont une fiche (nom identique et unique), si elle est plus récente que celle connue. */
export function findVisits(people, members) {
  const last = new Map()
  people.forEach((p) => { const k = words(p.who).join(' '); if (!last.has(k) || last.get(k) < p.day) last.set(k, p.day) })
  const count = {}
  members.forEach((m) => { const k = words(m.name).join(' '); count[k] = (count[k] || 0) + 1 })
  return members.map((m) => ({ id: m.id, k: words(m.name).join(' '), was: m.last_visit }))
    .filter((m) => m.k && count[m.k] === 1 && last.has(m.k) && (!m.was || m.was < last.get(m.k)))
    .map((m) => ({ id: m.id, day: last.get(m.k) }))
}

/**
 * Rétention mois par mois : sur les personnes venues un mois (essais à part), combien sont revenues le mois suivant.
 * Seuls les mois couverts en entier par le fichier comptent (4 jours de tolérance : week-end, fermeture).
 */
export function retention(people, first, last) {
  if (!first || !last) return []
  const months = new Map()
  people.filter((p) => !p.trial).forEach((p) => { const m = p.day.slice(0, 7); if (!months.has(m)) months.set(m, new Set()); months.get(m).add(words(p.who).join(' ')) })
  const out = []
  for (const [m, a] of [...months].sort((x, y) => x[0].localeCompare(y[0]))) {
    const [y, k] = m.split('-').map(Number)
    const next = months.get(iso(new Date(y, k, 1)).slice(0, 7))
    if (!next || first > iso(new Date(y, k - 1, 5)) || last < iso(new Date(y, k + 1, -4))) continue
    out.push({ month: m + '-01', active: a.size, kept: [...a].filter((w) => next.has(w)).length })
  }
  return out
}
