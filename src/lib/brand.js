// Couleurs de la salle : à partir de deux couleurs choisies, on calcule des teintes toujours lisibles, en clair comme en sombre.
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)) }
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
export const inkOn = (bg) => (contrast(bg, '#ffffff') >= 3.6 || contrast(bg, '#ffffff') >= contrast(bg, '#050505') ? '#ffffff' : '#050505')
// éloigne la couleur du fond, juste assez pour atteindre le contraste voulu
function visible(c, bg, min) {
  const to = lum(bg) > 0.4 ? '#000000' : '#ffffff'
  for (let t = 0; t < 1; t += 0.05) { const x = mix(c, to, t); if (contrast(x, bg) >= min) return x }
  return to
}

export const DEFAULT_SIDE = '#050505'
export const DEFAULT_COLOR = '#d1ec2d'
const HEX = /^#[0-9a-f]{6}$/i

/** Variables CSS de la salle. Objet vide = couleurs Drill's & Skills. */
export function brandVars(box, dark) {
  const v = {}
  const side = HEX.test(box?.brand_side || '') ? box.brand_side : null
  if (side) { v['--side'] = side; v['--side-rgb'] = rgb(inkOn(side)).join(',') }
  const main = HEX.test(box?.brand_color || '') ? box.brand_color : null
  if (main) {
    const surface = dark ? '#141416' : '#ffffff'
    const btn = visible(main, surface, 1.25), soft = mix(surface, main, dark ? 0.2 : 0.1), mark = visible(main, side || DEFAULT_SIDE, 1.6)
    Object.assign(v, {
      '--btn': btn, '--btn-ink': inkOn(btn), '--accent': visible(main, soft, 4.5), '--accent-soft': soft,
      '--sand': btn, '--sand-ink': inkOn(btn), '--sand-soft': soft, '--mark': mark, '--mark-ink': inkOn(mark),
    })
  }
  return v
}

let applied = []
export function applyBrand(box, dark) {
  const s = document.documentElement.style, v = brandVars(box, dark)
  applied.forEach((k) => s.removeProperty(k))
  applied = Object.keys(v)
  applied.forEach((k) => s.setProperty(k, v[k]))
}

/** Couleur vive dominante d'un logo (fichier ou blob), pour la proposer. null si le logo est noir, blanc ou gris. */
export async function logoColor(blob) {
  const img = await createImageBitmap(blob)
  const c = document.createElement('canvas'); c.width = c.height = 48
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 48)
  const d = g.getImageData(0, 0, 48, 48).data, bins = {}
  for (let i = 0; i < d.length; i += 4) {
    const p = [d[i], d[i + 1], d[i + 2]], max = Math.max(...p), min = Math.min(...p)
    if (d[i + 3] < 200 || max - min < 50) continue
    const k = p.map((x) => x >> 5).join(), b = (bins[k] ??= { n: 0, s: [0, 0, 0] })
    b.n++; p.forEach((x, j) => { b.s[j] += x })
  }
  const best = Object.values(bins).sort((a, b) => b.n - a.n)[0]
  return best && best.n >= 20 ? hex(best.s.map((x) => x / best.n)) : null
}
