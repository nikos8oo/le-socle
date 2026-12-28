import { useState } from 'react'
import { cleanCode, signupFn, spaceOf } from '../lib/signup'
import { supabase } from '../lib/supabase'

const ROLE = { owner: 'Owner', coach: 'Coach', adherent: 'Adhérent', admin: 'Admin plateforme' }

export default function BoxPicker({ boxes, space, onPick, onCreated, onSignOut, isAdmin, hasOther, onSwitch }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  // un seul champ : code de la salle, ou code coach / owner
  async function redeem(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try { const r = await signupFn({ action: 'redeem', code }); await onCreated(r.box_id, spaceOf(r.role)) } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  async function create(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('create_box', { box_name: name.trim() })
    setBusy(false)
    if (error) return setErr(error.message)
    onCreated(data)
  }

  const athlete = space === 'athlete'
  return (
    <div className="authwrap">
      <div className="authcard" style={{ maxWidth: 520 }}>
        <div className="brand dark"><span className="logo">DS</span><span className="name"><b>Drill's &amp; Skills</b><small>Box</small></span></div>

        {boxes.length > 0 && <>
          <h1>{athlete ? 'Mes salles' : 'Mes salles accompagnées'}</h1>
          <div className="list">
            {boxes.map((b) => (
              <button key={b.id} className="boxrow" onClick={() => onPick(b.id)}>
                <span className="row" style={{ gap: 10 }}>{b.logo_url && <img className="picklogo" src={b.logo_url} alt="" />}<b>{b.name}</b></span><span className="sub">{ROLE[b.myRole] || 'Admin plateforme'}</span>
              </button>
            ))}
          </div>
        </>}

        {!isAdmin && <>
          <h1 style={{ marginTop: boxes.length ? 18 : 0 }}>{boxes.length ? 'Rejoindre une autre salle' : 'Rejoindre ma salle'}</h1>
          <p className="sub">Entre le code de ta salle si tu es adhérent, ou ton code coach ou owner.</p>
          <form onSubmit={redeem} className="row">
            <input className="codeinput" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="CODE" maxLength={20} required style={{ flex: 1 }} aria-label="Ton code" autoCapitalize="characters" autoComplete="off" />
            <button className="btn" disabled={busy || code.length < 4}>{busy ? '…' : 'Rejoindre'}</button>
          </form>
        </>}

        {!athlete && isAdmin && <>
          <h2 style={{ marginTop: 10 }}>Créer une salle</h2>
          <p className="sub">Tu es administrateur Drill's &amp; Skills. Crée la salle, puis donne son code à l'owner.</p>
          <form onSubmit={create} className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la box, ex. CrossFit Canet" required style={{ flex: 1 }} aria-label="Nom de la box" />
            <button className="btn" disabled={busy}>Créer</button>
          </form>
        </>}

        {err && <p className="err">{err}</p>}
        {hasOther && <button className="linkbtn" onClick={onSwitch}>{athlete ? 'Aller à l’espace salle' : 'Aller à mon espace athlète'}</button>}
        <button className="linkbtn" onClick={onSignOut}>Se déconnecter</button>
      </div>
    </div>
  )
}
