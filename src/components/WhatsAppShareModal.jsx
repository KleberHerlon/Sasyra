import { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink, Lock, MessageCircle, Share2, ShieldCheck, Stethoscope, User, X } from "lucide-react";
import { buildWhatsAppShareUrl, formatBrazilWhatsAppPhone } from "../utils/whatsappShare";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

export default function WhatsAppShareModal({
  isOpen,
  onClose,
  title = "Enviar via WhatsApp",
  initialText = "",
  patientName = "",
  patientPhone = "",
  defaultRecipient = "patient",
  pdfHtml = "",
  pdfFileName = "SASYRA_Evolucao.pdf",
  canExportFullReport = true,
}) {
  const [recipientType, setRecipientType] = useState(defaultRecipient);
  const [phone, setPhone] = useState(defaultRecipient === "patient" ? (patientPhone || "") : "");
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setRecipientType(defaultRecipient);
    setPhone(defaultRecipient === "patient" ? (patientPhone || "") : "");
    setText(initialText || "");
    setCopied(false);
  }, [isOpen, initialText, patientPhone, defaultRecipient]);

  if (!isOpen) return null;

  const handleSelectRecipient = (nextType) => {
    setRecipientType(nextType);
    if (nextType === "patient") {
      setPhone(patientPhone || "");
    } else {
      setPhone("");
    }
  };

  const normalizedPhone = formatBrazilWhatsAppPhone(phone);
  const shareUrl = buildWhatsAppShareUrl({ phone, text });

  const handleCopy = () => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  const handleOpenWhatsApp = () => {
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  const canShareFiles = typeof navigator !== "undefined" && !!navigator.canShare && !!navigator.share;

  const makePdfFile = () => {
    const html = pdfHtml || "";
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const name = /\.pdf$/i.test(pdfFileName) ? pdfFileName.replace(/\.pdf$/i, ".html") : `${pdfFileName}.html`;
    return new File([blob], name, { type: "text/html" });
  };

  const handleSharePdf = async () => {
    if (!pdfHtml) return;
    const file = makePdfFile();
    const short = text.trim() ? text.trim().slice(0, 300) : "Relatório de evolução SASYRA";
    if (canShareFiles && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: short, title });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
        // cai para fallback abaixo
      }
    }
    if (navigator.share) {
      try {
        await navigator.share({ text, title });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    handleOpenWhatsApp();
  };

  const handleDownloadPdf = () => {
    if (!pdfHtml) return;
    const blob = new Blob([pdfHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = /\.pdf$/i.test(pdfFileName) ? pdfFileName.replace(/\.pdf$/i, ".html") : `${pdfFileName}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-share-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1250,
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
          maxWidth: 560,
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
              background: "#DCFCE7",
              color: "#15803D",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}>
              <MessageCircle size={19} strokeWidth={2} />
            </div>
            <div>
              <h2 id="wa-share-title" style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: "var(--text)" }}>
                {title}
              </h2>
              {patientName && (
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--textMuted)" }}>
                  Paciente: <strong>{patientName}</strong>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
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

        {/* Destinatário: Paciente ou Médico / Outro Contato */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
          <button
            type="button"
            onClick={() => handleSelectRecipient("patient")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "9px 10px",
              borderRadius: 10,
              border: `1.5px solid ${recipientType === "patient" ? "#16A34A" : "var(--border)"}`,
              background: recipientType === "patient" ? "var(--greenBg)" : "var(--card)",
              color: recipientType === "patient" ? "#15803D" : "var(--textSub)",
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
              fontFamily: F,
            }}
          >
            <User size={14} /> Enviar para Paciente
          </button>
          <button
            type="button"
            onClick={() => handleSelectRecipient("physician")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "9px 10px",
              borderRadius: 10,
              border: `1.5px solid ${recipientType === "physician" ? "#16A34A" : "var(--border)"}`,
              background: recipientType === "physician" ? "var(--greenBg)" : "var(--card)",
              color: recipientType === "physician" ? "#15803D" : "var(--textSub)",
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
              fontFamily: F,
            }}
          >
            <Stethoscope size={14} /> Médico / Outro Contato
          </button>
        </div>

        {/* Telefone opcional */}
        <div style={{ marginBottom: 12 }}>
          <label htmlFor="wa-share-phone" style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>
            WhatsApp do Destinatário (Opcional)
          </label>
          <input
            id="wa-share-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={recipientType === "patient" ? "(11) 99999-9999 — ou deixe vazio para escolher nos seus contatos" : "DDD + WhatsApp do médico — ou deixe vazio para escolher no WhatsApp"}
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "9px 11px",
              fontSize: 13,
              color: "var(--text)",
              fontFamily: F,
            }}
          />
          <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 4 }}>
            {normalizedPhone
              ? `Será aberto diretamente no contato +${normalizedPhone}.`
              : "Sem número preenchido: o WhatsApp abrirá sua lista de contatos para você escolher o destinatário."}
          </div>
        </div>

        {/* Mensagem editável */}
        <div style={{ marginBottom: 12 }}>
          <label htmlFor="wa-share-msg" style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>
            Resumo Clínico para Envio (Editável)
          </label>
          <textarea
            id="wa-share-msg"
            rows={9}
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "10px 12px",
              fontSize: 12.5,
              lineHeight: 1.55,
              color: "var(--text)",
              fontFamily: F,
              resize: "vertical",
            }}
          />
        </div>

        <div style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 8,
          background: "var(--cardAlt)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          padding: "8px 10px",
          fontSize: 11,
          color: "var(--textMuted)",
          lineHeight: 1.45,
          marginBottom: 14,
        }}>
          <ShieldCheck size={15} style={{ color: "var(--emerald)", flexShrink: 0, marginTop: 1 }} />
          <span>
            Envio direto pelo seu WhatsApp (Controlador LGPD). Revise os dados clínicos antes de compartilhar com o paciente ou médico assistente.
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleOpenWhatsApp}
            disabled={!text.trim() || !canExportFullReport}
            style={{
              flex: 1,
              minWidth: 190,
              background: "#16A34A",
              color: "#fff",
              border: "none",
              borderRadius: 10,
              padding: "10px 16px",
              fontSize: 13,
              fontWeight: 700,
              cursor: text.trim() && canExportFullReport ? "pointer" : "not-allowed",
              opacity: text.trim() && canExportFullReport ? 1 : 0.5,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              fontFamily: F,
            }}
          >
            {canExportFullReport ? (<><MessageCircle size={16} /> Abrir no WhatsApp <ExternalLink size={13} /></>) : (<><Lock size={16} /> WhatsApp (Planos Pagos)</>)}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            style={{
              background: "var(--cardAlt)",
              color: "var(--textSub)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "10px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontFamily: F,
            }}
          >
            {copied ? <Check size={14} style={{ color: "var(--emerald)" }} /> : <Copy size={14} />}
            {copied ? "Copiado!" : "Copiar Texto"}
          </button>
        </div>

        {pdfHtml && canExportFullReport && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
              Documento em PDF (papel timbrado)
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {canShareFiles && (
                <button
                  type="button"
                  onClick={handleSharePdf}
                  style={{
                    flex: 1,
                    minWidth: 190,
                    background: "var(--primary)",
                    color: "var(--primaryText)",
                    border: "none",
                    borderRadius: 10,
                    padding: "10px 16px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    fontFamily: F,
                  }}
                >
                  <Share2 size={16} /> Compartilhar PDF no WhatsApp
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadPdf}
                style={{
                  background: "var(--cardAlt)",
                  color: "var(--textSub)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: "10px 14px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontFamily: F,
                }}
              >
                <Download size={14} /> Baixar PDF
              </button>
            </div>
            <div style={{ fontSize: 10.5, color: "var(--textDim)", marginTop: 6, lineHeight: 1.45 }}>
              O documento é gerado no mesmo padrão do relatório clínico (papel timbrado). Em dispositivos que não suportam anexo direto, o PDF pode ser baixado e enviado manualmente.
            </div>
          </div>
        )}
        {!canExportFullReport && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--amber)", background: "var(--amberBg)", borderRadius: 8, padding: "10px 12px", lineHeight: 1.5 }}>
            <Lock size={14} style={{ flexShrink: 0 }} />
            <span>Envio via WhatsApp e PDF em anexo estão disponíveis nos planos pagos. Você pode usar <strong>Copiar Texto</strong> abaixo para compartilhar manualmente.</span>
          </div>
        )}
      </div>
    </div>
  );
}
