import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, CircleAlert, Headphones, Loader2, Mail, Send, ShieldCheck, X } from "lucide-react";
import { SITE_COMPANY, SITE_EMAILS } from "../config/site";
import { supabase } from "../lib/supabase";
import InstagramLink from "./InstagramLink";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "9px 11px",
  fontSize: 13,
  color: "var(--text)",
  fontFamily: F,
};

const labelStyle = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  color: "var(--textSub)",
  marginBottom: 4,
};

export default function SupportModal({ isOpen, onClose, userEmail = "" }) {
  const [replyEmail, setReplyEmail] = useState(userEmail || "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [protocol, setProtocol] = useState("");
  const [sentAt, setSentAt] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (status === "sending") return;

    const email = replyEmail.trim();
    const subjectText = subject.trim();
    const messageText = message.trim();

    if (!email || !subjectText || !messageText) {
      setStatus("error");
      setErrorMsg("Preencha todos os campos obrigatórios antes de enviar.");
      return;
    }

    setStatus("sending");
    setErrorMsg("");

    try {
      let userId = null;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        userId = sessionData?.session?.user?.id ?? null;
      } catch {
        userId = null;
      }

      const { data, error } = await supabase
        .from("support_tickets")
        .insert({
          user_id: userId,
          email,
          subject: subjectText,
          message: messageText,
          page_url: typeof window !== "undefined" ? window.location.href : null,
        })
        .select("id")
        .single();

      if (error) throw error;

      const ticketId = data?.id || "";
      setProtocol(ticketId ? ticketId.slice(0, 8).toUpperCase() : "");
      setSentAt(new Date().toLocaleString("pt-BR"));
      setStatus("success");
      setMessage("");
      setSubject("");
    } catch (err) {
      setStatus("error");
      setErrorMsg(err?.message || `Não foi possível enviar. Tente novamente ou escreva para ${SITE_EMAILS.contact}.`);
    }
  };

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

        {/* Official channels — discreet badges */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "var(--cardAlt)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: "9px 12px",
          }}>
            <Mail size={15} style={{ color: "var(--primary)", flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{SITE_EMAILS.contact}</div>
              <div style={{ fontSize: 11, color: "var(--textMuted)" }}>Suporte, planos e cancelamento</div>
            </div>
          </div>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "var(--cardAlt)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: "9px 12px",
          }}>
            <ShieldCheck size={15} style={{ color: "var(--emerald)", flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{SITE_EMAILS.privacy}</div>
              <div style={{ fontSize: 11, color: "var(--textMuted)" }}>Encarregado de Dados (LGPD / DPO)</div>
            </div>
          </div>
        </div>

        {/* Web contact form — sends directly without opening an external app */}
        <form
          onSubmit={handleSubmit}
          noValidate
          style={{
            background: "var(--cardAlt)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "14px",
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
            Envie sua mensagem
          </div>

          <label htmlFor="support-reply-email" style={labelStyle}>Seu e-mail para resposta</label>
          <input
            id="support-reply-email"
            type="email"
            required
            autoComplete="email"
            value={replyEmail}
            onChange={(e) => setReplyEmail(e.target.value)}
            placeholder="voce@exemplo.com.br"
            style={{ ...inputStyle, marginBottom: 10 }}
          />

          <label htmlFor="support-subject" style={labelStyle}>Assunto</label>
          <input
            id="support-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Dúvida, solicitação de portabilidade ou suporte técnico"
            style={{ ...inputStyle, marginBottom: 10 }}
          />

          <label htmlFor="support-message" style={labelStyle}>Mensagem</label>
          <textarea
            id="support-message"
            rows={4}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Descreva sua dúvida ou solicitação..."
            style={{ ...inputStyle, marginBottom: 12, resize: "vertical" }}
          />

          {status === "success" && (
            <div style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              background: "var(--greenBg)",
              color: "var(--emerald)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "9px 11px",
              fontSize: 12.5,
              fontWeight: 600,
              marginBottom: 10,
            }}>
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ lineHeight: 1.5 }}>
                <div>Mensagem registrada com sucesso! Responderemos no e-mail informado.</div>
                {protocol && <div style={{ fontWeight: 700 }}>Protocolo: {protocol}</div>}
                {sentAt && <div style={{ fontWeight: 500 }}>Enviada em: {sentAt}</div>}
              </div>
            </div>
          )}

          {status === "error" && (
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "var(--dangerBg, rgba(220, 38, 38, 0.08))",
              color: "var(--danger, #dc2626)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "9px 11px",
              fontSize: 12.5,
              fontWeight: 600,
              marginBottom: 10,
            }}>
              <CircleAlert size={16} style={{ flexShrink: 0 }} />
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={status === "sending"}
            style={{
              width: "100%",
              background: "var(--primary)",
              color: "var(--primaryText)",
              border: "none",
              borderRadius: 8,
              padding: "10px 14px",
              fontSize: 13,
              fontWeight: 700,
              cursor: status === "sending" ? "default" : "pointer",
              opacity: status === "sending" ? 0.75 : 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              fontFamily: F,
            }}
          >
            {status === "sending" ? (
              <>
                <Loader2 size={15} style={{ animation: "sasyra-spin 0.8s linear infinite" }} />
                Enviando...
              </>
            ) : (
              <>
                <Send size={14} /> Enviar Mensagem
              </>
            )}
          </button>
        </form>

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
          <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
            <InstagramLink variant="text" />
          </div>
        </div>
      </div>

      <style>{`@keyframes sasyra-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
