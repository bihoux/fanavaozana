// GET /.netlify/functions/protected-details   (en-tête Authorization: Bearer <jeton Supabase>)
// Renvoie le statut d'accès de l'utilisateur connecté et, SI ET SEULEMENT SI il est autorisé,
// les missions confidentielles. Sans jeton valide : aucune donnée.
import { admin, authUser, isAdminEmail, json } from './_shared/common.mjs'

const notExpired = (r) => !r.expires_at || new Date(r.expires_at) > new Date()

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
  const vary = { Vary: 'Authorization' }

  try {
    const user = await authUser(req)
    if (!user) return json({ error: 'unauthenticated' }, 401, vary)

    const db = admin()
    let status = 'none'
    let role = null
    let expiresAt = null

    if (isAdminEmail(user.email)) {
      status = 'approved'; role = 'admin'
    } else {
      // Demandes liées à ce compte (user_id) ou à son e-mail vérifié
      const queries = [db.from('access_requests').select('status,role,expires_at,created_at').eq('user_id', user.id)]
      if (user.email) queries.push(db.from('access_requests').select('status,role,expires_at,created_at').eq('email', user.email))
      const rows = (await Promise.all(queries.map((q) => q.order('created_at', { ascending: false }).limit(10))))
        .flatMap((r) => r.data ?? [])

      const granted = rows
        .filter((r) => r.status === 'approved' && notExpired(r))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
      if (granted) {
        status = 'approved'; role = granted.role; expiresAt = granted.expires_at
      } else if (rows.length) {
        const latest = rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
        status = latest.status === 'approved' ? 'expired' : latest.status // pending | rejected | revoked | expired
      }
    }

    if (status !== 'approved') return json({ status, role: null, experiences: {} }, 200, vary)

    const { data, error } = await db.from('protected_experiences').select('id,allowed_roles,content')
    if (error) throw error
    const experiences = {}
    for (const e of data ?? []) {
      if (role === 'admin' || e.allowed_roles.includes(role)) experiences[e.id] = e.content
    }

    // Journal de consultation (n'empêche jamais la réponse)
    await db.from('access_log').insert({ user_id: user.id, email: user.email, role, experience_ids: Object.keys(experiences) }).then(() => {}, () => {})

    return json({ status, role, expiresAt, experiences }, 200, vary)
  } catch (e) {
    console.error('protected_details_failed', e?.message)
    return json({ error: 'server_error' }, 500, vary)
  }
}
