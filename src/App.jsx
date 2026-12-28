import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'
import { useBox } from './lib/useBox'
import { signupFn, spaceOf } from './lib/signup'
import { supportLink, useSupport } from './lib/support'
import Auth from './components/Auth'
import BoxPicker from './components/BoxPicker'
import { useToast } from './components/ui'
import Today from './views/Today'
import Planning from './views/Planning'
import Trials from './views/Trials'
import Events from './views/Events'
import Team from './views/Team'
import Resources from './views/Resources'
import Athlete from './views/Athlete'
import Members from './views/Members'
import Plans from './views/Plans'
import AdminConsole from './views/AdminConsole'
import Payments from './views/Payments'
import BoxInfo from './views/BoxInfo'
import Dashboard from './views/Dashboard'
import Finance from './views/Finance'
import { applyBrand } from './lib/brand'
import Shell, { Brand } from './components/Shell'

// Onglets du quotidien dans la barre ; la gestion de la salle dans la roue des réglages
const OWNER_TABS = [['stats', 'Tableau de bord'], ['today', "Aujourd'hui"], ['planning', 'Planning'], ['members', 'Adhérents'], ['trials', "Séances d'essai"], ['events', 'Événements']]
const OWNER_SETTINGS = [['infos', 'Infos de la salle', 'Nom, logo, coordonnées, message de bienvenue'], ['finance', 'Rentabilité', 'Charges, salaires, revenu réel par adhérent'], ['plans', 'Formules et tarifs', 'Ce que tes adhérents achètent, demandes à valider'], ['payments', 'Paiement en ligne', 'Ton compte Stripe et l’encaissement par carte'], ['team', 'Équipe', 'Coachs, observations, accès'], ['resources', 'Ressources', 'Documents de la méthode, formation']]
const ATH_TABS = [['book', 'Réserver'], ['mine', 'Mes réservations'], ['shop', 'Boutique']]
const COACH_TABS = [['today', "Aujourd'hui"], ['planning', 'Planning'], ['trials', 'Mes essais et suivis'], ['events', 'Événements'], ['resources', 'Ressources']]

export default function App() {
  const [session, setSession] = useState(undefined)
  const [recovery, setRecovery] = useState(false)
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get('nouveau-mot-de-passe'))
  const [boxes, setBoxes] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [boxId, setBoxId] = useState(() => localStorage.getItem('socle-box') || null)
  const [tab, setTab] = useState('today')
  const [menu, setMenu] = useState(false)
  const [joinClash, setJoinClash] = useState(null)
  const [space, setSpaceRaw] = useState(() => localStorage.getItem('socle-space') || '')
  const setSpace = (v) => { setSpaceRaw(v); if (v) localStorage.setItem('socle-space', v); else localStorage.removeItem('socle-space') }
  const [theme, setTheme] = useState(() => localStorage.getItem('socle-theme') || '')
  const [toast, toastNode] = useToast()

  // invitation passée dans l'URL : on la garde jusqu'à la connexion
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    const inv = p.get('invite')
    const join = p.get('rejoindre') || p.get('code')
    if (inv) { localStorage.setItem('socle-invite', inv); localStorage.setItem('socle-space', 'salle'); setSpaceRaw('salle') }
    if (join) { localStorage.setItem('socle-join', join); if (!join.includes('-')) { localStorage.setItem('socle-space', 'athlete'); setSpaceRaw('athlete') } }
    // lien direct vers un module, par exemple depuis une leçon de la formation : ?module=planning
    const mod = p.get('module')
    if (mod) setTab(mod)
    const st = p.get('stripe'), pay = p.get('paiement')
    if (st) { setTab('payments'); setTimeout(() => toast(st === 'retour' ? 'Retour de Stripe : vérification de ton compte…' : 'Lien expiré : clique à nouveau sur « Activer le paiement en ligne »'), 600) }
    if (pay) { setTab(pay === 'ok' ? 'mine' : 'shop'); setTimeout(() => toast(pay === 'ok' ? 'Paiement réussi ! Ta formule s’active dans quelques secondes.' : 'Paiement annulé : rien n’a été débité.'), 600) }
    if (inv || join || mod || st || pay || p.get('nouveau-mot-de-passe')) window.history.replaceState(null, '', window.location.pathname)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      if (evt === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (theme) document.documentElement.setAttribute('data-theme', theme)
    else document.documentElement.removeAttribute('data-theme')
  }, [theme])

  const loadBoxes = useCallback(async () => {
    if (!session) return
    const uid = session.user.id
    const inv = localStorage.getItem('socle-invite')
    if (inv) {
      const { data, error } = await supabase.rpc('accept_invitation', { invite_token: inv })
      localStorage.removeItem('socle-invite')
      if (error) toast(error.message)
      else { toast('Invitation acceptée, bienvenue !'); setBoxId(data); localStorage.setItem('socle-box', data) }
    }
    // lien d'inscription adhérent : gardé en mémoire locale, ou dans le compte s'il a été créé ailleurs
    const jc = localStorage.getItem('socle-join') || session.user.user_metadata?.join_code
    if (jc && jc.includes('-')) {
      // code coach ou owner ouvert par quelqu'un de déjà connecté
      localStorage.removeItem('socle-join')
      try { const r = await signupFn({ action: 'redeem', code: jc }); setSpace(spaceOf(r.role)); setBoxId(r.box_id); localStorage.setItem('socle-box', r.box_id); toast('Bienvenue chez ' + r.box_name + ' !') } catch (e) { toast(e.message) }
    } else if (jc) {
      localStorage.removeItem('socle-join')
      const { data: already } = await supabase.from('box_members').select('role, boxes!inner(join_code, name)').eq('user_id', uid).eq('boxes.join_code', jc).maybeSingle()
      if (already && already.role !== 'adherent') {
        setJoinClash({ code: jc, name: already.boxes.name, role: already.role })
      } else if (!already) {
        const { data, error } = await supabase.rpc('join_box', { code: jc, full_name: session.user.user_metadata?.full_name || null })
        if (error) toast(error.message)
        else { toast('Bienvenue ! Tu peux réserver tes cours.'); setBoxId(data); localStorage.setItem('socle-box', data) }
      }
      if (session.user.user_metadata?.join_code) supabase.auth.updateUser({ data: { join_code: null } })
    }
    const [{ data: bx }, { data: mem }, { data: adm }] = await Promise.all([
      supabase.from('boxes').select('id, name, settings, join_code, stripe_account_id, stripe_charges_enabled, logo_url, tagline, address, postal_code, city, phone, email, website, instagram, siret, opening_hours, welcome_message, rules_url, is_demo, booking_module, brand_color, brand_side, support_start').order('created_at'),
      supabase.from('box_members').select('box_id, role, coach_id').eq('user_id', uid),
      supabase.from('platform_admins').select('user_id').eq('user_id', uid),
    ])
    setIsAdmin(!!(adm && adm.length))
    const list = (bx || []).map((b) => {
      const m = (mem || []).find((x) => x.box_id === b.id)
      return { ...b, myRole: m ? m.role : 'admin', myCoach: m ? m.coach_id : null }
    })
    setBoxes(list)
    // compte Stripe en cours de validation : on revérifie auprès de Stripe
    list.filter((b) => b.stripe_account_id && !b.stripe_charges_enabled).forEach(async (b) => {
      const { data: ok } = await supabase.rpc('refresh_stripe_status', { p_box: b.id })
      if (ok) setBoxes((prev) => prev.map((x) => (x.id === b.id ? { ...x, stripe_charges_enabled: true } : x)))
    })
    let sp = localStorage.getItem('socle-space') || ''
    if (!sp) { sp = list.some((b) => b.myRole !== 'adherent') || (adm && adm.length) ? 'salle' : 'athlete'; setSpace(sp) }
    const inSpace = list.filter((b) => (sp === 'athlete' ? b.myRole === 'adherent' : b.myRole !== 'adherent'))
    if (inSpace.length === 1 && !inSpace.some((b) => b.id === boxId) && !(sp === 'salle' && adm && adm.length)) setBoxId(inSpace[0].id)
  }, [session]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadBoxes() }, [loadBoxes])

  const spaceBoxes = useMemo(() => (boxes || []).filter((b) => (space === 'athlete' ? b.myRole === 'adherent' : b.myRole !== 'adherent')), [boxes, space])
  const box = useMemo(() => spaceBoxes.find((b) => b.id === boxId) || null, [spaceBoxes, boxId])
  const otherSpace = space === 'athlete' ? 'salle' : 'athlete'
  const hasOther = (boxes || []).some((b) => (otherSpace === 'athlete' ? b.myRole === 'adherent' : b.myRole !== 'adherent')) || (otherSpace === 'salle' && isAdmin)
  function switchSpace() { setSpace(otherSpace); setBoxId(null); localStorage.removeItem('socle-box'); setMenu(false); setTab('') }
  const role = box ? (box.myRole === 'coach' ? 'coach' : box.myRole === 'adherent' ? 'adherent' : 'owner') : null
  const { data, error, reload, log } = useBox(box && role !== 'adherent' ? box.id : null)

  // espace aux couleurs de la salle ouverte ; console et écrans communs aux couleurs Drill's & Skills
  const isDark = theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
  useEffect(() => {
    if (!session) return // l'écran d'invitation pose lui-même les couleurs de la salle
    applyBrand(box, isDark)
  }, [session, box, isDark])

  const [supportNumber] = useSupport(!!box && role !== 'adherent')

  if (session === undefined) return <div className="loading">Chargement…</div>
  if (!session || recovery || resetToken) return <Auth recovery={recovery} resetToken={resetToken} setSpace={setSpace} onRecovered={() => { setRecovery(false); setResetToken(null); toast('Mot de passe mis à jour') }} />
  if (!space) return <div className="loading">Chargement…</div>
  if (!boxes) return <div className="loading">Chargement de tes salles…</div>
  if (joinClash) {
    return (
      <div className="authwrap">
        <div className="authcard">
          <Brand dark />
          <h1>Lien d'inscription adhérent</h1>
          <p>Tu as ouvert le lien d'inscription de <b>{joinClash.name}</b>, mais tu es connecté avec ton compte <b>{joinClash.role === 'owner' ? 'owner' : 'coach'}</b> de cette salle.</p>
          <p className="sub">Ce lien sert à tes adhérents. Pour voir l'app comme eux, crée un compte adhérent avec une autre adresse e-mail (idéalement dans une fenêtre de navigation privée).</p>
          <button className="btn" onClick={async () => { localStorage.setItem('socle-join', joinClash.code); localStorage.removeItem('socle-box'); setJoinClash(null); await supabase.auth.signOut() }}>Me déconnecter et créer un compte adhérent</button>
          <button className="linkbtn" onClick={() => setJoinClash(null)}>Rester dans mon espace {joinClash.role === 'owner' ? 'owner' : 'coach'}</button>
        </div>
      </div>
    )
  }
  const userName = session.user.user_metadata?.full_name || ''
  const effDark0 = theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
  if (!box && space === 'salle' && isAdmin) {
    return (
      <>
        <Shell label="Espace admin" items={[['admin', 'Console admin']]} current="admin" onNav={() => {}}
          email={session.user.email} name={userName} badge="Admin" dark={effDark0} onTheme={() => { const t = effDark0 ? 'light' : 'dark'; setTheme(t); localStorage.setItem('socle-theme', t) }}
          menuItems={(close) => hasOther && <button onClick={() => { close(); switchSpace() }}>Passer à mon espace athlète</button>}
          onSignOut={() => { localStorage.removeItem('socle-box'); supabase.auth.signOut() }}>
          <AdminConsole toast={toast} onOpen={async (id) => { await loadBoxes(); setBoxId(id); localStorage.setItem('socle-box', id); setTab('stats'); window.scrollTo(0, 0) }} />
        </Shell>
        {toastNode}
      </>
    )
  }
  if (!box) {
    return <BoxPicker boxes={spaceBoxes} space={space} isAdmin={isAdmin} hasOther={hasOther} onSwitch={switchSpace} onPick={(id) => { setBoxId(id); localStorage.setItem('socle-box', id) }}
      onCreated={async (id, sp) => { if (sp) setSpace(sp); setBoxId(id); localStorage.setItem('socle-box', id); await loadBoxes() }}
      onSignOut={() => supabase.auth.signOut()} />
  }

  const tabs = role === 'owner' ? OWNER_TABS : role === 'adherent' ? ATH_TABS : COACH_TABS
  // Sans module réservations, DS Box se pose à côté du logiciel de la salle : pas de boutique ni de paiement en ligne
  const settingsTabs = role === 'owner' ? OWNER_SETTINGS.filter((t) => box.booking_module || !['plans', 'payments'].includes(t[0])) : []
  const current = tabs.some((t) => t[0] === tab) || settingsTabs.some((t) => t[0] === tab) ? tab : tabs[0][0]
  const inSettings = settingsTabs.find((t) => t[0] === current)
  const me = data ? data.coaches.find((c) => c.id === box.myCoach) : null
  const ctx = { box, role, data, reload, log, toast, session, myCoach: box.myCoach, me, isAdmin }
  const effDark = theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches

  return (
    <>
      <Shell box={box} label={(role === 'owner' ? 'Espace owner' : role === 'adherent' ? 'Espace athlète' : 'Espace coach')} items={tabs} settings={settingsTabs} current={current} onNav={setTab}
        email={session.user.email} name={userName} badge={(role === 'owner' ? 'Owner' : role === 'adherent' ? 'Adhérent' : 'Coach') + ' · ' + box.name}
        dark={effDark} onTheme={() => { const t = effDark ? 'light' : 'dark'; setTheme(t); localStorage.setItem('socle-theme', t) }} academy={role !== 'adherent'}
        support={role !== 'adherent' ? supportLink(supportNumber, { name: userName, box: box.name }) : null}
        menuItems={(close) => (
          <>
            {spaceBoxes.length > 1 && spaceBoxes.map((b) => <button key={b.id} onClick={() => { setBoxId(b.id); localStorage.setItem('socle-box', b.id); close() }}>{b.id === box.id ? '✓ ' : ''}{b.name}</button>)}
            <button onClick={() => { setBoxId(null); localStorage.removeItem('socle-box'); close() }}>{space === 'athlete' ? 'Rejoindre ou changer de salle' : 'Changer de salle'}</button>
            {isAdmin && space === 'salle' && <button onClick={() => { setBoxId(null); localStorage.removeItem('socle-box'); close() }}>← Console admin</button>}
            {hasOther && <button onClick={() => { close(); switchSpace() }}>{otherSpace === 'athlete' ? 'Passer à mon espace athlète' : 'Passer à l’espace salle'}</button>}
          </>
        )}
        onSignOut={() => { localStorage.removeItem('socle-box'); supabase.auth.signOut() }}>
      <main>
        {isAdmin && space === 'salle' && <div className="adminbar">
          <button className="btn small ghost" onClick={() => { setBoxId(null); localStorage.removeItem('socle-box') }}>← Toutes les salles</button>
          {spaceBoxes.length > 1 && <select aria-label="Changer de salle" value={box.id} onChange={(e) => { setBoxId(e.target.value); localStorage.setItem('socle-box', e.target.value) }}>{spaceBoxes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
        </div>}
        <div className="head">{box.logo_url && <img className="headlogo" src={box.logo_url} alt="" />}<h1 className="boxname">{box.name}</h1>{box.is_demo && <span className="pill warn">Mode démo</span>}{inSettings && <span className="crumb">⚙ Réglages · {inSettings[1]}</span>}</div>
        {error && <p className="notice">Erreur de chargement : {error} <button className="btn small ghost" onClick={reload}>Réessayer</button></p>}
        {role === 'adherent' && !box.booking_module ? <div className="card"><h2>Réservations indisponibles</h2><p className="sub">{box.name} n'utilise pas la réservation en ligne dans DS Box. Continue de réserver tes cours avec l'outil habituel de ta salle.</p></div> : role === 'adherent' ? <Athlete box={box} tab={current} toast={toast} /> : !data ? <div className="loading">Chargement…</div> : (
          <>
            {current === 'today' && <Today {...ctx} goTo={setTab} />}
            {current === 'planning' && <Planning {...ctx} onBoxChange={loadBoxes} />}
            {current === 'members' && <Members {...ctx} onBoxChange={loadBoxes} />}
            {current === 'plans' && <Plans {...ctx} goTo={setTab} />}
            {current === 'payments' && <Payments {...ctx} />}
            {current === 'infos' && <BoxInfo {...ctx} onBoxChange={loadBoxes} />}
            {current === 'finance' && <Finance {...ctx} />}
            {current === 'stats' && <Dashboard {...ctx} goTo={setTab} />}
            {current === 'trials' && <Trials {...ctx} />}
            {current === 'events' && <Events {...ctx} />}
            {current === 'team' && <Team {...ctx} />}
            {current === 'resources' && <Resources {...ctx} />}
          </>
        )}
      </main>
      </Shell>
      {toastNode}
    </>
  )
}
