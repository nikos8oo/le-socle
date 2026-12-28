// Bilan PDF d'une salle (A4, une page, deux avec les coachs). Fabriqué dans le navigateur : rien n'est envoyé.
import { fmt, today } from './dates'
import { SOLID, SOURCES, ficheScore } from './method'
import { measures } from './impact'
import { contrast, inkOn } from './brand'

// les polices standard du PDF ne connaissent que l'alphabet latin courant
const txt = (s) => String(s ?? '').replace(/[\u202f\u00a0]/g, ' ').replace(/[’‘]/g, "'").replace(/−/g, '-').replace(/→/g, '>').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/[^\u0020-\u00ff€–—«»·\n]/g, '')
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

async function loadLogo(url) {
  try {
    const bmp = await createImageBitmap(await (await fetch(url)).blob())
    const c = document.createElement('canvas'); const k = Math.min(1, 400 / Math.max(bmp.width, bmp.height))
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    return { data: c.toDataURL('image/png'), r: c.width / c.height }
  } catch { return null } // le bilan part sans logo plutôt que pas du tout
}

/** Phrases « à retenir » : seulement les mesures connues des deux côtés, en hausse comme en baisse. */
export function highlights(x) {
  const what = { transfo: 'le taux de transformation', retention: 'la rétention', essais: 'le nombre d’essais par mois', cours: 'la part de points efficaces dans les cours évalués' }
  return measures(x).list.filter((m) => m.was != null && m.now != null).map((m) => {
    const d = m.now - m.was, w = what[m.k]
    const s = d === 0 ? w + ' est stable, à ' + m.now + m.suffix : w + ' passe de ' + m.was + m.suffix + ' à ' + m.now + m.suffix
    return s[0].toUpperCase() + s.slice(1) + (m.weak ? ' (tendance : moins de ' + SOLID + ' essais terminés sur une des périodes)' : '') + '.'
  })
}

export async function makeBilan({ box, x, trials, progress, comment, withCoaches }) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const W = 210, M = 16, IN = W - 2 * M, ink = [20, 20, 22], muted = [107, 104, 113]
  const side = box.brand_side || '#050505', main = box.brand_color || '#d1ec2d'
  // la couleur de la salle sert de texte seulement si elle se lit sur blanc
  const accent = contrast(main, '#ffffff') >= 3 ? rgb(main) : contrast(side, '#ffffff') >= 3 ? rgb(side) : ink
  const bar = contrast(main, '#ffffff') >= 1.25 ? rgb(main) : accent
  const T = (s, X, Y, { size = 10, bold, color = ink, align, w } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color)
    const lines = w ? doc.splitTextToSize(txt(s), w) : [txt(s)]
    doc.text(lines, X, Y, { align, lineHeightFactor: 1.35 })
    return lines.length * size * 0.3528 * 1.35
  }
  doc.setProperties({ title: txt('Bilan ' + box.name), author: "Drill's & Skills" })

  const logo = box.logo_url ? await loadLogo(box.logo_url) : null
  const on = rgb(inkOn(side))
  doc.setFillColor(...rgb(side)).rect(0, 0, W, 42, 'F')
  doc.setFillColor(...rgb(main)).rect(0, 42, W, 1.6, 'F')
  let left = M
  if (logo) {
    doc.setFillColor(255, 255, 255).roundedRect(M, 10, 22, 22, 3, 3, 'F')
    const w = logo.r >= 1 ? 19 : 19 * logo.r, h = logo.r >= 1 ? 19 / logo.r : 19
    doc.addImage(logo.data, 'PNG', M + 11 - w / 2, 21 - h / 2, w, h); left = M + 28
  }
  const size = Math.min(22, 22 * (W - left - M) / Math.max(1, doc.setFont('helvetica', 'bold').setFontSize(22).getTextWidth(txt(box.name))))
  T(box.name, left, 21, { size, bold: true, color: on })
  T('Bilan de l’accompagnement · ' + fmt(today()), left, 29, { size: 10.5, color: on })

  const { soon, list } = measures(x)
  let y = 55
  y += T(soon ? 'Point de départ. L’accompagnement commence le ' + fmt(x.start) + '.' : 'Accompagnement commencé le ' + fmt(x.start) + '. Avant : les 90 jours qui précèdent. Après : les ' + x.days + ' derniers jours.', M, y, { color: muted, w: IN }) + 3

  // quatre mesures
  const cw = (IN - 6) / 2, ch = 33
  list.forEach((m, i) => {
    const X = M + (i % 2) * (cw + 6), Y = y + Math.floor(i / 2) * (ch + 6)
    doc.setFillColor(244, 243, 246).roundedRect(X, Y, cw, ch, 3, 3, 'F')
    T(m.label, X + 5, Y + 7.5, { size: 10, bold: true })
    const a = m.was == null ? '–' : m.was + m.suffix, b = m.now == null ? '–' : m.now + m.suffix
    T(a, X + 5, Y + 20, { size: 15, color: muted })
    const aw = doc.getTextWidth(txt(a))
    doc.setDrawColor(...muted).setLineWidth(0.5).line(X + 8 + aw, Y + 18.2, X + 15 + aw, Y + 18.2).line(X + 13.4 + aw, Y + 16.8, X + 15 + aw, Y + 18.2).line(X + 13.4 + aw, Y + 19.6, X + 15 + aw, Y + 18.2)
    T(b, X + 19 + aw, Y + 20.5, { size: 23, bold: true, color: accent })
    if (m.was != null && m.now != null) {
      const d = m.now - m.was
      T(d === 0 ? 'stable' : (d > 0 ? '+' : '-') + Math.abs(d) + (m.unit ? ' ' + m.unit : ''), X + cw - 5, Y + 7.5, { size: 10, bold: true, align: 'right', color: d > 0 ? [31, 143, 95] : d < 0 ? [198, 60, 38] : muted })
    }
    T(m.note, X + 5, Y + 27, { size: 8, color: muted, w: cw - 10 })
  })
  y += 2 * (ch + 6) + 6

  const H = (s) => { T(s, M, y, { size: 13, bold: true }); y += 7 }
  const room = (h) => { if (y + h > 274) { doc.addPage(); y = 22 } }
  const facts = highlights(x)
  if (facts.length) {
    H('À retenir')
    facts.forEach((f) => { doc.setFillColor(...bar).circle(M + 1.2, y - 1.2, 0.9, 'F'); y += T(f, M + 5, y, { w: IN - 5 }) + 1.2 })
    y += 5
  }
  if (comment?.trim()) {
    const lines = doc.setFont('helvetica', 'normal').setFontSize(10).splitTextToSize(txt(comment.trim()), IN)
    room(14 + lines.length * 4.8)
    H('Commentaire'); y += T(comment.trim(), M, y, { w: IN }) + 6
  }
  const joined = (progress?.coaches || []).filter((c) => c.joined)
  if (joined.length) {
    const done = joined.reduce((a, c) => a + Number(c.done), 0), total = joined.reduce((a, c) => a + Number(c.total), 0), ok = joined.reduce((a, c) => a + Number(c.validated), 0)
    room(20); H('La formation des coachs')
    y += T(joined.length + ' coach' + (joined.length > 1 ? 's' : '') + ' en formation, ' + (total ? Math.round(done / total * 100) : 0) + ' % des étapes terminées, ' + ok + ' mise' + (ok > 1 ? 's' : '') + ' en pratique validée' + (ok > 1 ? 's' : '') + '.', M, y, { w: IN }) + 6
  }
  const known = trials.filter((e) => e.source && e.day >= x.start && e.day <= today())
  if (known.length >= 3) {
    const by = Object.entries(SOURCES).map(([k, l]) => [l, known.filter((e) => e.source === k).length]).filter((r) => r[1]).sort((a, b) => b[1] - a[1]).slice(0, 5)
    room(12 + by.length * 6.5); H('Comment les nouveaux ont connu la salle')
    by.forEach(([l, n]) => {
      T(l, M, y); doc.setFillColor(232, 230, 236).roundedRect(M + 48, y - 2.9, 90, 3.4, 1.7, 1.7, 'F')
      doc.setFillColor(...bar).roundedRect(M + 48, y - 2.9, Math.max(3.4, 90 * n / known.length), 3.4, 1.7, 1.7, 'F')
      T(Math.round(n / known.length * 100) + ' %  (' + n + ')', M + 143, y, { color: muted }); y += 6.5
    })
    y += 5
  }
  if (withCoaches && x.coaches.length) {
    room(20 + x.coaches.length * 8); H('Coach par coach')
    const cols = [M, M + 42, M + 80, M + 118, M + 146]
    ;['Coach', 'Transfo avant', 'Transfo après', 'Essais amenés', 'Cours évalué'].forEach((h, i) => T(h, cols[i], y, { size: 8.5, bold: true, color: muted }))
    const rate = (ok, n) => (n ? Math.round(ok / n * 100) + ' % (' + ok + '/' + n + ')' + (n < SOLID ? ' *' : '') : '–')
    y += 2.5
    x.coaches.forEach((c) => {
      room(8); doc.setDrawColor(228, 225, 230).setLineWidth(0.2).line(M, y, W - M, y); y += 5.2
      const f = ficheScore({ scores: c.first }), l = ficheScore({ scores: c.last })
      ;[c.name.slice(0, 20), rate(c.b_signed, c.b_done), soon ? '–' : rate(c.a_signed, c.a_done), String(c.brought), f ? (l ? f.txt + ' puis ' + l.txt : f.txt) : '–'].forEach((v, i) => T(v, cols[i], y, { size: 9.5, bold: i === 0 })); y += 2.6
    })
    y += 4; T('* Moins de ' + SOLID + ' essais terminés : une tendance, pas un verdict.', M, y, { size: 8, color: muted })
  }

  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    if (box.is_demo) { T('DONNÉES DE DÉMONSTRATION', W - M, p === 1 ? 36 : 12, { size: 9, bold: true, align: 'right', color: p === 1 ? on : [198, 60, 38] }) }
    doc.setDrawColor(228, 225, 230).setLineWidth(0.2).line(M, 281, W - M, 281)
    T('Ces chiffres montrent une évolution. Ils ne prouvent pas à eux seuls l’effet de la formation.', M, 286, { size: 7.5, color: muted })
    T("Drill's & Skills" + (pages > 1 ? ' · ' + p + '/' + pages : ''), W - M, 286, { size: 7.5, bold: true, align: 'right' })
  }
  const name = txt(box.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim()
  return { doc, file: 'Bilan ' + name + ' ' + today() + '.pdf' }
}
