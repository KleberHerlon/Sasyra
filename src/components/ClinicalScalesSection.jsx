import { useState, useRef, useImperativeHandle, forwardRef } from "react";
import { Ruler, Plus, X, Check, TrendingDown, TrendingUp } from "lucide-react";
import ScaleModal from "../ScaleModal";
import ScalePickerDropdown, { resolveScale } from "./ScalePickerDropdown";
import ScalesLibraryModal from "./ScalesLibraryModal";
import { formatScaleScore, resolveScaleInterpretation } from "../core/reports/reportSanitizer";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

const C = {
  surface: "var(--surface)",
  card: "var(--card)",
  cardAlt: "var(--cardAlt)",
  border: "var(--border)",
  green: "var(--green)",
  greenBg: "var(--greenBg)",
  amber: "var(--amber)",
  amberBg: "var(--amberBg)",
  red: "var(--red)",
  text: "var(--text)",
  textSub: "var(--textSub)",
  textMuted: "var(--textMuted)",
};

function scaleIdOf(result) {
  return result?.scale || result?.shortName || result?.scaleName || "";
}

function appliedId(item) {
  return item?.scale || item?.shortName || item?.scaleName || "";
}

function findIn(list, nameOrAlias) {
  const s = resolveScale(nameOrAlias);
  const target = s ? s.id : nameOrAlias;
  return (list || []).findIndex((it) => appliedId(it) === target || appliedId(it) === s?.shortName);
}

/**
 * Reusable collapsible "Escalas Clínicas e Questionários" section.
 * Controlled via `value` / `onChange`; `recommended` pre-loads quick-add chips;
 * `compareTo` (baseline) enables longitudinal comparison (Inicial → Atual).
 */
const ClinicalScalesSection = forwardRef(function ClinicalScalesSection(
  { value = [], onChange, recommended = [], compareTo = [], accent = "var(--green)", mode = "avaliacao", moduleId = null, clinicalContext = "" },
  ref
) {
  const [open, setOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [modal, setModal] = useState({ open: false, scale: null, key: null });
  const rootRef = useRef(null);

  useImperativeHandle(ref, () => ({
    openScale(nameOrAlias) {
      const s = resolveScale(nameOrAlias);
      if (!s) return;
      setOpen(true);
      setModal({ open: true, scale: s, key: nameOrAlias });
      requestAnimationFrame(() => {
        rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    },
    openSection() {
      setOpen(true);
      requestAnimationFrame(() => {
        rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    },
  }));

  const handleSave = (result) => {
    const id = scaleIdOf(result);
    const next = [...(value || [])];
    const idx = next.findIndex((it) => appliedId(it) === id || appliedId(it) === result.shortName);
    if (idx >= 0) next[idx] = result;
    else next.push(result);
    onChange(next);
    setModal({ open: false, scale: null, key: null });
  };

  const handleRemove = (item) => {
    onChange((value || []).filter((it) => appliedId(it) !== appliedId(item)));
  };

  const recommendedNotApplied = (recommended || []).filter((name) => findIn(value, name) === -1);
  const appliedCount = (value || []).length;

  return (
    <div
      ref={rootRef}
      style={{
        background: C.card,
        border: `1px solid ${accent}55`,
        borderLeft: `3px solid ${accent}`,
        borderRadius: 14,
        marginBottom: 14,
        overflow: "hidden",
        scrollMarginTop: 96,
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%",
          background: "none",
          border: "none",
          padding: "15px 18px",
          cursor: "pointer",
          fontFamily: F,
          display: "flex",
          alignItems: "center",
          gap: 10,
          color: C.text,
          textAlign: "left",
        }}
      >
        <Ruler size={15} strokeWidth={1.75} style={{ color: accent, flexShrink: 0 }} />
        <span style={{ flex: 1, fontSize: 13, fontWeight: 700, letterSpacing: "0.02em" }}>
          Escalas Clínicas e Questionários
        </span>
        {appliedCount > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, background: accent, color: "#0E141B", borderRadius: 20, padding: "2px 10px" }}>
            {appliedCount} aplicada{appliedCount > 1 ? "s" : ""}
          </span>
        )}
        <span style={{ fontSize: 12, color: C.textMuted, transition: "transform 0.2s", transform: open ? "rotate(180deg)" : "none" }}>▼</span>
      </button>

      {open && (
        <div style={{ padding: "0 18px 18px" }}>
          {recommendedNotApplied.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, marginBottom: 8 }}>
                Sugeridas para esta(s) condição(ões)
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {recommendedNotApplied.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      const s = resolveScale(name);
                      if (s) setModal({ open: true, scale: s, key: name });
                    }}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: C.amber,
                      background: C.amberBg,
                      border: `1px solid ${C.amber}40`,
                      borderRadius: 999,
                      padding: "6px 12px",
                      cursor: "pointer",
                      fontFamily: F,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      transition: "transform 0.12s, border-color 0.12s",
                    }}
                  >
                    <Plus size={12} strokeWidth={2} /> {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(value || []).length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {(value || []).map((item, i) => {
                const baseIdx = compareTo ? findIn(compareTo, item.shortName || item.scaleName || item.scale) : -1;
                const base = baseIdx >= 0 ? compareTo[baseIdx] : null;
                const delta = base && typeof base.pct === "number" && typeof item.pct === "number" ? item.pct - base.pct : null;
                const scoreText = formatScaleScore(item);
                const baseScoreText = base ? formatScaleScore(base) : null;
                return (
                  <div key={`${appliedId(item)}-${i}`} style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
                            {item.shortName || item.scaleName || item.scale}
                          </span>
                          <span style={{ fontSize: 11, color: C.textMuted }}>{(item.scaleName || item.scale) && item.shortName && item.shortName !== item.scaleName ? item.scaleName : ""}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                          {(() => {
                            const scoreLabel = formatScaleScore(item);
                            return scoreLabel && scoreLabel !== "—" ? (
                              <span style={{ fontSize: 15, fontWeight: 800, color: C.text, lineHeight: 1 }}>
                                {scoreLabel}
                              </span>
                            ) : null;
                          })()}
                          {(() => {
                            const interpText = resolveScaleInterpretation(item);
                            return interpText ? <span style={{ fontSize: 11, color: C.textSub }}>{interpText}</span> : null;
                          })()}
                          {baseScoreText && baseScoreText !== "—" && (
                            <span style={{ fontSize: 10, color: C.textMuted }}>
                              {mode === "evolucao" ? <>Inicial: {baseScoreText}</> : <>Anterior: {baseScoreText}</>}
                            </span>
                          )}
                          {delta !== null && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: delta < 0 ? C.green : C.red,
                                background: delta < 0 ? C.greenBg : "var(--redBg)",
                                borderRadius: 6,
                                padding: "2px 8px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                              }}
                            >
                              {delta < 0 ? <TrendingDown size={12} strokeWidth={2} /> : <TrendingUp size={12} strokeWidth={2} />}
                              {delta > 0 ? "+" : ""}{delta}%
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const s = resolveScale(item.scaleName || item.shortName || item.scale);
                          if (s) setModal({ open: true, scale: s, key: item.scaleName || item.shortName });
                        }}
                        title="Reaplicar / editar"
                        style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, width: 32, height: 32, cursor: "pointer", color: C.textSub, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                      >
                        <Check size={14} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(item)}
                        title="Remover escala"
                        style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, width: 32, height: 32, cursor: "pointer", color: C.textMuted, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                      >
                        <X size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8, flexWrap: "wrap" }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted }}>
                + Adicionar outra escala
              </div>
              <button
                type="button"
                onClick={() => setLibraryOpen(true)}
                style={{
                  background: "transparent",
                  color: C.blue,
                  border: `1px solid ${C.blue}45`,
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: F,
                }}
              >
                Biblioteca de Escalas (116)
              </button>
            </div>
            <ScalePickerDropdown
              value=""
              accent={accent}
              moduleId={moduleId}
              clinicalContext={clinicalContext}
              placeholder="Selecionar escala…"
              onSelect={(name) => {
                const s = resolveScale(name);
                if (s) setModal({ open: true, scale: s, key: name });
              }}
            />
          </div>
        </div>
      )}

      <ScalesLibraryModal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onSelectScale={(name) => {
          setLibraryOpen(false);
          const s = resolveScale(name);
          if (s) setModal({ open: true, scale: s, key: name });
        }}
      />

      <ScaleModal
        scale={modal.scale}
        open={modal.open}
        onClose={() => setModal({ open: false, scale: null, key: null })}
        onSave={handleSave}
        initial={{}}
      />
    </div>
  );
});

export default ClinicalScalesSection;
