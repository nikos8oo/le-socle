import { brandVars, DEFAULT_COLOR, DEFAULT_SIDE } from '../lib/brand'

/** Choix des deux couleurs de la salle, avec aperçu. value : { brand_color, brand_side } (null = couleurs Drill's & Skills) */
export default function BrandColors({ value, onChange, name, logo, suggestion }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value })
  const custom = value.brand_color || value.brand_side
  return (
    <div className="brandpick">
      <div className="stack" style={{ gap: 10 }}>
        <label className="colorline"><input type="color" value={value.brand_color || DEFAULT_COLOR} onChange={set('brand_color')} /><span><b>Couleur principale</b>Boutons et repères</span></label>
        <label className="colorline"><input type="color" value={value.brand_side || DEFAULT_SIDE} onChange={set('brand_side')} /><span><b>Couleur du menu</b>Fond de la barre de navigation</span></label>
        <div className="row">
          {suggestion && suggestion !== value.brand_color && <button type="button" className="btn small ghost" onClick={() => onChange({ ...value, brand_color: suggestion })}><i className="swatch" style={{ background: suggestion }} /> Prendre la couleur du logo</button>}
          {custom && <button type="button" className="btn small ghost" onClick={() => onChange({ brand_color: null, brand_side: null })}>Couleurs Drill's &amp; Skills</button>}
        </div>
      </div>
      <div className="brandprev" style={brandVars(value, false)} aria-hidden="true">
        <div className="bp-side">{logo ? <img src={logo} alt="" /> : <span className="bp-logo">{(name || 'DS').slice(0, 2).toUpperCase()}</span>}<i className="on" /><i /><i /></div>
        <div className="bp-main"><b>{name || 'Ta salle'}</b><span className="bp-pill">Repère</span><span className="bp-btn">Bouton</span></div>
      </div>
    </div>
  )
}
