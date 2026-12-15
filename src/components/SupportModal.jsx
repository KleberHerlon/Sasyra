import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, ExternalLink, Headphones, Mail, Send, ShieldCheck, X } from "lucide-react";
import {
  SITE_COMPANY,
  SITE_EMAILS,
  SITE_MAILTO,
  buildSupportMailto,
} from "../config/site";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

export default function SupportModal({ isOpen, onClose, userEmail = "", userName = "" }) {
  const [subject, setSubject] = useState("Suporte SASYRA — Dúvida / Atendimento");
  const [message, setMessage] = useState("");
  const [copiedField, setCopiedField] = useState("");

  if (!isOpen) return null;

  const copyText = (key, text) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedField(key);
      setTimeout(() => setCopiedField(""), 2200);
    }).catch(() => {});
  };

  const fullTicketBody = [
    userName ? `Profissional: ${userName}` : null,
    userEmail ? `E-mail da conta: ${userEmail}` : null,
    "",
    message.trim() || "Descreva sua solicitação ou dúvida:",
  ]
    .filter((v) => v !== null)
    .join("\n");

  const composedMailto = buildSupportMailto(subject, fullTicketBody);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sasyra-support-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1200,
        padding: 16,
        fontFamily: F,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--surface)",
          color: "var(--text)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          maxWidth: 520,
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "var(--shadow-hover)",
          padding: "22px 24px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: "var(--greenBg)",
              color: "var(--primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}>
              <Headphones size={19} strokeWidth={1.85} />
            </div>
            <div>
              <h2 id="sasyra-support-title" style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "var(--text)" }}>
                Suporte &amp; Atendimento SASYRA
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--textMuted)" }}>
                {SITE_COMPANY.supportHours}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de suporte"
            style={{
              background: "var(--cardAlt)",
              border: "1px solid var(--border)",
              color: "var(--textSub)",
              borderRadius: 8,
              width: 32,
              height: 32,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Direct Official Channels */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
          <div style={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Mail size={16} style={{ color: "var(--primary)", flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Suporte Técnico, Planos e Cancelamento
                </div>
                <a href={SITE_MAILTO.contact} style={{ fontSize: 13.5, fontWeight: 700, color: "var(--primary)", textDecoration: "none" }}>
                  {SITE_EMAILS.contact}
                </a>
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                onClick={() => copyText("contact", SITE_EMAILS.contact)}
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  color: "var(--textSub)",
                  borderRadius: 8,
                  padding: "6px 10px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontFamily: F,
                }}
              >
                {copiedField === "contact" ? <Check size={13} style={{ color: "var(--emerald)" }} /> : <Copy size={13} />}
                {copiedField === "contact" ? "Copiado!" : "Copiar"}
              </button>
              <a
                href={SITE_MAILTO.contact}
                style={{
                  background: "var(--primary)",
                  color: "var(--primaryText)",
                  borderRadius: 8,
                  padding: "6px 11px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <ExternalLink size={13} /> Abrir E-mail
              </a>
            </div>
          </div>

          <div style={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <ShieldCheck size={16} style={{ color: "var(--emerald)", flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Encarregado de Dados (LGPD / DPO)
                </div>
                <a href={SITE_MAILTO.privacy} style={{ fontSize: 13.5, fontWeight: 700, color: "var(--text)", textDecoration: "none" }}>
                  {SITE_EMAILS.privacy}
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyText("privacy", SITE_EMAILS.privacy)}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--textSub)",
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontFamily: F,
              }}
            >
              {copiedField === "privacy" ? <Check size={13} style={{ color: "var(--emerald)" }} /> : <Copy size={13} />}
              {copiedField === "privacy" ? "Copiado!" : "Copiar"}
            </button>
          </div>
        </div>

        {/* Quick Contact Form (mailto composer + clipboard fallback) */}
        <div style={{
          background: "var(--cardAlt)",
          border: "1px solid var(--border)",
          borderRadius: 12,
          padding: "14px",
          marginBottom: 14,
        }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
            Formulário Rápido de Contato
          </div>
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--textSub)", marginBottom: 4 }}>
            Assunto
          </label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "8px 10px",
              fontSize: 12.5,
              color: "var(--text)",
              marginBottom: 8,
              fontFamily: F,
            }}
          />
          <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--textSub)", marginBottom: 4 }}>
            Mensagem
          </label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Descreva sua dúvida técnica, solicitação de portabilidade ou suporte..."
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "8px 10px",
              fontSize: 12.5,
              color: "var(--text)",
              marginBottom: 10,
              fontFamily: F,
              resize: "vertical",
            }}
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a
              href={composedMailto}
              style={{
                flex: 1,
                minWidth: 180,
                background: "var(--primary)",
                color: "var(--primaryText)",
                borderRadius: 8,
                padding: "9px 14px",
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Send size={14} /> Enviar no Aplicativo de E-mail
            </a>
            <button
              type="button"
              onClick={() => copyText("ticket", `${SITE_EMAILS.contact}\nAssunto: ${subject}\n\n${fullTicketBody}`)}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--textSub)",
                borderRadius: 8,
                padding: "9px 12px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontFamily: F,
              }}
            >
              {copiedField === "ticket" ? <Check size={13} style={{ color: "var(--emerald)" }} /> : <Copy size={13} />}
              {copiedField === "ticket" ? "Mensagem copiada!" : "Copiar mensagem"}
            </button>
          </div>
        </div>

        {/* Corporate & Legal Footer */}
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12, fontSize: 11, color: "var(--textMuted)", lineHeight: 1.55, textAlign: "center" }}>
          <div>
            <strong>{SITE_COMPANY.legalName}</strong> · CNPJ {SITE_COMPANY.cnpj}
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap", marginTop: 6 }}>
            <Link to="/termos" onClick={onClose} style={{ color: "var(--primary)", fontWeight: 600, textDecoration: "none" }}>
              Termos de Uso
            </Link>
            <Link to="/privacidade" onClick={onClose} style={{ color: "var(--primary)", fontWeight: 600, textDecoration: "none" }}>
              Política de Privacidade (LGPD)
            </Link>
            <Link to="/consentimento" onClick={onClose} style={{ color: "var(--primary)", fontWeight: 600, textDecoration: "none" }}>
              Termo de Consentimento
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
