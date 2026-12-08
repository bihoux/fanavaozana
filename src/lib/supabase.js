// Client Supabase chargé À LA DEMANDE : un visiteur qui ne clique jamais sur
// « Voir les missions » ne télécharge pas une ligne de code Supabase.
let clientPromise = null

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = () => Boolean(URL_ && KEY_)

export function getSupabase() {
  if (!isConfigured()) return Promise.resolve(null)
  if (!clientPromise) {
    clientPromise = import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(URL_, KEY_, {
        auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    )
  }
  return clientPromise
}

// Une session est-elle déjà enregistrée dans ce navigateur ?
export function hasStoredSession() {
  try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)) } catch { return false }
}

// Retour d'une connexion Google / GitHub / LinkedIn (ou d'un lien e-mail) ?
export function isAuthCallback() {
  try {
    const q = new URLSearchParams(window.location.search)
    return q.has("code") || q.has("error_description")
  } catch { return false }
}
