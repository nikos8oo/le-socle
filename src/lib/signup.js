import { supabase } from './supabase'

/** Inscription et codes : tout passe par la fonction serveur `signup`, qui compte les essais ratés. */
export async function signupFn(body) {
  const { data, error } = await supabase.functions.invoke('signup', { body })
  if (error) {
    const b = await error.context?.json?.().catch(() => null)
    throw new Error(b?.error || 'Connexion impossible. Réessaie dans un instant.')
  }
  return data
}
export const cleanCode = (v) => v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
/** Un code owner / coach (ONE-7K3PQ) est complet à coup sûr ; un code de salle se vérifie en quittant le champ. */
export const fullCode = (c) => /^[A-Z]{2,3}-[A-Z0-9]{5}$/.test(c)
export const ROLE_LBL = { adherent: 'espace adhérent', coach: 'espace coach', owner: 'espace owner' }
export const spaceOf = (role) => (role === 'adherent' ? 'athlete' : 'salle')
