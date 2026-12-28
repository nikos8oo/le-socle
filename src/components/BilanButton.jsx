import { useState } from 'react'
import { Modal } from './ui'

/** « Télécharger le bilan » : un mot facultatif, les coachs en option, puis le PDF. */
export default function BilanButton({ box, x, trials, progress, toast }) {
  const [open, setOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [withCoaches, setWith] = useState(false)
  const [busy, setBusy] = useState(false)
  async function make(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const { makeBilan } = await import('../lib/bilan')
      const { doc, file } = await makeBilan({ box, x, trials, progress, comment, withCoaches })
      doc.save(file)
      setOpen(false)
    } catch { toast('Le bilan n’a pas pu être créé. Vérifie ta connexion et réessaie.') }
    setBusy(false)
  }
  return (
    <>
      <button type="button" className="btn small" onClick={() => setOpen(true)}>Bilan en PDF</button>
      {open && (
        <Modal title="Bilan à envoyer" onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={make}>
            <p className="sub">Une page aux couleurs de la salle : l’avant / après, ce qu’il faut retenir, la formation et l’origine des essais.</p>
            <label>Ton mot (facultatif)<textarea value={comment} maxLength={600} rows={4} onChange={(e) => setComment(e.target.value)} placeholder="Ex. : les accueils sont plus carrés, prochaine étape : la gestion du groupe." /></label>
            <label className="inline"><input type="checkbox" checked={withCoaches} onChange={(e) => setWith(e.target.checked)} /> Ajouter le détail de chaque coach</label>
            {withCoaches && <p className="notice">Les prénoms et les chiffres de chacun seront dans le fichier : garde cette version pour l’owner.</p>}
            <div className="row end"><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Annuler</button><button className="btn" disabled={busy}>{busy ? 'Création…' : 'Télécharger le PDF'}</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
