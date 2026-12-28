import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmt } from '../lib/dates'
import { money } from '../lib/plans'
import { Empty, Modal, Pill } from '../components/ui'
import BrandColors from '../components/BrandColors'
import { brandVars, logoColor } from '../lib/brand'
import { logoProblem, removeLogo, uploadLogo } from '../lib/logo'
import { signupFn } from '../lib/signup'
import { stripeApi } from '../lib/stripe'
import { ACADEMY_URL } from '../lib/academy'
import { useSupport, waNumber } from '../lib/support'

const STATUS = { pilote: ['warn', 'Pilote'], active: ['good', 'Active'], suspendue: ['bad', 'Suspendue'], archivee: ['neutral', 'Archivée'] }
const ago = (ts) => {
  if (!ts) return 'jamais'
  const d = Math.floor((Date.now() - new Date(ts).getTime()) / 864e5)
  return d <= 0 ? "aujourd'hui" : d === 1 ? 'hier' : 'il y a ' + d + ' j'
}
const inviteLink = (token) => window.location.origin + '/?invite=' + token

// La console Drill's & Skills : toutes les salles, leurs chiffres, leurs accès.
export default function AdminConsole({ toast, onOpen }) {
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  const [st, setSt] = useState('tous')
  const [creating, setCreating] = useState(false)
  const [sel, setSel] = useState(null)

  const load = useCallback(async () => {
    const [{ data, error }, { data: qual }, { data: looks }] = await Promise.all([supabase.rpc('admin_overview'), supabase.rpc('admin_box_quality'), supabase.from('boxes').select('id, logo_url, brand_color, brand_side')])
    if (error) return toast(error.message)
    const by = Object.fromEntries((qual || []).map((x) => [x.box_id, x]))
    setRows((data || []).map((r) => ({ ...r, ...(looks || []).find((x) => x.id === r.id), q: by[r.id] || { signed: 0, finished: 0, eval_ok: 0, eval_total: 0, ret_active: 0, ret_kept: 0 } })))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])

  const [demoBusy, setDemoBusy] = useState(false)
  async function createDemo() {
    if (!window.confirm('Créer une salle de démo complète (80 adhérents, planning, formules, 2 mois d’historique) ? Tu pourras la supprimer en un clic.')) return
    setDemoBusy(true)
    const { data, error } = await supabase.rpc('admin_create_demo')
    setDemoBusy(false)
    if (error) return toast(error.message)
    toast('Salle de démo prête')
    await load()
    onOpen(data)
  }
  async function deleteDemo(r) {
    if (!window.confirm('Supprimer définitivement « ' + r.name + ' » et toutes ses données de démo ?')) return
    const { error } = await supabase.rpc('admin_delete_demo', { p_box: r.id })
    if (error) return toast(error.message)
    toast('Salle de démo supprimée')
    load()
  }

  async function toggleModule(r) {
    const on = !r.booking_module
    const msg = on
      ? 'Activer le module réservations pour ' + r.name + ' ? Ses adhérents pourront s’inscrire avec le code salle, réserver leurs cours et acheter leurs formules (paiement en ligne si l’owner connecte Stripe).'
      : 'Couper le module réservations pour ' + r.name + ' ? Les adhérents ne pourront plus réserver ni acheter dans DS Box, et l’owner ne verra plus Formules et Paiement en ligne. Rien n’est supprimé : tu pourras le réactiver.'
    if (!window.confirm(msg)) return
    const { error } = await supabase.from('boxes').update({ booking_module: on }).eq('id', r.id)
    if (error) return toast(error.message)
    toast(on ? 'Module réservations activé' : 'Module réservations coupé')
    setSel((x) => (x && x.id === r.id ? { ...x, booking_module: on } : x))
    load()
  }

  if (!rows) return <div className="loading">Chargement des salles…</div>
  const live = rows.filter((r) => (r.status === 'active' || r.status === 'pilote') && !r.is_demo)
  const list = rows.filter((r) => (st === 'tous' ? r.status !== 'archivee' : r.status === st)).filter((r) => !q || (r.name + ' ' + (r.city || '') + ' ' + (r.owners || '')).toLowerCase().includes(q.toLowerCase()))
  const signed = live.reduce((a, r) => a + r.q.signed, 0), finished = live.reduce((a, r) => a + r.q.finished, 0)
  const quiet = live.filter((r) => !r.last_activity || Date.now() - new Date(r.last_activity).getTime() > 7 * 864e5)

  return (
    <main>
      <div className="head"><h1 className="boxname">Console Drill's &amp; Skills</h1></div>
      <div className="kpis">
        <div className="kpi"><span>Salles</span><b>{live.length}</b><span>{[['active', 'active'], ['pilote', 'pilote']].map(([k, l]) => { const n = live.filter((r) => r.status === k).length; return n + ' ' + l + (n > 1 ? 's' : '') }).join(' · ')}</span></div>
        <div className="kpi"><span>Adhérents</span><b>{live.reduce((a, r) => a + r.adherents, 0)}</b><span>{live.reduce((a, r) => a + r.coaches, 0)} coachs</span></div>
        <div className="kpi"><span>Revenu mensuel des salles</span><b>{money(live.reduce((a, r) => a + r.mrr_cents, 0))}</b><span>abonnements actifs</span></div>
        <div className="kpi"><span>Réservations (30 j)</span><b>{live.reduce((a, r) => a + r.bookings_30, 0)}</b><span>{live.reduce((a, r) => a + r.presents_30, 0)} présences</span></div>
        <div className="kpi"><span>Transformation (90 j)</span><b>{finished ? Math.round(signed / finished * 100) + ' %' : '—'}</b><span>{signed} inscrits sur {finished} essais terminés</span></div>
        <div className={'kpi' + (quiet.length ? ' hl' : '')}><span>À surveiller</span><b>{quiet.length}</b><span>aucune activité depuis 7 jours</span></div>
      </div>

      <div className="card">
        <div className="spread">
          <h2>Mes salles</h2>
          <div className="row">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher" aria-label="Rechercher une salle" />
            <div className="seg">{[['tous', 'Toutes'], ['active', 'Actives'], ['pilote', 'Pilotes'], ['suspendue', 'Suspendues'], ['archivee', 'Archivées']].map(([k, l]) => <button key={k} className="rper" aria-pressed={st === k} onClick={() => setSt(k)}>{l}</button>)}</div>
            <button className="btn ghost" disabled={demoBusy} onClick={createDemo}>{demoBusy ? 'Création de la démo…' : 'Créer une salle de démo'}</button>
            <button className="btn" onClick={() => setCreating(true)}>Nouvelle salle</button>
          </div>
        </div>
        <p className="sub">Clique sur une salle pour entrer dans son tableau de bord.</p>
        <div className="boxgrid">
          {list.map((r) => { const rate = (a, b) => (b ? Math.round(a / b * 100) + ' %' : '—'); return (
            <div className="boxcard" key={r.id}>
              <button className="open" onClick={() => onOpen(r.id)} aria-label={'Ouvrir le tableau de bord de ' + r.name}>
                <div className="top">
                  {r.logo_url ? <img className="mark" src={r.logo_url} alt="" /> : <span className="mark" style={brandVars(r, false)}>{r.name.replace(/^(d[ée]mo · )?(crossfit )?/i, '').slice(0, 2).toUpperCase()}</span>}
                  <div><b>{r.name}</b><span className="sub">{[r.city, r.coaches + ' coach' + (r.coaches > 1 ? 's' : '')].filter(Boolean).join(' · ')}</span></div>
                  {r.is_demo ? <Pill cls="warn">Démo</Pill> : <Pill cls={STATUS[r.status][0]}>{STATUS[r.status][1]}</Pill>}
                </div>
                <div className="nums">
                  <div><span>Adhérents</span><b>{r.adherents}</b></div>
                  <div><span>Rétention</span><b>{rate(r.q.ret_kept, r.q.ret_active)}</b></div>
                  <div><span>Transfo 90 j</span><b>{rate(r.q.signed, r.q.finished)}</b></div>
                  <div><span>Cours évalués</span><b>{rate(r.q.eval_ok, r.q.eval_total)}</b></div>
                  <div><span>Abonnés</span><b>{r.active_subs}</b></div>
                  <div><span>Revenu / mois</span><b>{Math.round(r.mrr_cents / 100).toLocaleString('fr-FR')} €</b></div>
                </div>
                <span className="go">Voir le tableau de bord →</span>
              </button>
              <div className="foot">
                <span className={'sub' + (r.last_activity && Date.now() - new Date(r.last_activity).getTime() <= 7 * 864e5 ? '' : ' warntxt')}>{r.is_demo || r.owners ? 'Activité : ' + ago(r.last_activity) : r.pending_invites ? 'Invitation en attente' : 'Pas encore d’owner'}</span>
                {r.is_demo ? <button className="btn small ghost" onClick={() => deleteDemo(r)}>Supprimer la démo</button> : <button className="btn small ghost" onClick={() => setSel(r)}>Gérer</button>}
              </div>
            </div>
          ) })}
        </div>
        {!list.length && <Empty>Aucune salle.</Empty>}
      </div>

      <ResetCard toast={toast} />
      <SupportCard toast={toast} />

      {creating && <NewBox toast={toast} onClose={() => setCreating(false)} onDone={() => { setCreating(false); load() }} />}
      {sel && <ManageBox box={sel} toast={toast} onClose={() => setSel(null)} onChange={load} onOpen={onOpen} onToggleModule={() => toggleModule(sel)} />}
    </main>
  )
}

// Pas d'e-mail automatique : l'admin crée le lien et l'envoie lui-même
function ResetCard({ toast }) {
  const [email, setEmail] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  async function make(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await signupFn({ action: 'reset', email })
      const first = (r.name || '').split(' ')[0]
      setText('Salut' + (first ? ' ' + first : '') + ' ! Voici ton lien pour choisir un nouveau mot de passe sur DS Box. Il marche une seule fois et expire vite :\n' + window.location.origin + '/?nouveau-mot-de-passe=' + encodeURIComponent(r.token))
    } catch (x) { toast(x.message) }
    setBusy(false)
  }
  return (
    <form className="card" onSubmit={make}>
      <div className="spread">
        <div style={{ flex: 1, minWidth: 220 }}><h2>Mot de passe oublié</h2><p className="sub">Owner, coach ou adhérent : crée son lien et envoie-le-lui. À lui seul, car le lien ouvre son compte.</p></div>
        <div className="row"><input type="email" required value={email} onChange={(e) => { setEmail(e.target.value); setText('') }} placeholder="son adresse e-mail" aria-label="Adresse e-mail du compte" /><button className="btn" disabled={busy}>{busy ? '…' : 'Créer le lien'}</button></div>
      </div>
      {text && <><textarea readOnly rows={4} value={text} aria-label="Message à envoyer" onFocus={(e) => e.target.select()} />
        <div className="row end"><button type="button" className="btn small ghost" onClick={() => copy(text, toast, 'Message copié')}>Copier</button><a className="btn small" style={{ textDecoration: 'none' }} href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer">Envoyer sur WhatsApp</a></div></>}
    </form>
  )
}

// Numéro WhatsApp du bouton « Contacter le support » affiché aux owners et aux coachs
function SupportCard({ toast }) {
  const [saved, reload] = useSupport(true)
  const [draft, setDraft] = useState(null)
  const value = draft ?? saved ?? ''
  const invalid = !!value.trim() && !waNumber(value)
  async function save(e) {
    e.preventDefault()
    const v = value.trim() || null
    const { error } = await supabase.from('support_contact').upsert({ id: true, whatsapp: v, updated_at: new Date().toISOString() })
    if (error) return toast(error.message)
    await reload()
    setDraft(null)
    toast(v ? 'Numéro du support enregistré' : 'Bouton « Contacter le support » masqué')
  }
  return (
    <form className="card" onSubmit={save}>
      <div className="spread">
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2>Contacter le support</h2>
          <p className={'sub' + (invalid ? ' warntxt' : '')}>{invalid ? 'Numéro incomplet : vérifie les chiffres.' : 'Ton numéro WhatsApp : les owners et les coachs t’écrivent depuis leur menu. Laisse vide pour masquer le bouton.'}</p>
        </div>
        <div className="row">
          <input type="tel" value={value} onChange={(e) => setDraft(e.target.value)} placeholder="06 12 34 56 78" aria-label="Numéro WhatsApp du support" />
          <button className="btn" disabled={draft === null || invalid}>Enregistrer</button>
        </div>
      </div>
    </form>
  )
}

const academyBox = (id) => ACADEMY_URL + '#/admin/salles/' + id
/** Message d'accueil : un seul code pour la Box et l'Academy */
const ownerText = (name, code) => 'Salut ! Ton espace ' + name + ' est prêt.\n\n1. Crée ton compte : ' + window.location.origin + '/?code=' + code + '\n2. Ton code : ' + code + '\n\nLe même code ouvre aussi la formation : ' + ACADEMY_URL + '#/login?code=' + code
const codesText = (a) => a.codes + ' code' + (a.codes > 1 ? 's' : '') + ' (owner et coachs)'
/** Crée ou met à jour la salle jumelle dans l'Academy */
async function syncAcademy(id, opts) {
  const { data, error } = await supabase.rpc('admin_sync_academy', { p_box: id, ...opts })
  if (error) throw error
  return data
}

async function copy(text, toast, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg) } catch { window.prompt('Copie ce lien', text) }
}

// Logo et couleurs : même bloc à la création et dans « Gérer »
function BrandFields({ name, logo, onFile, onRemove, colors, setColors, hint, toast }) {
  const [up, setUp] = useState(false)
  const [err, setErr] = useState('')
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const bad = logoProblem(file)
    if (bad) return setErr(bad)
    setErr(''); setUp(true)
    try { await onFile(file) } catch (x) { setErr('Le logo n’est pas passé : ' + (x.message || 'erreur') + '. Réessaie.') }
    setUp(false)
  }
  return (
    <div className="stack full" style={{ gridColumn: '1 / -1' }}>
      <p className="phase" style={{ margin: 0 }}>Son espace</p>
      <div className="row">
        <div className="logobox" style={{ width: 64, height: 64 }}>{logo ? <img src={logo} alt="" /> : <span className="logoph" style={{ fontSize: 22 }}>{(name || '?').slice(0, 2).toUpperCase()}</span>}</div>
        <label className="btn small ghost" style={{ display: 'inline-block' }}>{up ? 'Envoi…' : logo ? 'Changer le logo' : 'Ajouter son logo'}<input type="file" disabled={up} accept="image/png,image/jpeg" hidden onChange={pick} /></label>
        {logo && <button type="button" className="btn small ghost" onClick={onRemove}>Retirer</button>}
      </div>
      {err && <p className="notice" role="alert">{err}</p>}
      <BrandColors value={colors} onChange={setColors} name={name} logo={logo} suggestion={hint} />
    </div>
  )
}

function NewBox({ toast, onClose, onDone }) {
  const [f, setF] = useState({ name: '', city: '', email: '', status: 'pilote', coaches: '' })
  const [twin, setTwin] = useState(true)
  const [done, setDone] = useState(null)
  const [file, setFile] = useState(null)
  const [logo, setLogo] = useState('')
  const [hint, setHint] = useState(null)
  const [colors, setColors] = useState({ brand_color: null, brand_side: null })
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  async function onFile(x) {
    setFile(x); setLogo(URL.createObjectURL(x))
    const c = await logoColor(x).catch(() => null)
    setHint(c)
    if (c) setColors((v) => (v.brand_color ? v : { ...v, brand_color: c }))
  }
  async function save(e) {
    e.preventDefault()
    setBusy(true)
    const { data: id, error } = await supabase.rpc('create_box', { box_name: f.name })
    if (error) { setBusy(false); return toast(error.message) }
    const { error: e1 } = await supabase.from('boxes').update({ city: f.city.trim() || null, status: f.status, ...colors }).eq('id', id)
    if (e1) toast(e1.message)
    if (file) try { await uploadLogo(id, file) } catch (err) { toast('Salle créée, mais le logo n’est pas passé : ajoute-le depuis « Gérer ». ' + (err.message || '')) }
    const names = [...new Set(f.coaches.split(/[,;\n]/).map((x) => x.trim().slice(0, 60)).filter(Boolean))]
    if (names.length) {
      const { error: e3 } = await supabase.from('coaches').insert(names.map((name) => ({ box_id: id, name })))
      if (e3) toast(e3.message)
    }
    let academy = null
    if (twin) try { academy = await syncAcademy(id, { p_create: true }) } catch (err) { academy = { error: err.message } }
    setDone({ academy, coaches: names.length })
    if (f.email.trim()) {
      const { data: inv, error: e2 } = await supabase.from('invitations').insert({ box_id: id, email: f.email.trim().toLowerCase(), role: 'owner' }).select().single()
      if (e2) toast(e2.message)
      else { setLink(inviteLink(inv.token)); copy(inviteLink(inv.token), toast, "Salle créée, lien d'invitation copié") }
    } else toast('Salle créée')
    setBusy(false)
  }
  return (
    <Modal title="Nouvelle salle" onClose={done ? onDone : onClose}>
      {done && !busy ? (
        <div className="stack">
          <p>La salle <b>{f.name}</b> est créée{done.coaches ? ', avec ' + done.coaches + ' fiche' + (done.coaches > 1 ? 's' : '') + ' coach' : ''}.</p>
          {done.academy && (done.academy.error ? <p className="notice">Pas encore créée dans l’Academy : {done.academy.error}. Réessaie depuis « Gérer ».</p>
            : <><p className="notice">{done.academy.created ? 'Créée aussi' : 'Reliée à la salle du même nom'} dans l’Academy, avec {codesText(done.academy)}. <a href={academyBox(done.academy.id)} target="_blank" rel="noreferrer">Voir les codes ↗</a></p>
              {done.academy.owner_code && <div className="prow"><div style={{ flex: 1 }}><b>Code de l’owner : <span className="num">{done.academy.owner_code}</span></b><div className="sub">Le même pour la Box et l’Academy. Compte actif tout de suite, sans e-mail.</div></div><button type="button" className="btn small" onClick={() => copy(ownerText(f.name, done.academy.owner_code), toast, 'Message copié')}>Copier le message</button></div>}</>)}
          {link && !done.academy?.owner_code && <><p>Envoie ce lien à <b>{f.email}</b> : il crée son compte avec cette adresse et arrive directement dans son espace, avec son logo et ses couleurs.</p>
          <div className="linkbox"><code>{link}</code></div></>}
          <div className="row end">{link && !done.academy?.owner_code && <button className="btn ghost" onClick={() => copy(link, toast, 'Lien copié')}>Copier à nouveau</button>}<button className="btn" onClick={onDone}>Terminé</button></div>
        </div>
      ) : (
        <form className="form" onSubmit={save}>
          <label className="full">Nom de la salle<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex. : CrossFit Canet" /></label>
          <label>Ville<input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Ex. : Perpignan" /></label>
          <label>Statut<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="pilote">Pilote</option><option value="active">Active</option></select></label>
          <label className="full">E-mail de l'owner (invitation)<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="owner@salle.fr" /></label>
          <label className="full">Prénoms des coachs à former<input value={f.coaches} onChange={(e) => setF({ ...f, coaches: e.target.value })} placeholder="Ex. : Léa, Hugo, Mehdi" /></label>
          <label className="inline full"><input type="checkbox" checked={twin} onChange={(e) => setTwin(e.target.checked)} /> Créer aussi la salle dans l’Academy, avec un code par coach</label>
          <BrandFields name={f.name} logo={logo} onFile={onFile} onRemove={() => { setFile(null); setLogo(''); setHint(null) }} colors={colors} setColors={setColors} hint={hint} toast={toast} />
          <div className="row full end"><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={busy}>{busy ? 'Création…' : 'Créer la salle'}</button></div>
        </form>
      )}
    </Modal>
  )
}

function ManageBox({ box, toast, onClose, onChange, onOpen, onToggleModule }) {
  const [people, setPeople] = useState([])
  const [invites, setInvites] = useState([])
  const [coaches, setCoaches] = useState([])
  const [f, setF] = useState({ status: box.status, city: box.city || '', admin_notes: box.admin_notes || '', name: box.name })
  const [inv, setInv] = useState({ email: '', role: 'owner', coach_id: '' })
  const [logo, setLogo] = useState('')
  const [hint, setHint] = useState(null)
  const [colors, setColors] = useState(null)
  const [start, setStart] = useState('')
  const [academy, setAcademy] = useState(null)
  const [syncing, setSyncing] = useState(false)
  useEffect(() => { syncAcademy(box.id, {}).then(setAcademy, (e) => setAcademy({ error: e.message })) }, [box.id])
  async function sync() {
    setSyncing(true)
    try { const a = await syncAcademy(box.id, { p_create: true }); setAcademy(a); toast(a.created ? 'Salle créée dans l’Academy' : 'Academy à jour') } catch (e) { toast(e.message) }
    setSyncing(false)
  }
  useEffect(() => {
    supabase.from('boxes').select('logo_url, brand_color, brand_side, support_start').eq('id', box.id).single().then(({ data }) => {
      setLogo(data?.logo_url || ''); if (data) setColors({ brand_color: data.brand_color, brand_side: data.brand_side }); setStart(data?.support_start || '')
    })
  }, [box.id])
  async function onFile(x) {
    setLogo(await uploadLogo(box.id, x, logo))
    setHint(await logoColor(x).catch(() => null))
    toast('Logo enregistré')
    onChange()
  }
  async function onRemove() {
    if (!window.confirm('Retirer le logo ?')) return
    try { await removeLogo(box.id, logo); setLogo(''); onChange() } catch (err) { toast(err.message || String(err)) }
  }

  const load = useCallback(async () => {
    const [{ data: p }, { data: i }, { data: c }] = await Promise.all([
      supabase.rpc('admin_box_people', { p_box: box.id }),
      supabase.from('invitations').select('*').eq('box_id', box.id).is('accepted_at', null).order('created_at', { ascending: false }),
      supabase.from('coaches').select('id, name, role_label').eq('box_id', box.id).order('name'),
    ])
    setPeople(p || []); setInvites(i || []); setCoaches(c || [])
  }, [box.id])
  useEffect(() => { load() }, [load])

  async function saveInfo(e) {
    e.preventDefault()
    const { error } = await supabase.from('boxes').update({ name: f.name.trim(), status: f.status, city: f.city.trim() || null, admin_notes: f.admin_notes.trim() || null, ...(colors ? { ...colors, support_start: start || null } : {}) }).eq('id', box.id)
    if (error) return toast(error.message)
    // nom et ville suivent dans l'Academy ; si elle ne répond pas, la salle est quand même enregistrée ici
    let miss = false
    if (academy?.linked) try { setAcademy(await syncAcademy(box.id, { p_rename: true })) } catch { miss = true }
    toast(miss ? 'Salle mise à jour ici, mais pas dans l’Academy' : 'Salle mise à jour')
    onChange()
  }
  async function invite(e) {
    e.preventDefault()
    if (inv.role === 'coach' && !inv.coach_id) return toast('Choisis la fiche coach à relier (créée par l’owner dans Équipe)')
    const { data, error } = await supabase.from('invitations').insert({ box_id: box.id, email: inv.email.trim().toLowerCase(), role: inv.role, coach_id: inv.role === 'coach' ? inv.coach_id : null }).select().single()
    if (error) return toast(error.message)
    copy(inviteLink(data.token), toast, 'Invitation créée, lien copié')
    setInv({ email: '', role: inv.role, coach_id: '' })
    load(); onChange()
  }
  async function revoke(i) {
    const { error } = await supabase.from('invitations').delete().eq('id', i.id)
    if (error) return toast(error.message)
    load(); onChange()
  }
  async function remove(p) {
    if (!window.confirm('Retirer l’accès ' + (p.role === 'owner' ? 'owner' : 'coach') + ' de ' + p.email + ' à ' + box.name + ' ?')) return
    const { error } = await supabase.rpc('admin_remove_access', { p_box: box.id, p_user: p.user_id })
    if (error) return toast(error.message)
    load(); onChange()
  }
  async function disconnectStripe() {
    if (!window.confirm('Détacher le compte Stripe de ' + box.name + ' ? L’owner devra reconnecter sa salle depuis l’onglet Paiements. Les abonnements déjà payés sur l’ancien compte ne seront plus suivis.')) return
    try { await stripeApi('disconnect', { box_id: box.id, close: true }) } catch (e) { return toast(e.message) }
    toast('Compte Stripe détaché')
    onChange()
  }
  const linked = (cid) => people.some((p) => p.coach_name && coaches.find((c) => c.id === cid && c.name === p.coach_name))

  return (
    <Modal title={box.name} onClose={onClose} wide>
      <div className="stack">
        <form className="form" onSubmit={saveInfo}>
          <label>Nom<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
          <label>Ville<input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
          <label>Statut<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v[1]}</option>)}</select></label>
          {colors && <label>Début de l'accompagnement<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>}
          {colors && <BrandFields name={f.name} logo={logo} onFile={onFile} onRemove={onRemove} colors={colors} setColors={setColors} hint={hint} toast={toast} />}
          <label className="full">Notes privées (visibles par toi seul)<textarea value={f.admin_notes} onChange={(e) => setF({ ...f, admin_notes: e.target.value })} placeholder="Ex. : contrat signé le…, prochaine visio le…, point d'attention…" /></label>
          <div className="row full end"><button className="btn ghost" type="button" onClick={() => onOpen(box.id)}>Ouvrir la salle</button><button className="btn">Enregistrer</button></div>
        </form>

        <div className="prow">
          <div style={{ flex: 1 }}><b>Academy</b> {academy && !academy.error && <Pill cls={academy.linked ? 'good' : 'neutral'}>{academy.linked ? 'Reliée' : 'Pas reliée'}</Pill>}
            <div className="sub">{!academy ? 'Vérification…' : academy.error ? academy.error : academy.linked ? codesText(academy) + ', ' + academy.used + ' utilisé' + (academy.used > 1 ? 's' : '') + ' dans l’Academy. Chaque code ouvre aussi la Box. Si tu ajoutes des fiches coach, mets à jour pour créer leurs codes.' : 'Crée la même salle dans l’Academy, avec un code par fiche coach. Si une salle du même nom y existe déjà, elle est reliée.'}</div></div>
          {academy?.owner_code && <button type="button" className="btn small ghost" onClick={() => copy(ownerText(box.name, academy.owner_code), toast, 'Message pour l’owner copié')}>Code owner : {academy.owner_code}</button>}
          {academy?.linked && <a className="btn small ghost" style={{ textDecoration: 'none' }} href={academyBox(academy.id)} target="_blank" rel="noreferrer">Voir les codes ↗</a>}
          {academy && !academy.error && <button type="button" className="btn small" disabled={syncing} onClick={sync}>{syncing ? '…' : academy.linked ? 'Mettre à jour' : 'Créer dans l’Academy'}</button>}
        </div>

        <div className="prow">
          <div style={{ flex: 1 }}><b>Module réservations</b> <Pill cls={box.booking_module ? 'good' : 'neutral'}>{box.booking_module ? 'Activé' : 'Coupé'}</Pill><div className="sub">{box.booking_module ? 'Inscription des adhérents par code salle, réservation des cours, formules en boutique et paiement en ligne.' : 'DS Box se pose à côté du logiciel de la salle : pilotage, équipe, essais, rentabilité. Pas de réservation ni de boutique adhérent.'}</div></div>
          <button className={'btn small' + (box.booking_module ? ' ghost' : '')} onClick={onToggleModule}>{box.booking_module ? 'Couper' : 'Activer'}</button>
        </div>

        {box.booking_module && <div className="prow">
          <div style={{ flex: 1 }}><b>Paiement en ligne</b><div className="sub">{box.stripe_account_id ? (box.stripe_charges_enabled ? 'Actif · ' : 'Inscription Stripe en cours · ') + box.stripe_account_id : 'Pas encore connecté : l’owner le fait depuis son onglet Paiements'}</div></div>
          {box.stripe_account_id && <button className="btn small ghost" onClick={disconnectStripe}>Détacher le compte Stripe</button>}
        </div>}

        <div>
          <p className="phase">Accès salle</p>
          <div className="list">
            {people.map((p) => (
              <div className="prow" key={p.user_id}>
                <div style={{ flex: 1, minWidth: 200 }}><b>{p.full_name || p.email}</b><div className="sub">{p.email} · {p.role === 'owner' ? 'Owner' : 'Coach' + (p.coach_name ? ' (' + p.coach_name + ')' : '')} · depuis le {fmt(p.created_at.slice(0, 10))}</div></div>
                <button className="btn small ghost" onClick={() => remove(p)}>Retirer l'accès</button>
              </div>
            ))}
            {!people.length && <Empty>Personne n'a encore accès à l'espace salle.</Empty>}
          </div>
        </div>

        {invites.length > 0 && <div>
          <p className="phase">Invitations en attente</p>
          {invites.map((i) => (
            <div className="prow" key={i.id}>
              <div style={{ flex: 1 }}><b>{i.email}</b><div className="sub">{i.role === 'owner' ? 'Owner' : 'Coach'} · envoyée le {fmt(i.created_at.slice(0, 10))}</div></div>
              <button className="btn small ghost" onClick={() => copy(inviteLink(i.token), toast, 'Lien copié')}>Copier le lien</button>
              <button className="btn small ghost" onClick={() => revoke(i)}>Annuler</button>
            </div>
          ))}
        </div>}

        <form className="form sep" onSubmit={invite}>
          <label>Inviter (e-mail)<input type="email" required value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></label>
          <label>Accès<select value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })}><option value="owner">Owner</option><option value="coach">Coach</option></select></label>
          {inv.role === 'coach' && <label className="full">Fiche coach<select value={inv.coach_id} onChange={(e) => setInv({ ...inv, coach_id: e.target.value })}>
            <option value="">{coaches.length ? 'Choisir…' : 'Aucune fiche : l’owner doit d’abord créer ses coachs'}</option>
            {coaches.filter((c) => !linked(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.role_label}</option>)}
          </select></label>}
          <div className="row full end"><button className="btn">Créer l'invitation et copier le lien</button></div>
        </form>
      </div>
    </Modal>
  )
}
