// POST /.netlify/functions/request-access
// Enregistre une demande d'accès et prévient l'administrateur par e-mail (Resend).
import {
  admin, authUser, json, esc, signToken, hashIp, sendMail, validateRequest, GRANTABLE_ROLES,
} from './_shared/common.mjs'

const ROLE_LABEL = { prospect: 'Prospect', recruiter: 'Recruteur', partner: 'Partenaire' }
const LINK_TTL_DAYS = 14

export default async (req, context) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' })
  if (!(req.headers.get('content-type') || '').includes('application/json'))
    return json({ error: 'bad_content_type' }, 415)

  let body
  try { body = await req.json() } catch { return json({ error: 'bad_json' }, 400) }

  // Champ piège anti-robots : invisible pour un humain
  if (body?.website) return json({ ok: true, status: 'pending' })

  const check = validateRequest(body)
  if (!check.ok) return json({ error: 'validation', fields: check.fields }, 422)
  const v = check.value

  try {
    const db = admin()
    const user = await authUser(req) // optionnel : présent si connexion sociale
    const ipHash = hashIp(context?.ip || req.headers.get('x-nf-client-connection-ip'))
    const hourAgo = new Date(Date.now() - 3600e3).toISOString()
    const dayAgo = new Date(Date.now() - 86400e3).toISOString()

    // Limitation de fréquence (par IP et par e-mail)
    const [{ count: byIp }, { count: byMail }] = await Promise.all([
      db.from('access_requests').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', hourAgo),
      db.from('access_requests').select('id', { count: 'exact', head: true }).eq('email', v.email).gte('created_at', dayAgo),
    ])
    if ((byIp ?? 0) >= 5 || (byMail ?? 0) >= 3) return json({ error: 'rate_limited' }, 429)

    // Demande déjà en cours ou accès déjà accordé : pas de doublon
    const { data: open } = await db
      .from('access_requests')
      .select('id,status,expires_at')
      .eq('email', v.email)
      .in('status', ['pending', 'approved'])
      .order('created_at', { ascending: false })
      .limit(1)
    const cur = open?.[0]
    if (cur && (cur.status === 'pending' || !cur.expires_at || new Date(cur.expires_at) > new Date()))
      return json({ ok: true, status: cur.status, duplicate: true })

    const { data: row, error } = await db
      .from('access_requests')
      .insert({
        name: v.name, company: v.company, job_title: v.jobTitle, email: v.email,
        country: v.country, subject: v.subject, reason: v.reason,
        consent: true, lang: v.lang,
        user_id: user?.id ?? null,
        email_verified: Boolean(user?.email && user.email === v.email),
        ip_hash: ipHash,
      })
      .select('id')
      .single()
    if (error) throw error

    // Liens signés (valables 14 jours) : Approuver (3 rôles) / Refuser
    const base = (process.env.SITE_URL || '').replace(/\/$/, '')
    const exp = Math.floor(Date.now() / 1000) + LINK_TTL_DAYS * 86400
    const link = (a, r) => {
      const { t, s } = signToken({ id: row.id, a, ...(r ? { r } : {}), exp })
      return `${base}/.netlify/functions/access-decision?t=${t}&s=${s}`
    }
    const btn = (href, label, bg) =>
      `<a href="${esc(href)}" style="display:inline-block;margin:4px 6px 4px 0;padding:10px 16px;border-radius:8px;background:${bg};color:#fff;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`
    const rowHtml = ([k, val]) =>
      `<tr><td style="padding:6px 12px 6px 0;color:#666;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0">${esc(val)}</td></tr>`

    const htmlBody = `<div style="font-family:Arial,sans-serif;color:#111;max-width:640px">
      <h2 style="margin:0 0 12px">Nouvelle demande d'accès — portfolio</h2>
      <table style="border-collapse:collapse;font-size:14px">${[
        ['Nom', v.name], ['Entreprise', v.company], ['Fonction', v.jobTitle], ['E-mail', v.email],
        ['Pays', v.country], ['Objet', v.subject], ['Motif', v.reason],
        ['Connexion vérifiée', user?.email === v.email ? 'Oui (même e-mail)' : 'Non'],
      ].map(rowHtml).join('')}</table>
      <p style="margin:18px 0 6px;font-weight:600">Décision :</p>
      ${GRANTABLE_ROLES.map((r) => btn(link('approve', r), `Approuver — ${ROLE_LABEL[r]}`, '#0a7f5a')).join('')}
      ${btn(link('reject'), 'Refuser', '#b42318')}
      <p style="margin:18px 0 0;font-size:12px;color:#666">Chaque lien ouvre une page de confirmation (rien n'est validé tant que vous ne cliquez pas dessus). Valables ${LINK_TTL_DAYS} jours.
      Pour répondre au demandeur : <a href="mailto:${esc(v.email)}">${esc(v.email)}</a></p></div>`

    const mailed = await sendMail({
      to: process.env.ADMIN_EMAIL,
      replyTo: v.email,
      subject: `[Portfolio] Demande d'accès — ${v.name} (${v.company})`,
      html: htmlBody,
      text: `Nouvelle demande d'accès\n${v.name} — ${v.company} — ${v.jobTitle}\n${v.email} — ${v.country}\nObjet : ${v.subject}\n${v.reason}\n\nApprouver (prospect) : ${link('approve', 'prospect')}\nApprouver (recruteur) : ${link('approve', 'recruiter')}\nApprouver (partenaire) : ${link('approve', 'partner')}\nRefuser : ${link('reject')}`,
    })
    if (!mailed) console.error('admin_mail_not_sent', row.id)

    return json({ ok: true, status: 'pending' })
  } catch (e) {
    console.error('request_access_failed', e?.message)
    return json({ error: 'server_error' }, 500)
  }
}
