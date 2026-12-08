// GET  /.netlify/functions/access-decision?t=…&s=…  → page de confirmation
// POST (formulaire de cette page)                    → applique la décision
// Le GET ne modifie rien : les scanners de liens des messageries ne peuvent donc rien valider.
import { admin, html, esc, verifyToken, sendMail, GRANTABLE_ROLES } from './_shared/common.mjs'

const ROLE_LABEL = { prospect: 'Prospect', recruiter: 'Recruteur', partner: 'Partenaire' }

const page = (title, inner, status = 200) =>
  html(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font-family:system-ui,Arial,sans-serif;background:#0b1020;color:#e8ecf6;margin:0;display:grid;place-items:center;min-height:100vh;padding:16px}
.c{background:#131a30;border:1px solid #26304f;border-radius:16px;padding:28px;max-width:520px;width:100%}
h1{font-size:1.2rem;margin:0 0 14px}dl{margin:0 0 20px;font-size:.92rem}dt{color:#8e9ac0;margin-top:8px}dd{margin:2px 0 0}
button{border:0;border-radius:10px;padding:12px 20px;font-weight:700;font-size:.95rem;cursor:pointer;color:#fff}
.ok{background:#0a7f5a}.ko{background:#b42318}</style></head><body><div class="c">${inner}</div></body></html>`, status)

export default async (req) => {
  const url = new URL(req.url)
  let t, s
  if (req.method === 'GET') { t = url.searchParams.get('t'); s = url.searchParams.get('s') }
  else if (req.method === 'POST') {
    const f = await req.formData().catch(() => null)
    t = f?.get('t'); s = f?.get('s')
  } else return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, POST' } })

  const p = verifyToken(t, s)
  if (!p || !['approve', 'reject'].includes(p.a) || (p.a === 'approve' && !GRANTABLE_ROLES.includes(p.r)))
    return page('Lien invalide', '<h1>Lien invalide ou expiré</h1><p>Utilisez les boutons du dernier e-mail reçu, ou décidez depuis la table access_requests dans Supabase.</p>', 400)

  try {
    const db = admin()
    const { data: r } = await db.from('access_requests').select('*').eq('id', p.id).maybeSingle()
    if (!r) return page('Introuvable', '<h1>Demande introuvable</h1>', 404)
    if (r.status !== 'pending')
      return page('Déjà traitée', `<h1>Demande déjà traitée</h1><p>Statut actuel : <b>${esc(r.status)}</b>${r.role ? ` (${esc(ROLE_LABEL[r.role] || r.role)})` : ''}.</p>`)

    const approve = p.a === 'approve'
    const verb = approve ? `Approuver comme ${ROLE_LABEL[p.r]}` : 'Refuser'

    if (req.method === 'GET') {
      return page('Confirmer la décision', `<h1>${esc(verb)} cette demande ?</h1>
<dl><dt>Nom</dt><dd>${esc(r.name)}</dd><dt>Entreprise / fonction</dt><dd>${esc(r.company)} — ${esc(r.job_title)}</dd>
<dt>E-mail</dt><dd>${esc(r.email)}</dd><dt>Pays</dt><dd>${esc(r.country)}</dd><dt>Objet</dt><dd>${esc(r.subject)}</dd><dt>Motif</dt><dd>${esc(r.reason)}</dd></dl>
<form method="post"><input type="hidden" name="t" value="${esc(t)}"><input type="hidden" name="s" value="${esc(s)}">
<button class="${approve ? 'ok' : 'ko'}" type="submit">${esc(verb)}</button></form>`)
    }

    // POST : décision (le filtre status=pending rend l'opération atomique)
    const days = Number(process.env.ACCESS_DURATION_DAYS ?? 180)
    const patch = approve
      ? { status: 'approved', role: p.r, decided_at: new Date().toISOString(),
          expires_at: days > 0 ? new Date(Date.now() + days * 86400e3).toISOString() : null }
      : { status: 'rejected', decided_at: new Date().toISOString() }
    const { data: done, error } = await db.from('access_requests').update(patch).eq('id', r.id).eq('status', 'pending').select('id')
    if (error) throw error
    if (!done?.length) return page('Déjà traitée', '<h1>Demande déjà traitée</h1>')

    // Notification du demandeur : uniquement si un domaine d'expédition est vérifié chez Resend
    if (process.env.NOTIFY_REQUESTER === 'true') {
      const fr = r.lang !== 'en'
      await sendMail({
        to: r.email,
        subject: fr ? 'Votre demande d’accès au portfolio' : 'Your portfolio access request',
        html: `<p>${esc(fr
          ? (approve ? `Bonjour ${r.name}, votre accès aux informations protégées est accordé. Connectez-vous sur le portfolio avec ce même e-mail.` : `Bonjour ${r.name}, votre demande d’accès n’a pas pu être acceptée pour le moment.`)
          : (approve ? `Hello ${r.name}, your access to the protected information is granted. Please sign in on the portfolio with this same email.` : `Hello ${r.name}, your access request could not be accepted at this time.`))}</p>`,
      })
    }

    return page('Décision enregistrée', `<h1>${approve ? '✅ Accès accordé' : '⛔ Demande refusée'}</h1>
<p>${esc(r.name)} (${esc(r.email)})${approve ? ` — rôle <b>${esc(ROLE_LABEL[p.r])}</b>, ${days > 0 ? `valable ${days} jours` : 'sans expiration'}.` : '.'}</p>
<p style="color:#8e9ac0;font-size:.85rem">Pensez à répondre au demandeur par e-mail si la notification automatique est désactivée.</p>`)
  } catch (e) {
    console.error('access_decision_failed', e?.message)
    return page('Erreur', '<h1>Erreur serveur</h1><p>Réessayez dans un instant.</p>', 500)
  }
}
