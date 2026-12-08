import { createContext, useContext, useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { getSupabase, hasStoredSession, isAuthCallback, isConfigured } from "../lib/supabase.js";

// Le modal n'est téléchargé qu'au premier clic.
const AccessModal = lazy(() => import("../components/AccessModal.jsx"));

const FN = "/.netlify/functions";
const PUBLIC = { status: "public", role: null, experiences: {} };
const AccessCtx = createContext(null);
export const useAccess = () => useContext(AccessCtx);

export function AccessProvider({ children, lang }) {
  const [session, setSession] = useState(null);
  const [access, setAccess] = useState(PUBLIC);
  const [checking, setChecking] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const initRef = useRef(null);
  const lastToken = useRef(null);

  // Demande au serveur le statut de l'utilisateur et, s'il est autorisé, les missions.
  const loadAccess = useCallback(async (sess) => {
    setChecking(true);
    try {
      const res = await fetch(`${FN}/protected-details`, { headers: { Authorization: `Bearer ${sess.access_token}` } });
      if (res.status === 401) { setAccess(PUBLIC); return; }
      const data = await res.json();
      setAccess({ status: data.status ?? "none", role: data.role ?? null, experiences: data.experiences ?? {} });
    } catch {
      setAccess({ status: "error", role: null, experiences: {} });
    } finally {
      setChecking(false);
    }
  }, []);

  const init = useCallback(() => {
    if (!initRef.current) {
      initRef.current = getSupabase().then((sb) => {
        if (!sb) return null;
        sb.auth.onAuthStateChange((_evt, sess) => {
          setSession(sess);
          if (!sess) { lastToken.current = null; setAccess(PUBLIC); return; }
          if (sess.access_token === lastToken.current) return;
          lastToken.current = sess.access_token;
          setTimeout(() => loadAccess(sess), 0); // jamais d'appel Supabase dans ce callback
        });
        return sb;
      });
    }
    return initRef.current;
  }, [loadAccess]);

  // Charge Supabase seulement si une session existe déjà ou au retour d'une connexion.
  useEffect(() => { if (hasStoredSession() || isAuthCallback()) init(); }, [init]);

  // Retour de connexion : on revient sur la section Expérience (et on propose la demande si besoin).
  useEffect(() => {
    if (!session || checking || access.status === "public") return;
    let intent = null;
    try { intent = sessionStorage.getItem("pa_intent"); sessionStorage.removeItem("pa_intent"); } catch { /* ignore */ }
    if (!intent) return;
    setTimeout(() => document.getElementById("experience")?.scrollIntoView(), 50);
    if (access.status === "none" || access.status === "expired") setModalOpen(true);
  }, [session, checking, access.status]);

  const openModal = useCallback(() => { init(); setModalOpen(true); }, [init]);
  const closeModal = useCallback(() => setModalOpen(false), []);

  const signInWithProvider = useCallback(async (provider) => {
    const sb = await init();
    if (!sb) return { error: "config" };
    try { sessionStorage.setItem("pa_intent", "1"); } catch { /* ignore */ }
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/` } });
    return error ? { error: "auth" } : {};
  }, [init]);

  const requestEmailCode = useCallback(async (email) => {
    const sb = await init();
    if (!sb) return { error: "config" };
    try { sessionStorage.setItem("pa_intent", "1"); } catch { /* ignore */ }
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/`, shouldCreateUser: true } });
    return error ? { error: error.status === 429 ? "rate" : "auth" } : {};
  }, [init]);

  const verifyEmailCode = useCallback(async (email, token) => {
    const sb = await init();
    if (!sb) return { error: "config" };
    const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
    return error ? { error: "auth" } : {};
  }, [init]);

  const signOut = useCallback(async () => {
    const sb = await init();
    await sb?.auth.signOut();
    setSession(null); setAccess(PUBLIC);
  }, [init]);

  // Envoi du formulaire (la connexion est facultative : si elle existe, la demande y est rattachée).
  const submitRequest = useCallback(async (payload) => {
    try {
      const res = await fetch(`${FN}/request-access`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        if (session) { lastToken.current = null; loadAccess(session); }
        return { ok: true, status: data.status };
      }
      return { ok: false, error: data.error || "server", fields: data.fields || [] };
    } catch {
      return { ok: false, error: "server", fields: [] };
    }
  }, [session, loadAccess]);

  const value = {
    lang, session, access, checking, modalOpen, configured: isConfigured(),
    openModal, closeModal, signInWithProvider, requestEmailCode, verifyEmailCode, signOut, submitRequest,
  };

  return (
    <AccessCtx.Provider value={value}>
      {children}
      {modalOpen && (<Suspense fallback={null}><AccessModal /></Suspense>)}
    </AccessCtx.Provider>
  );
}
