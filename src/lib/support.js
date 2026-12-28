import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/** « 06 12 34 56 78 », « +33 6… » ou « 0033 6… » → chiffres attendus par wa.me (France par défaut). null si inutilisable. */
export function waNumber(raw) {
  let n = (raw || '').replace(/\(0\)/g, '').replace(/[^\d+]/g, '')
  if (n.startsWith('+')) n = n.slice(1)
  else if (n.startsWith('00')) n = n.slice(2)
  else if (n.startsWith('0')) n = '33' + n.slice(1)
  return /^[1-9]\d{7,14}$/.test(n) ? n : null
}

/** Numéro du support (null tant qu'il n'est pas saisi). `enabled` : espace salle uniquement. */
export function useSupport(enabled) {
  const [number, setNumber] = useState(null)
  const load = useCallback(async () => {
    if (!enabled) return setNumber(null)
    const { data } = await supabase.from('support_contact').select('whatsapp').maybeSingle()
    setNumber(data?.whatsapp || null)
  }, [enabled])
  useEffect(() => { load() }, [load])
  return [number, load]
}

export function supportLink(raw, { name, box }) {
  const n = waNumber(raw)
  if (!n) return null
  const text = `Bonjour, j'ai besoin d'aide sur Drill's & Skills Box.\n${name ? name + ' · ' : ''}${box}\n\nMa question : `
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`
}
