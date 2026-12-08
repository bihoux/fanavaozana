import { useState } from "react";
import { useAccess } from "../auth/AccessContext.jsx";
import { AT } from "../auth/accessText.js";

// Remplace la liste des missions d'une expérience `protected: true`.
//  • visiteur public / non autorisé → carte « informations protégées » + bouton
//  • utilisateur autorisé           → missions (récupérées côté serveur), avec animation

const IconLock = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export default function ProtectedNotice({ exp, lang }) {
  const { access, checking, session, openModal, signOut } = useAccess();
  const t = AT[lang] || AT.fr;
  const [h, setH] = useState(false);
  const color = exp.color;

  // 1) Accès accordé : on affiche les missions
  const content = access.experiences?.[exp.id];
  if (access.status === "approved" && content) {
    const items = content[lang] ?? content.fr ?? content.en ?? [];
    return (
      <div style={{ marginBottom: "1rem" }}>
        <div className="pa-fade" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.7rem" }}>
          <span style={{ color, fontSize: "0.7rem", fontFamily: "'JetBrains Mono',monospace" }}>🔓 {t.accessAs} · {t.roles[access.role] || access.role}</span>
          <button type="button" onClick={signOut} className="pa-focus" style={{ background: "none", border: "none", color: "var(--muted)", fontSize: "0.72rem", cursor: "pointer", textDecoration: "underline", padding: 2 }}>{t.signOut}</button>
        </div>
        <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          {items.map((item, i) => (
            <li key={i} className="pa-blur" style={{ animationDelay: `${i * 110}ms`, color: "var(--muted)", fontSize: "0.83rem", lineHeight: 1.65, paddingLeft: "0.75rem", borderLeft: `2px solid ${color}40` }}>{item}</li>
          ))}
        </ul>
      </div>
    );
  }

  // 2) Vérification en cours
  if (checking) {
    return (
      <div role="status" aria-live="polite" style={{ marginBottom: "1rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
        <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{t.checking}</span>
        {[92, 78, 60].map((w, i) => <div key={i} className="pa-shimmer" style={{ height: 12, width: `${w}%`, borderRadius: 6 }} />)}
      </div>
    );
  }

  // 3) Carte « informations protégées »
  const approvedButNoRole = access.status === "approved"; // connecté, mais ce rôle n'a pas accès à cette expérience
  const label = access.status === "pending" ? t.ctaPending : session ? t.ctaRequest : t.ctaView;

  return (
    <div className="pa-fade" style={{ position: "relative", overflow: "hidden", marginBottom: "1rem", borderRadius: 14, border: `1px solid ${color}30`, background: `linear-gradient(135deg, ${color}10, rgba(139,92,246,0.07))`, padding: "1.25rem" }}>
      {/* Lignes floutées décoratives (aucun contenu réel) : l'effet « flou → net » du déblocage */}
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.55rem", filter: "blur(5px)", opacity: 0.35, pointerEvents: "none" }}>
        {[96, 84, 90, 62].map((w, i) => <div key={i} style={{ height: 10, width: `${w}%`, borderRadius: 5, background: `${color}55` }} />)}
      </div>
      <div style={{ position: "relative", display: "flex", gap: "1rem", alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color, background: `${color}18`, border: `1px solid ${color}40`, boxShadow: `0 0 22px ${color}30` }}><IconLock /></div>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <h4 style={{ fontFamily: "'Syne',sans-serif", fontWeight: 700, fontSize: "0.92rem", color: "var(--txt)" }}>🔒 {t.lockTitle}</h4>
          <p style={{ color: "var(--muted)", fontSize: "0.8rem", lineHeight: 1.65, marginTop: "0.4rem" }}>{t.lockText}</p>
          <p style={{ color: "var(--txt)", opacity: 0.85, fontSize: "0.8rem", lineHeight: 1.65, marginTop: "0.35rem" }}>{approvedButNoRole ? t.noRole : t.lockSub}</p>
          {access.status === "error" && <p style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: "0.35rem" }}>{t.unavailable}</p>}
          {!approvedButNoRole && (
            <button type="button" onClick={openModal} aria-haspopup="dialog" className="pa-focus"
              onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
              style={{ marginTop: "0.9rem", display: "inline-flex", alignItems: "center", gap: "0.5rem", border: "none", cursor: "pointer", padding: "0.6rem 1.15rem", borderRadius: 10, fontSize: "0.8rem", fontWeight: 700, fontFamily: "'DM Sans',sans-serif", color: "#fff", background: "linear-gradient(135deg,#00C8FF,#8B5CF6)", boxShadow: h ? `0 8px 24px ${color}45` : `0 4px 14px ${color}25`, transform: h ? "translateY(-1px)" : "none", transition: "all 0.25s" }}>
              <IconLock size={15} /> {label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
