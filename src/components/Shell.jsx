import { useEffect, useRef, useState } from 'react'
import {
  CalendarDays, Sun, CalendarRange, Users, UserPlus, PartyPopper, BookOpen, Store, CreditCard, Building2, PiggyBank,
  UsersRound, Ticket, ListChecks, ShoppingBag, ShieldCheck, TrendingUp, GraduationCap, Moon, LogOut, ChevronUp, ArrowUpRight, LifeBuoy,
} from 'lucide-react'
import { ACADEMY_URL } from '../lib/academy'

const ICONS = {
  today: Sun, planning: CalendarRange, members: Users, trials: UserPlus, stats: TrendingUp, events: PartyPopper, resources: BookOpen,
  infos: Building2, finance: PiggyBank, plans: Store, payments: CreditCard, team: UsersRound,
  book: CalendarDays, mine: Ticket, shop: ShoppingBag, admin: ShieldCheck, tasks: ListChecks,
}

/** Marque en haut du menu : celle de la salle (logo ou initiales), sinon Drill's & Skills */
export function Brand({ dark, box }) {
  if (box) {
    return (
      <div className={'brand' + (dark ? ' dark' : '')}>
        {box.logo_url ? <img className="logo" src={box.logo_url} alt="" /> : <span className="logo">{(box.name || '?').replace(/^(d[ée]mo · )?(crossfit )?/i, '').slice(0, 2).toUpperCase() || 'DS'}</span>}
        <span className="name"><b>{box.name}</b><small>avec Drill's &amp; Skills</small></span>
      </div>
    )
  }
  return (
    <div className={'brand' + (dark ? ' dark' : '')}>
      <span className="logo">DS</span>
      <span className="name"><b>Drill's &amp; Skills</b><small>Box</small></span>
    </div>
  )
}

/**
 * Mise en page commune avec la Drill's & Skills Academy : barre latérale noire (logo, navigation, compte en bas),
 * contenu sur fond gris clair. Sur mobile, la barre passe en haut et la navigation défile horizontalement.
 */
export default function Shell({ box, label, items, settings = [], current, onNav, email, name, badge, dark, onTheme, academy, support, menuItems, onSignOut, children }) {
  const [open, setOpen] = useState(false)
  const menu = useRef(null)
  // le menu du compte se ferme en cliquant ailleurs ou avec Échap
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!menu.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  const NavBtn = ([k, l, d]) => {
    const I = ICONS[k] || BookOpen
    return (
      <button key={k} className={'navbtn' + (current === k ? ' on' : '')} aria-current={current === k ? 'page' : undefined} title={d || l} onClick={() => { onNav(k); setOpen(false) }}>
        <I size={17} strokeWidth={2} /> <span>{l}</span>
      </button>
    )
  }
  return (
    <div className="shell">
      <aside className="side">
        <div className="side-top">
          <Brand box={box} />
          {label && <div className="side-label">{label}</div>}
        </div>
        <nav className="side-nav" aria-label="Navigation">
          {items.map(NavBtn)}
          {settings.length > 0 && <div className="side-sep">Réglages de la salle</div>}
          {settings.map(NavBtn)}
        </nav>
        <div className="side-foot">
          {academy && (
            <a className="navbtn" href={ACADEMY_URL} target="_blank" rel="noreferrer"><GraduationCap size={17} /> <span>DS Academy</span> <ArrowUpRight size={14} className="ext" /></a>
          )}
          {support && (
            <a className="navbtn" href={support} target="_blank" rel="noreferrer" title="Écrire à Drill's &amp; Skills sur WhatsApp"><LifeBuoy size={17} /> <span>Contacter le support</span> <ArrowUpRight size={14} className="ext" /></a>
          )}
          <button className="navbtn" onClick={onTheme}>{dark ? <Sun size={17} /> : <Moon size={17} />} <span>{dark ? 'Version claire' : 'Version sombre'}</span></button>
          <div className="menu usermenu" ref={menu}>
            <button className="usercard" onClick={() => setOpen(!open)} aria-expanded={open}>
              <span className="avatar">{(name || email || '?')[0].toUpperCase()}</span>
              <span className="who"><b>{name || email}</b><small>{badge}</small></span>
              <ChevronUp size={16} className="chev" />
            </button>
            {open && (
              <div className="menupanel up">
                <div className="sub" style={{ padding: '4px 8px' }}>{email}</div>
                {menuItems?.(() => setOpen(false))}
                {academy && <a className="menulink mobile-only" href={ACADEMY_URL} target="_blank" rel="noreferrer">🎓 DS Academy, la formation ↗</a>}
                {support && <a className="menulink mobile-only" href={support} target="_blank" rel="noreferrer">💬 Contacter le support ↗</a>}
                <button className="mobile-only" onClick={() => { onTheme(); setOpen(false) }}>{dark ? 'Version claire' : 'Version sombre'}</button>
                <button onClick={onSignOut}><LogOut size={14} style={{ verticalAlign: '-2px' }} /> Se déconnecter</button>
              </div>
            )}
          </div>
        </div>
      </aside>
      <div className="content">{children}</div>
    </div>
  )
}
