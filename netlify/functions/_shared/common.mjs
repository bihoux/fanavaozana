// Utilitaires partagés par les fonctions Netlify (accès aux expériences protégées).
// Le dossier _shared n'est pas déployé comme fonction : il est seulement importé.
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = (k, d = '') => process.env[k] ?? d

export const GRANTABLE_ROLES = ['prospect', 'recruiter', 'partner']

// ── Supabase (clé service_role : serveur uniquement) ─────────
let _admin
export function admin() {
  if (_admin) return _admin
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('supabase_not_configured')
  _admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return _admin
}

// ── Réponses ─────────────────────────────────────────────────
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  })
}

export function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  })
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// ── Authentification (jeton Supabase envoyé par le navigateur) ──
export async function authUser(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') || '')
  if (!m) return null
  const { data, error } = await admin().auth.getUser(m[1])
  if (error || !data?.user) return null
  const u = data.user
  const verified = Boolean(u.email && (u.email_confirmed_at || u.confirmed_at))
  return { id: u.id, email: verified ? u.email.toLowerCase() : null }
}

export const isAdminEmail = (email) =>
  Boolean(email) && email === env('ADMIN_EMAIL').trim().toLowerCase()

// ── Jetons signés (liens Approuver / Refuser dans l'e-mail) ──
function secret() {
  const s = env('ACCESS_SIGNING_SECRET')
  if (s.length < 32) throw new Error('signing_secret_missing')
  return s
}
const hmac = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url')

export function signToken(payload) {
  const t = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return { t, s: hmac(t) }
}

export function verifyToken(t, s) {
  try {
    if (typeof t !== 'string' || typeof s !== 'string') return null
    const a = Buffer.from(hmac(t))
    const b = Buffer.from(s)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
    const payload = JSON.parse(Buffer.from(t, 'base64url').toString('utf8'))
    if (!payload?.exp || payload.exp < Date.now() / 1000) return null
    return payload
  } catch {
    return null
  }
}

export const hashIp = (ip) =>
  crypto.createHash('sha256').update(`${ip || 'unknown'}|${env('ACCESS_SIGNING_SECRET')}`).digest('hex')

// ── E-mail via Resend (REST, sans dépendance) ────────────────
export async function sendMail({ to, subject, html: body, text, replyTo }) {
  const key = env('RESEND_API_KEY')
  if (!key) return false
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env('MAIL_FROM', 'Portfolio <onboarding@resend.dev>'),
        to: [to],
        subject,
        html: body,
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    })
    if (!res.ok) console.error('resend_error', res.status)
    return res.ok
  } catch {
    console.error('resend_unreachable')
    return false
  }
}

// ── Validation du formulaire de demande ──────────────────────
const oneLine = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
const EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]{2,}$/

export function validateRequest(b) {
  const v = {
    name: oneLine(b?.name),
    company: oneLine(b?.company),
    jobTitle: oneLine(b?.jobTitle),
    email: oneLine(b?.email).toLowerCase(),
    country: oneLine(b?.country),
    subject: oneLine(b?.subject),
    reason: String(b?.reason ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim(),
    consent: b?.consent === true,
    lang: b?.lang === 'en' ? 'en' : 'fr',
  }
  const bad = []
  const len = (k, min, max) => { if (v[k].length < min || v[k].length > max) bad.push(k) }
  len('name', 2, 100); len('company', 2, 120); len('jobTitle', 2, 100)
  len('country', 2, 80); len('subject', 2, 120); len('reason', 20, 1500)
  if (v.email.length > 254 || !EMAIL_RE.test(v.email)) bad.push('email')
  if (!v.consent) bad.push('consent')
  return bad.length ? { ok: false, fields: bad } : { ok: true, value: v }
}
