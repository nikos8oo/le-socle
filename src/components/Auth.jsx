import { useEffect, useState } from 'react'
import { applyBrand } from '../lib/brand'
import { ROLE_LBL, cleanCode, fullCode, signupFn, spaceOf } from '../lib/signup'
import { supabase } from '../lib/supabase'
import { Brand } from './Shell'

const MSG = {
  'Invalid login credentials': 'E-mail ou mot de passe incorrect.',
  'Email not confirmed': 'Ce compte n’est pas encore actif. Écris à Drill’s & Skills.',
}
const tr = (m) => MSG[m] || m

/** Connexion, création de compte par code (un seul champ pour tout le monde) et nouveau mot de passe par lien. */
export default function Auth({ recovery, resetToken, onRecovered, setSpace }) {
  const invite = localStorage.getItem('socle-invite')
  const [mode, setMode] = useState(recovery || resetToken ? 'newpass' : localStorage.getItem('socle-join') || invite ? 'signup' : 'login')
  const [f, setF] = useState({ first: '', last: '', email: '', password: '', code: cleanCode(localStorage.getItem('socle-join') || '') })
  const [what, setWhat] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const go = (m) => { setMode(m); setErr('') }

  // lien d'invitation : accueil au nom, au logo et aux couleurs de la salle
  const [host, setHost] = useState(null)
  useEffect(() => {
    if (invite) supabase.rpc('invitation_brand', { invite_token: invite }).then(({ data }) => setHost(data?.[0] || null))
  }, [invite])
  useEffect(() => {
    const t = document.documentElement.getAttribute('data-theme')
    applyBrand(host, t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches)
  }, [host])

  async function check(code) {
    if (code.length < 4) return setWhat(null)
    try { const r = await signupFn({ action: 'check', code }); setWhat({ code, ...r }) } catch (e) { setWhat({ code, error: e.message }) }
  }
  useEffect(() => {
    if (mode === 'signup' && !invite && (fullCode(f.code) || f.code === cleanCode(localStorage.getItem('socle-join') || '-')) && what?.code !== f.code) check(f.code)
  }, [f.code, mode]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
        if (error) throw error
      } else if (mode === 'signup') {
        const r = await signupFn({ action: 'create', first: f.first, last: f.last, email: f.email, password: f.password, ...(invite ? { invite } : { code: f.code }) })
        // le compte est déjà rattaché : rien à rejouer après la connexion
        localStorage.removeItem('socle-invite'); localStorage.removeItem('socle-join')
        localStorage.setItem('socle-box', r.box_id)
        setSpace(spaceOf(r.role))
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
        if (error) throw error
      } else if (mode === 'newpass') {
        if (f.password.length < 8) throw new Error('Le mot de passe doit faire au moins 8 caractères.')
        if (resetToken) {
          // le lien n'est utilisé qu'à l'envoi : l'aperçu WhatsApp ne peut pas le griller
          const { error } = await supabase.auth.verifyOtp({ token_hash: resetToken, type: 'recovery' })
          if (error) throw new Error('Ce lien a déjà servi ou a expiré. Demandes-en un nouveau.')
        }
        const { error } = await supabase.auth.updateUser({ password: f.password })
        if (error) throw error
        onRecovered && onRecovered()
      }
    } catch (e2) {
      setErr(tr(e2.message || String(e2)))
    }
    setBusy(false)
  }

  const titles = { login: 'Connexion', signup: 'Créer un compte', forgot: 'Mot de passe oublié', newpass: 'Nouveau mot de passe' }
  return (
    <div className="authwrap">
      <div className="authcard">
        <Brand dark box={host} />
        <h1>{titles[mode]}</h1>
        {mode === 'signup' && (invite
          ? <p className="notice">{host ? <>Bienvenue dans l’espace de {host.name}. </> : 'Tu as été invité dans une salle. '}Utilise l’adresse e-mail qui a reçu l’invitation.</p>
          : <p className="sub">Adhérent, coach ou owner : ton code ouvre ton espace tout de suite.</p>)}
        {mode === 'forgot' ? <p>Demande un lien à ta salle ou à Drill's &amp; Skills. Tu le recevras par message, et tu choisiras un nouveau mot de passe.</p> : (
          <form onSubmit={submit} className="stack">
            {mode === 'signup' && <div className="twocol">
              <label>Prénom<input value={f.first} onChange={set('first')} required maxLength={30} autoComplete="given-name" /></label>
              <label>Nom<input value={f.last} onChange={set('last')} required maxLength={30} autoComplete="family-name" /></label>
            </div>}
            {mode !== 'newpass' && <label>E-mail<input type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></label>}
            <label>{mode === 'newpass' ? 'Nouveau mot de passe' : 'Mot de passe'}<input type="password" value={f.password} onChange={set('password')} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 8} placeholder={mode === 'login' ? '' : '8 caractères minimum'} /></label>
            {mode === 'signup' && !invite && <label>Code
              <input className="codeinput" value={f.code} required minLength={4} maxLength={20} autoComplete="off" autoCapitalize="characters" placeholder="Code de ta salle, ou code coach / owner"
                onChange={(e) => { setF({ ...f, code: cleanCode(e.target.value) }); setWhat(null) }} onBlur={() => what?.code !== f.code && check(f.code)} />
              {what && what.code === f.code && (what.error || what.used ? <span className="warntxt" role="alert">{what.error || 'Ce code a déjà été utilisé.'}</span> : <span className="oktxt">{what.box_name} · {ROLE_LBL[what.role]}</span>)}
            </label>}
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn" disabled={busy}>{busy ? 'Un instant…' : { login: 'Se connecter', signup: 'Créer mon compte', newpass: 'Enregistrer' }[mode]}</button>
          </form>
        )}
        {mode !== 'newpass' && (
          <div className="authlinks">
            {mode !== 'login' && <button className="linkbtn" onClick={() => go('login')}>J'ai déjà un compte</button>}
            {mode === 'login' && <button className="linkbtn" onClick={() => go('signup')}>Créer un compte avec un code</button>}
            {mode === 'login' && <button className="linkbtn" onClick={() => go('forgot')}>Mot de passe oublié</button>}
          </div>
        )}
      </div>
    </div>
  )
}
