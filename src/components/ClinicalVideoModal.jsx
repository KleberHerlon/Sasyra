import { useEffect, useState } from "react";
import { AlertCircle, BookOpen, CheckCircle2, ExternalLink, Play, RotateCcw, Send, Video, X } from "lucide-react";
import {
  buildNoCookieEmbedUrl,
  extractYouTubeVideoId,
  formatExecutionSteps,
  saveVideoSuggestion,
} from "../data/clinicalVideos";
import { useMediaQuery } from "../components";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

export default function ClinicalVideoModal({
  open,
  onClose,
  item,
  specialty = "ortopedica",
  initialMode = "video",
}) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const title = item?.name || item?.nome || "Manobra / Teste Clínico";
  const rawVideo = item?.videoStatus === "broken" ? null : (item?.video || item?.videoUrl || null);
  const videoId = extractYouTubeVideoId(rawVideo);
  const embedUrl = videoId ? buildNoCookieEmbedUrl(videoId) : null;

  const [mode, setMode] = useState(initialMode);
  const [videoError, setVideoError] = useState(false);
  const [suggestedUrl, setSuggestedUrl] = useState("");
  const [suggestionNote, setSuggestionNote] = useState("");
  const [suggestionSaved, setSuggestionSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setVideoError(false);
    setSuggestedUrl("");
    setSuggestionNote("");
    setSuggestionSaved(false);
    if (initialMode === "suggest") {
      setMode("suggest");
    } else if (embedUrl && initialMode !== "fallback") {
      setMode("video");
    } else {
      setMode("fallback");
    }
  }, [open, embedUrl, initialMode, title]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open || !item) return null;

  const steps = formatExecutionSteps(item.how);
  const specialtyBadge = specialty === "neurofuncional" ? "Neurofuncional" : "Ortopedia";

  const handleSubmitSuggestion = (e) => {
    e.preventDefault();
    saveVideoSuggestion({
      testName: title,
      specialty,
      suggestedUrl,
      note: suggestionNote,
    });
    setSuggestionSaved(true);
  };

  const renderExecutionGuide = (showUnavailableBanner = false) => (
    <div
      style={{
        background: "var(--card)",
        border: "1px solid var(--border)",
        borderRadius: 12,
        padding: isMobile ? "14px 12px" : "16px 18px",
      }}
    >
      {showUnavailableBanner && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            background: "var(--amberBg)",
            border: "1px solid var(--amber)",
            borderRadius: 8,
            padding: "9px 12px",
            marginBottom: 12,
            fontSize: 12,
            color: "var(--text)",
            lineHeight: 1.5,
          }}
        >
          <AlertCircle size={15} strokeWidth={2} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 1 }} />
          <span>
            O vídeo de demonstração está temporariamente indisponível no player. Siga o guia clínico passo a passo abaixo:
          </span>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 11,
            fontWeight: 700,
            color: "var(--green)",
            background: "var(--greenBg)",
            border: "1px solid var(--green)",
            borderRadius: 999,
            padding: "3px 10px",
          }}
        >
          <BookOpen size={12} strokeWidth={2} /> Guia Clínico Passo a Passo
        </span>

        {videoError && embedUrl && (
          <button
            type="button"
            onClick={() => {
              setVideoError(false);
              setMode("video");
            }}
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 7,
              padding: "4px 10px",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--textSub)",
              cursor: "pointer",
              fontFamily: F,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <RotateCcw size={12} strokeWidth={2} /> Tentar carregar vídeo novamente
          </button>
        )}
      </div>

      {item.desc && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--textMuted)", marginBottom: 4 }}>
            Objetivo / Indicação
          </div>
          <div style={{ fontSize: 13, color: "var(--textSub)", lineHeight: 1.55 }}>{item.desc}</div>
        </div>
      )}

      <div>
        <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--textMuted)", marginBottom: 6 }}>
          Execução da Manobra
        </div>
        {steps.length > 0 ? (
          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {steps.map((step, idx) => (
              <li key={idx} style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.55 }}>
                {step}
              </li>
            ))}
          </ol>
        ) : (
          <div style={{ fontSize: 13, color: "var(--textSub)", lineHeight: 1.55 }}>
            Realize a avaliação clínica padronizada observando resposta álgica, estabilidade articular e achados neurológicos.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="clinical-video-modal-title"
      onClick={() => onClose?.()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1100,
        background: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: isMobile ? 10 : 20,
        boxSizing: "border-box",
        fontFamily: F,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 760,
          maxHeight: "92vh",
          overflowY: "auto",
          boxSizing: "border-box",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: isMobile ? "14px 12px" : "20px 22px",
          boxShadow: "0 24px 60px rgba(0,0,0,0.35)",
          color: "var(--text)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.07em",
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: specialty === "neurofuncional" ? "var(--purpleBg)" : "var(--greenBg)",
                  color: specialty === "neurofuncional" ? "var(--purple)" : "var(--green)",
                }}
              >
                {specialtyBadge}
              </span>
              {item.category && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    color: "var(--textMuted)",
                  }}
                >
                  {item.category}
                </span>
              )}
            </div>
            <h3
              id="clinical-video-modal-title"
              style={{
                margin: 0,
                fontSize: isMobile ? 16 : 18,
                fontWeight: 800,
                color: "var(--text)",
                lineHeight: 1.3,
              }}
            >
              {title}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Fechar janela de vídeo"
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--border)",
              color: "var(--textSub)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        {embedUrl && !videoError && mode === "video" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                position: "relative",
                width: "100%",
                maxWidth: "100%",
                aspectRatio: "16 / 9",
                margin: "0 auto",
                borderRadius: 12,
                overflow: "hidden",
                background: "#0B1120",
                border: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <iframe
                src={embedUrl}
                title={`Demonstração clínica — ${title}`}
                style={{ width: "100%", height: "100%", border: 0, display: "block", objectFit: "contain" }}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                onError={() => setVideoError(true)}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 11, color: "var(--textMuted)" }}>
                Reprodução embutida segura sem sair da plataforma SASYRA.
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {videoId && (
                  <a
                    href={`https://www.youtube.com/watch?v=${videoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "var(--blue)",
                      fontFamily: F,
                      textDecoration: "none",
                    }}
                  >
                    <ExternalLink size={12} strokeWidth={2} /> Abrir no YouTube
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setVideoError(true);
                    setMode("fallback");
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--blue)",
                    cursor: "pointer",
                    fontFamily: F,
                    textDecoration: "underline",
                  }}
                >
                  Vídeo indisponível? Ver passo a passo
                </button>
              </div>
            </div>

            {renderExecutionGuide(false)}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {renderExecutionGuide(videoError || (Boolean(embedUrl) && mode === "fallback"))}

            <div
              style={{
                background: "var(--cardAlt)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: isMobile ? "12px" : "14px 16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Video size={14} strokeWidth={2} style={{ color: "var(--textSub)" }} />
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)" }}>
                    {mode === "suggest" ? "Sugerir vídeo para esta manobra" : "Ainda sem vídeo vinculado"}
                  </span>
                </div>
                {mode !== "suggest" && (
                  <button
                    type="button"
                    onClick={() => setMode("suggest")}
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderRadius: 7,
                      padding: "5px 10px",
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "var(--textSub)",
                      cursor: "pointer",
                      fontFamily: F,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Play size={11} strokeWidth={2} /> Sugerir vídeo
                  </button>
                )}
              </div>

              {mode === "suggest" && (
                suggestionSaved ? (
                  <div
                    style={{
                      marginTop: 10,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "var(--green)",
                    }}
                  >
                    <CheckCircle2 size={16} strokeWidth={2} />
                    <span>Sugestão enviada para curadoria clínica. Obrigado pela contribuição!</span>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitSuggestion} style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                    <input
                      type="url"
                      value={suggestedUrl}
                      onChange={(e) => setSuggestedUrl(e.target.value)}
                      placeholder="Link do YouTube sugerido (opcional)"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        fontSize: 12.5,
                        color: "var(--text)",
                        fontFamily: F,
                      }}
                    />
                    <input
                      type="text"
                      value={suggestionNote}
                      onChange={(e) => setSuggestionNote(e.target.value)}
                      placeholder="Observação clínica ou referência (opcional)"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        fontSize: 12.5,
                        color: "var(--text)",
                        fontFamily: F,
                      }}
                    />
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <button
                        type="submit"
                        style={{
                          background: "var(--primary)",
                          color: "var(--primaryText)",
                          border: "none",
                          borderRadius: 8,
                          padding: "7px 14px",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          fontFamily: F,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Send size={12} strokeWidth={2} /> Enviar sugestão
                      </button>
                    </div>
                  </form>
                )
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
