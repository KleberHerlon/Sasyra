import { useEffect, useMemo, useState } from "react";
import { BookOpen, Play, Search, Video, X } from "lucide-react";
import { KB } from "../data/orthoKnowledgeBase";
import { buildClinicalManeuverCatalog } from "../data/clinicalVideos";
import ClinicalVideoModal from "./ClinicalVideoModal";
import { useMediaQuery } from "../components";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

export default function ClinicalVideoLibraryModal({
  open,
  onClose,
  initialSpecialty = "all",
}) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const [specialtyFilter, setSpecialtyFilter] = useState(initialSpecialty);
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyWithVideo, setOnlyWithVideo] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedMode, setSelectedMode] = useState("video");

  useEffect(() => {
    if (open) {
      setSpecialtyFilter(initialSpecialty);
    }
  }, [open, initialSpecialty]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !selectedItem) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, selectedItem, onClose]);

  const catalog = useMemo(() => buildClinicalManeuverCatalog(KB), []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (specialtyFilter !== "all" && item.specialty !== specialtyFilter) return false;
      if (onlyWithVideo && !item.hasPlayableVideo) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q)
      );
    });
  }, [catalog, specialtyFilter, onlyWithVideo, searchQuery]);

  if (!open) return null;

  const videoCount = catalog.filter((c) => c.hasPlayableVideo).length;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="clinical-library-title"
        onClick={() => onClose?.()}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1050,
          background: "rgba(15, 23, 42, 0.68)",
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
            maxWidth: 920,
            maxHeight: "92vh",
            display: "flex",
            flexDirection: "column",
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 16,
            overflow: "hidden",
            boxShadow: "0 24px 60px rgba(0,0,0,0.32)",
            color: "var(--text)",
            boxSizing: "border-box",
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: isMobile ? "14px 12px" : "18px 22px",
              borderBottom: "1px solid var(--border)",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 10,
              background: "var(--cardAlt)",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                <Video size={17} strokeWidth={2} style={{ color: "var(--green)" }} />
                <h2
                  id="clinical-library-title"
                  style={{ margin: 0, fontSize: isMobile ? 16 : 18, fontWeight: 800, color: "var(--text)" }}
                >
                  Biblioteca de Manobras & Testes Clínicos
                </h2>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--textMuted)", lineHeight: 1.45 }}>
                {catalog.length} testes e manobras mapeados ({videoCount} com vídeo demonstrativo embutido e passo a passo clínico).
              </p>
            </div>

            <button
              type="button"
              onClick={() => onClose?.()}
              aria-label="Fechar biblioteca de manobras"
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: "var(--surface)",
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

          {/* Search and Filter Controls */}
          <div
            style={{
              padding: isMobile ? "10px 12px" : "12px 22px",
              borderBottom: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              background: "var(--surface)",
            }}
          >
            <div style={{ position: "relative", width: "100%" }}>
              <Search
                size={15}
                strokeWidth={2}
                style={{
                  position: "absolute",
                  left: 11,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--textMuted)",
                  pointerEvents: "none",
                }}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar manobra, teste ou região (ex: Slump, Berg, Romberg, Ombro)..."
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 9,
                  padding: "9px 12px 9px 34px",
                  fontSize: 13,
                  color: "var(--text)",
                  fontFamily: F,
                  outline: "none",
                }}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { key: "all", label: "Todos" },
                  { key: "ortopedica", label: "Ortopedia" },
                  { key: "neurofuncional", label: "Neurofuncional" },
                ].map((opt) => {
                  const active = specialtyFilter === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setSpecialtyFilter(opt.key)}
                      style={{
                        background: active ? "var(--greenBg)" : "var(--card)",
                        border: `1px solid ${active ? "var(--green)" : "var(--border)"}`,
                        borderRadius: 999,
                        padding: "5px 12px",
                        fontSize: 12,
                        fontWeight: active ? 700 : 500,
                        color: active ? "var(--green)" : "var(--textSub)",
                        cursor: "pointer",
                        fontFamily: F,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  color: "var(--textSub)",
                  cursor: "pointer",
                  userSelect: "none",
                }}
              >
                <input
                  type="checkbox"
                  checked={onlyWithVideo}
                  onChange={(e) => setOnlyWithVideo(e.target.checked)}
                />
                Somente com vídeo
              </label>
            </div>
          </div>

          {/* Grid List */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: isMobile ? "12px" : "16px 22px",
            }}
          >
            {filteredItems.length === 0 ? (
              <div style={{ textAlign: "center", padding: "36px 16px", color: "var(--textMuted)", fontSize: 13 }}>
                Nenhuma manobra encontrada para os filtros selecionados.
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                  gap: 10,
                }}
              >
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: 12,
                      padding: "12px 14px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 10,
                      minWidth: 0,
                      boxSizing: "border-box",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: item.specialty === "neurofuncional" ? "var(--purpleBg)" : "var(--greenBg)",
                            color: item.specialty === "neurofuncional" ? "var(--purple)" : "var(--green)",
                          }}
                        >
                          {item.specialtyLabel}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: "var(--surface)",
                            border: "1px solid var(--border)",
                            color: "var(--textMuted)",
                          }}
                        >
                          {item.category}
                        </span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", lineHeight: 1.35 }}>
                        {item.name}
                      </div>
                      {item.desc && (
                        <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 4, lineHeight: 1.45 }}>
                          {item.desc}
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      {item.hasPlayableVideo ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMode("video");
                            setSelectedItem(item);
                          }}
                          style={{
                            background: "var(--greenBg)",
                            border: "1px solid var(--green)",
                            borderRadius: 8,
                            padding: "6px 12px",
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--green)",
                            cursor: "pointer",
                            fontFamily: F,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <Play size={12} strokeWidth={2.2} /> Assistir vídeo
                        </button>
                      ) : (
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMode("fallback");
                              setSelectedItem(item);
                            }}
                            style={{
                              background: "var(--surface)",
                              border: "1px solid var(--border)",
                              borderRadius: 8,
                              padding: "6px 10px",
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
                            <BookOpen size={12} strokeWidth={2} /> Passo a passo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMode("suggest");
                              setSelectedItem(item);
                            }}
                            style={{
                              background: "transparent",
                              border: "1px solid var(--border)",
                              borderRadius: 8,
                              padding: "6px 10px",
                              fontSize: 11.5,
                              fontWeight: 600,
                              color: "var(--textMuted)",
                              cursor: "pointer",
                              fontFamily: F,
                            }}
                          >
                            Sugerir vídeo
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ClinicalVideoModal
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        item={selectedItem}
        specialty={selectedItem?.specialty || "ortopedica"}
        initialMode={selectedMode}
      />
    </>
  );
}
