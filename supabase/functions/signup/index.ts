// Inscription par code, sans e-mail : code de la salle (adhérent), code owner / coach (le même que dans l'Academy) ou lien d'invitation.
// Accès public (contrôle JWT coupé) : chaque code raté est compté par connexion, voir signup_gate.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const ACADEMY = 'https://gxjczriuuqbfvawzbbsq.supabase.co/rest/v1/rpc/'
const ACADEMY_KEY = 'sb_publishable_2TYqLGXVZIQyh-nU-MMFFA__gU-M5av' // publique ; la vraie clé est dans le coffre
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
class Bad extends Error { constructor(m: string, public status = 400) { super(m) } }

async function academy(fn: string, args: Record<string, unknown>) {
  const { data: key } = await admin.rpc('platform_secret', { secret_name: 'academy_call_key' })
  const r = await fetch(ACADEMY + fn, { method: 'POST', headers: { apikey: ACADEMY_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, ...args }), signal: AbortSignal.timeout(6000) }).catch(() => null)
  if (!r?.ok) throw new Bad('Vérification impossible pour le moment. Réessaie dans un instant.', 502)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}
async function ipOf(req: Request) {
  const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '?').split(',')[0].trim()
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ds:' + ip))
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')
}
const caller = async (req: Request) => (await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''))).data?.user ?? null

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'method' })
  const b = await req.json().catch(() => ({}))
  const ip = await ipOf(req), code = str(b.code, 20).toUpperCase(), invite = str(b.invite, 40)
  const miss = () => admin.rpc('signup_log', { p_ip: ip })
  // code de salle (sans tiret) : inutile d'interroger l'Academy
  const lookup = async () => {
    const info = code.includes('-') ? await academy('link_check_code', { p_code: code }) : null
    const { data } = await admin.rpc('code_info', { p_code: code, p_academy: info })
    if (data?.unknown) await miss()
    return { info, what: data as { error?: string; box_name?: string; role?: string; used?: boolean } }
  }
  const claim = async (user: string, info: unknown) => {
    const { data, error } = await admin.rpc('claim_code', { p_user: user, p_code: code, p_academy: info })
    if (error) throw new Bad(error.message)
    // fiche créée ou retrouvée ici : on la relie au code dans l'Academy ; un raté ne bloque pas l'inscription
    if (data.coach_id && !(info as { coach_id?: string })?.coach_id) await academy('link_code_coach', { p_code: code, p_coach: data.coach_id, p_name: data.coach_name }).catch(() => null)
    return { box_id: data.box_id, box_name: data.box_name, role: data.role }
  }

  try {
    // admin : lien pour choisir un nouveau mot de passe, à envoyer soi-même
    if (b.action === 'reset') {
      const me = await caller(req)
      const isAdmin = async (id: string) => !!(await admin.from('platform_admins').select('user_id').eq('user_id', id).maybeSingle()).data
      if (!me || !(await isAdmin(me.id))) throw new Bad('Réservé à l’admin', 403)
      const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: str(b.email, 200).toLowerCase() })
      if (error || !data?.user) throw new Bad('Aucun compte avec cette adresse.')
      if (await isAdmin(data.user.id)) throw new Bad('Impossible pour un compte admin.', 403)
      return reply(200, { token: data.properties.hashed_token, name: data.user.user_metadata?.full_name ?? '' })
    }

    if (!(await admin.rpc('signup_gate', { p_ip: ip })).data) throw new Bad('Trop d’essais. Réessaie dans une heure.', 429)
    if (b.action === 'check') { const { what } = await lookup(); return reply(200, what) }
    if (b.action === 'redeem') {
      const me = await caller(req)
      if (!me) throw new Bad('Connecte-toi d’abord.', 401)
      const { info, what } = await lookup()
      if (what.error) throw new Bad(what.error)
      return reply(200, await claim(me.id, info))
    }
    if (b.action !== 'create') throw new Bad('action')

    const first = str(b.first, 30), last = str(b.last, 30), email = str(b.email, 200).toLowerCase(), password = typeof b.password === 'string' ? b.password : ''
    if (!first || !last) throw new Bad('Indique ton prénom et ton nom.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Bad('Adresse e-mail incomplète.')
    if (password.length < 8 || password.length > 72) throw new Bad('Le mot de passe doit faire entre 8 et 72 caractères.')
    let info: unknown = null
    if (code) {
      const x = await lookup()
      if (x.what.error) throw new Bad(x.what.error)
      if (x.what.used) throw new Bad('Ce code a déjà été utilisé. Demande un nouveau code.')
      info = x.info
    } else {
      if (!/^[0-9a-f-]{36}$/i.test(invite)) throw new Bad('Entre le code donné par ta salle.')
      const { data: v } = await admin.from('invitations').select('email').eq('token', invite).is('accepted_at', null).maybeSingle()
      if (!v) { await miss(); throw new Bad('Invitation introuvable ou déjà utilisée.') }
      if (v.email.toLowerCase() !== email) { await miss(); throw new Bad('Utilise l’adresse e-mail qui a reçu l’invitation.') }
    }
    const { data: made, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `${first} ${last}` }, app_metadata: { signup: code ? 'code' : 'invite' } })
    if (error || !made?.user) {
      const c = (error as { code?: string } | null)?.code
      if (c === 'email_exists') { await miss(); throw new Bad('Un compte existe déjà avec cette adresse. Connecte-toi, puis entre ton code.') }
      throw new Bad(c === 'weak_password' ? 'Mot de passe trop simple ou déjà piraté ailleurs : choisis-en un autre.' : 'Le compte n’a pas pu être créé. Réessaie.')
    }
    try {
      if (code) return reply(200, await claim(made.user.id, info))
      const { data, error: e2 } = await admin.rpc('claim_invitation', { p_user: made.user.id, p_token: invite })
      if (e2) throw new Bad(e2.message)
      return reply(200, data)
    } catch (e) {
      await admin.auth.admin.deleteUser(made.user.id) // jamais de compte à moitié créé
      throw e
    }
  } catch (e) {
    if (e instanceof Bad) return reply(e.status, { error: e.message })
    console.error(e)
    return reply(500, { error: 'Une erreur est survenue. Réessaie.' })
  }
})
