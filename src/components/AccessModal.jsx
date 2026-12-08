import { useEffect, useRef, useState } from "react";
import { useAccess } from "../auth/AccessContext.jsx";
import { AT } from "../auth/accessText.js";

// Fenêtre d'accès : connexion sociale OU formulaire professionnel (chargée à la demande).

const Svg = ({ children, size = 18, fill = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} aria-hidden="true">{children}</svg>
);
const ICONS = {
  google: <Svg><path d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.74-6-6.1s2.7-6.1 6-6.1c1.88 0 3.14.8 3.86 1.49l2.63-2.54C16.8 3.9 14.6 3 12 3 6.98 3 3 7.03 3 12s3.98 9 9 9c5.2 0 8.64-3.65 8.64-8.8 0-.6-.07-1.04-.15-1.5H12z" /></Svg>,
  github: <Svg><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" /></Svg>,
  linkedin_oidc: <Svg><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45z" /></Svg>,
};
const PROVIDERS = [["google", "Google"], ["github", "GitHub"], ["linkedin_oidc", "LinkedIn"]];

const inputStyle = { width: "100%", background: "var(--surface2)", border: "1px solid var(--brd)", borderRadius: 10, padding: "0.62rem 0.9rem", color: "var(--txt)", fontSize: "0.85rem", fontFamily: "'DM Sans',sans-serif" };
const labelStyle = { display: "block", fontSize: "0.72rem", color: "var(--muted)", marginBottom: "0.3rem", fontWeight: 600 };
const EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]{2,}$/;
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

export default function AccessModal() {
  const { lang, session, access, closeModal, signInWithProvider, requestEmailCode, verifyEmailCode, signOut, submitRequest, configured } = useAccess();
  const t = (AT[lang] || AT.fr).m;
  const meta = session?.user?.user_metadata || {};
  const [form, setForm] = useState({ name: meta.full_name || meta.name || "", company: "", jobTitle: "", email: session?.user?.email || "", country: "", subject: t.subjects[0], reason: "", consent: false, website: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);
  const [emailMode, setEmailMode] = useState(false);
  const [mail, setMail] = useState({ addr: "", codeSent: false, code: "" });
  const dialogRef = useRef(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  // Focus, Échap, piège à focus, blocage du défilement, restitution du focus
  useEffect(() => {
    const previous = document.activeElement;
    dialogRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") { closeModal(); return; }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const els = [...dialogRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; previous?.focus?.(); };
  }, [closeModal]);

  const errText = (code) => ({ config: t.errConfig, auth: t.errAuth, rate: t.errRate, rate_limited: t.errRate }[code] || t.errServer);

  const social = async (p) => { setNotice(""); const r = await signInWithProvider(p); if (r.error) setNotice(errText(r.error)); };
  const sendCode = async (e) => {
    e.preventDefault(); setNotice("");
    if (!EMAIL_RE.test(mail.addr.trim())) { setNotice(t.errRequired); return; }
    setBusy(true); const r = await requestEmailCode(mail.addr.trim().toLowerCase()); setBusy(false);
    if (r.error) setNotice(errText(r.error)); else { setMail((m) => ({ ...m, codeSent: true })); setNotice(t.codeSent); }
  };
  const checkCode = async (e) => {
    e.preventDefault(); setNotice("");
    setBusy(true); const r = await verifyEmailCode(mail.addr.trim().toLowerCase(), mail.code.trim()); setBusy(false);
    if (r.error) setNotice(errText(r.error));
  };

  const validate = () => {
    const er = {};
    for (const k of ["name", "company", "jobTitle", "country", "subject"]) if (form[k].trim().length < 2) er[k] = t.errRequired;
    if (!EMAIL_RE.test(form.email.trim())) er.email = t.errRequired;
    if (form.reason.trim().length < 20) er.reason = t.errReason;
    if (!form.consent) er.consent = t.errConsent;
    return er;
  };
  const submit = async (e) => {
    e.preventDefault(); setNotice("");
    const er = validate(); setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const r = await submitRequest({ ...form, lang });
    setBusy(false);
    if (r.ok) { setSent(true); return; }
    if (r.error === "validation") { setErrors(Object.fromEntries(r.fields.map((f) => [f, t.errRequired]))); return; }
    setNotice(errText(r.error));
  };

  const st = access.status;
  const showForm = !sent && (st === "public" || st === "none" || st === "expired" || st === "error");
  const banner = sent ? ["sent", t.sentTitle, t.sentText]
    : st === "approved" ? ["ok", t.okTitle, t.okText]
    : st === "pending" ? ["pending", t.pendingTitle, t.pendingText]
    : (st === "rejected" || st === "revoked") ? ["no", t.noTitle, t.noText] : null;

  const Field = ({ id, k, type = "text", autoComplete }) => (
    <div>
      <label htmlFor={`pa-${id}`} style={labelStyle}>{t.f[k]}</label>
      <input id={`pa-${id}`} className="pa-input" type={type} value={form[id]} onChange={set(id)} autoComplete={autoComplete} required aria-invalid={Boolean(errors[id])} aria-describedby={errors[id] ? `pa-${id}-e` : undefined} style={{ ...inputStyle, ...(errors[id] ? { borderColor: "#EF4444" } : {}) }} />
      {errors[id] && <div id={`pa-${id}-e`} role="alert" style={{ color: "#EF4444", fontSize: "0.7rem", marginTop: "0.25rem" }}>{errors[id]}</div>}
    </div>
  );

  return (
    <div className="pa-fade" onClick={closeModal} style={{ position: "fixed", inset: 0, zIndex: 1100, background: "rgba(2,6,16,0.72)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="pa-title" tabIndex={-1} onClick={(e) => e.stopPropagation()} className="pa-pop"
        style={{ position: "relative", width: "100%", maxWidth: 560, maxHeight: "92vh", overflowY: "auto", background: "var(--surface)", border: "1px solid var(--brd)", borderRadius: 20, padding: "1.6rem", boxShadow: "0 30px 90px rgba(0,0,0,0.55)", outline: "none", color: "var(--txt)" }}>
        <div style={{ height: 3, margin: "-1.6rem -1.6rem 1.3rem", borderRadius: "20px 20px 0 0", background: "linear-gradient(90deg,#00C8FF,#8B5CF6)" }} />
        <button type="button" onClick={closeModal} aria-label={t.close} className="pa-focus" style={{ position: "absolute", top: 16, right: 14, background: "var(--surface2)", border: "1px solid var(--brd)", borderRadius: 10, padding: 7, cursor: "pointer", color: "var(--txt)", display: "flex" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>

        <h2 id="pa-title" style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: "1.2rem", paddingRight: "2.5rem" }}>🔒 {t.title}</h2>
        <p style={{ color: "var(--muted)", fontSize: "0.82rem", marginTop: "0.35rem" }}>{t.intro}</p>

        {session && (
          <div className="pa-slide" style={{ marginTop: "1rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", fontSize: "0.76rem", color: "var(--muted)" }}>
            <span>{t.signedAs} <b style={{ color: "var(--txt)" }}>{session.user?.email}</b></span>
            <button type="button" onClick={signOut} className="pa-focus" style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", textDecoration: "underline", fontSize: "0.76rem" }}>{(AT[lang] || AT.fr).signOut}</button>
          </div>
        )}

        {banner && (
          <div className="pa-blur" role="status" style={{ marginTop: "1.2rem", padding: "1rem 1.1rem", borderRadius: 14, border: `1px solid ${banner[0] === "no" ? "#EF444450" : "#10B98150"}`, background: banner[0] === "no" ? "rgba(239,68,68,0.08)" : "rgba(16,185,129,0.08)" }}>
            <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 700, fontSize: "0.92rem" }}>{banner[0] === "no" ? "⛔" : banner[0] === "pending" ? "⏳" : "✅"} {banner[1]}</div>
            <p style={{ color: "var(--muted)", fontSize: "0.8rem", marginTop: "0.35rem", lineHeight: 1.6 }}>{banner[2]}</p>
          </div>
        )}
        {st === "expired" && !sent && <p style={{ marginTop: "1rem", color: "var(--muted)", fontSize: "0.8rem" }}>{t.expiredText}</p>}

        {showForm && !session && (
          <div className="pa-slide" style={{ marginTop: "1.2rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: "0.6rem" }}>
              {PROVIDERS.map(([id, name]) => (
                <button key={id} type="button" onClick={() => social(id)} className="pa-focus" disabled={!configured}
                  style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.55rem", padding: "0.65rem 0.8rem", borderRadius: 10, border: "1px solid var(--brd)", background: "var(--surface2)", color: "var(--txt)", fontSize: "0.8rem", fontWeight: 600, fontFamily: "'DM Sans',sans-serif", cursor: configured ? "pointer" : "not-allowed", opacity: configured ? 1 : 0.55 }}>
                  {ICONS[id]} {t.continueWith} {name}
                </button>
              ))}
            </div>
            {!configured && <p style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: "0.5rem" }}>{t.errConfig}</p>}

            <button type="button" onClick={() => setEmailMode((v) => !v)} aria-expanded={emailMode} className="pa-focus" style={{ marginTop: "0.8rem", background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: "0.76rem", textDecoration: "underline", padding: 2 }}>{t.emailLink}</button>
            {emailMode && (
              <form onSubmit={mail.codeSent ? checkCode : sendCode} className="pa-slide" style={{ marginTop: "0.7rem", display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                <div>
                  <label htmlFor="pa-mail" style={labelStyle}>{t.emailLabel}</label>
                  <input id="pa-mail" className="pa-input" type="email" autoComplete="email" value={mail.addr} onChange={(e) => setMail((m) => ({ ...m, addr: e.target.value }))} required style={inputStyle} />
                </div>
                {mail.codeSent && (
                  <div>
                    <label htmlFor="pa-code" style={labelStyle}>{t.codeLabel}</label>
                    <input id="pa-code" className="pa-input" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6,10}" value={mail.code} onChange={(e) => setMail((m) => ({ ...m, code: e.target.value }))} required style={{ ...inputStyle, letterSpacing: "0.25em", fontFamily: "'JetBrains Mono',monospace" }} />
                  </div>
                )}
                <button type="submit" disabled={busy} className="pa-focus" style={{ alignSelf: "flex-start", padding: "0.55rem 1rem", borderRadius: 10, border: "1px solid var(--accent)", background: "transparent", color: "var(--accent)", fontWeight: 700, fontSize: "0.78rem", cursor: busy ? "wait" : "pointer" }}>{mail.codeSent ? t.verify : t.sendCode}</button>
              </form>
            )}

            <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "0.8rem", margin: "1.3rem 0 0.2rem", color: "var(--muted)", fontSize: "0.72rem" }}>
              <div style={{ flex: 1, height: 1, background: "var(--brd)" }} />{t.or}<div style={{ flex: 1, height: 1, background: "var(--brd)" }} />
            </div>
          </div>
        )}

        {showForm && (
          <form onSubmit={submit} noValidate className="pa-slide" style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.8rem" }}>
            <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.8rem" }}>
              <Field id="name" k="name" autoComplete="name" />
              <Field id="company" k="company" autoComplete="organization" />
              <Field id="jobTitle" k="jobTitle" autoComplete="organization-title" />
              <Field id="email" k="email" type="email" autoComplete="email" />
              <Field id="country" k="country" autoComplete="country-name" />
              <div>
                <label htmlFor="pa-subject" style={labelStyle}>{t.f.subject}</label>
                <select id="pa-subject" className="pa-input" value={form.subject} onChange={set("subject")} style={inputStyle}>
                  {t.subjects.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="pa-reason" style={labelStyle}>{t.f.reason}</label>
              <textarea id="pa-reason" className="pa-input" rows={4} maxLength={1500} value={form.reason} onChange={set("reason")} aria-invalid={Boolean(errors.reason)} aria-describedby={errors.reason ? "pa-reason-e" : undefined} style={{ ...inputStyle, resize: "vertical", ...(errors.reason ? { borderColor: "#EF4444" } : {}) }} />
              {errors.reason && <div id="pa-reason-e" role="alert" style={{ color: "#EF4444", fontSize: "0.7rem", marginTop: "0.25rem" }}>{errors.reason}</div>}
            </div>
            {/* Champ piège anti-robots (invisible, hors tabulation) */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} />
            <label style={{ display: "flex", gap: "0.6rem", alignItems: "flex-start", fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.55, cursor: "pointer" }}>
              <input type="checkbox" checked={form.consent} onChange={set("consent")} aria-invalid={Boolean(errors.consent)} style={{ marginTop: 3, accentColor: "#00C8FF" }} />
              <span>{t.consent}</span>
            </label>
            {errors.consent && <div role="alert" style={{ color: "#EF4444", fontSize: "0.7rem", marginTop: "-0.4rem" }}>{errors.consent}</div>}
            <button type="submit" disabled={busy} className="pa-focus" style={{ marginTop: "0.2rem", padding: "0.75rem 1.2rem", borderRadius: 12, border: "none", color: "#fff", fontWeight: 700, fontSize: "0.88rem", fontFamily: "'DM Sans',sans-serif", cursor: busy ? "wait" : "pointer", opacity: busy ? 0.75 : 1, background: "linear-gradient(135deg,#00C8FF,#8B5CF6)", boxShadow: "0 6px 20px rgba(0,200,255,0.22)" }}>
              {busy ? t.sending : t.submit}
            </button>
          </form>
        )}

        <div aria-live="polite" style={{ minHeight: notice ? "auto" : 0, marginTop: notice ? "0.9rem" : 0, color: "#F59E0B", fontSize: "0.78rem" }}>{notice}</div>
      </div>
    </div>
  );
}
