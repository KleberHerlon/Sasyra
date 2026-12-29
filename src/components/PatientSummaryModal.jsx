import { useEffect, useState } from "react";
import { Play, Pause, Square, X, Volume2, AlertTriangle, Clock } from "lucide-react";
import {
  isSpeechSynthesisAvailable,
  speakPatientSummary,
  pauseOrResumePatientSpeech,
  stopPatientSpeech,
} from "../core/patient/patientSummary";

export default function PatientSummaryModal({ isOpen, onClose, summary, autoPlay = false }) {
  const [speechState, setSpeechState] = useState("idle"); // idle | playing | paused | unsupported
  const [speechError, setSpeechError] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      stopPatientSpeech();
      setSpeechState("idle");
      setSpeechError(null);
      return;
    }
    if (autoPlay && summary?.spokenScript) {
      if (!isSpeechSynthesisAvailable()) {
        setSpeechState("unsupported");
        setSpeechError("Não foi possível tocar o áudio neste aparelho. Leia o resumo abaixo.");
        return;
      }
      const res = speakPatientSummary(summary.spokenScript, {
        onStart: () => setSpeechState("playing"),
        onEnd: () => setSpeechState("idle"),
        onError: (err) => {
          setSpeechState(err?.supported === false ? "unsupported" : "idle");
          setSpeechError(err?.reason || "Não foi possível tocar o áudio neste aparelho. Leia o resumo abaixo.");
        },
      });
      if (res?.supported) setSpeechState("playing");
    }
    return () => {
      stopPatientSpeech();
    };
  }, [isOpen, autoPlay, summary?.spokenScript]);

  if (!isOpen || !summary) return null;

  const handlePlayPause = () => {
    setSpeechError(null);
    if (speechState === "playing" || speechState === "paused") {
      const next = pauseOrResumePatientSpeech();
      if (next) setSpeechState(next);
      return;
    }
    const res = speakPatientSummary(summary.spokenScript, {
      onStart: () => setSpeechState("playing"),
      onEnd: () => setSpeechState("idle"),
      onError: (err) => {
        setSpeechState(err?.supported === false ? "unsupported" : "idle");
        setSpeechError(err?.reason || "Não foi possível tocar o áudio neste aparelho. Leia o resumo abaixo.");
      },
    });
    if (res?.supported) setSpeechState("playing");
  };

  const handleStop = () => {
    stopPatientSpeech();
    setSpeechState("idle");
  };

  const formattedUpdatedAt = (() => {
    try {
      return new Date(summary.updatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    } catch {
      return "";
    }
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Resumo clínico de ${summary.patientName}`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(15, 23, 42, 0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 540,
          maxHeight: "88vh",
          overflowY: "auto",
          background: "var(--card, #ffffff)",
          border: "1px solid var(--border, #e2e8f0)",
          borderRadius: 14,
          padding: "18px 20px",
          color: "var(--text, #0f172a)",
          boxShadow: "0 20px 50px rgba(0,0,0,0.22)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "var(--green, #0f6e56)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Resumo Pré-Atendimento · {summary.moduleLabel}
            </div>
            <h3 style={{ margin: "3px 0 0", fontSize: 17, fontWeight: 800 }}>{summary.patientName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar resumo do paciente"
            style={{ background: "var(--surface, #f8fafc)", border: "1px solid var(--border, #e2e8f0)", borderRadius: 8, width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--textSub, #475569)" }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Controles de áudio (25–40s) */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 12px", borderRadius: 10, background: "var(--surface, #f8fafc)", border: "1px solid var(--border, #e2e8f0)", marginBottom: 12 }}>
          <button
            type="button"
            onClick={handlePlayPause}
            aria-label={speechState === "playing" ? "Pausar resumo falado" : "Ouvir resumo falado"}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: "var(--green, #0f6e56)", color: "#fff", border: "none",
              borderRadius: 8, padding: "7px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer",
            }}
          >
            {speechState === "playing" ? <Pause size={14} /> : <Play size={14} />}
            {speechState === "playing" ? "Pausar" : (speechState === "paused" ? "Retomar" : (speechError ? "Tentar novamente" : "Ouvir resumo"))}
          </button>
          {(speechState === "playing" || speechState === "paused") && (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Parar áudio"
              style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                background: "transparent", color: "var(--text, #0f172a)", border: "1px solid var(--border, #cbd5e1)",
                borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer",
              }}
            >
              <Square size={12} /> Parar
            </button>
          )}
          <span style={{ fontSize: 11, color: "var(--textMuted, #64748b)", display: "inline-flex", alignItems: "center", gap: 4, marginLeft: "auto" }}>
            <Volume2 size={13} /> ~{summary.estimatedSeconds}s · {speechState === "playing" ? "Tocando" : speechState === "paused" ? "Pausado" : "Pronto"}
          </span>
        </div>

        {speechError && (
          <div role="status" style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 8, background: "var(--amberBg, #fffbeb)", border: "1px solid rgba(217,119,6,0.3)", color: "var(--amber, #92400e)", fontSize: 11.5, display: "flex", alignItems: "center", gap: 6 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span>{speechError}</span>
          </div>
        )}

        {/* Texto equivalente legível */}
        <div style={{ fontSize: 13, lineHeight: 1.65, whiteSpace: "pre-line", background: "var(--surface, #f8fafc)", borderRadius: 10, padding: "12px 14px", border: "1px solid var(--border, #e2e8f0)" }}>
          {summary.writtenText}
        </div>

        <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 11, color: "var(--textMuted, #64748b)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Clock size={12} /> Atualizado em {formattedUpdatedAt}
          </span>
          {summary.isOutdated && (
            <span style={{ color: "var(--amber, #b45309)", fontWeight: 700 }}>
              Desatualizado em relação ao último registro
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
