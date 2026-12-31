/* eslint-disable react-refresh/only-export-components */
import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, X } from "lucide-react";
import SCALES from "../scales";
import { buildScalesCatalog } from "../data/scalesCatalog";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

const C = {
  surface: "var(--surface)",
  card: "var(--card)",
  cardAlt: "var(--cardAlt)",
  border: "var(--border)",
  green: "var(--green)",
  greenBg: "var(--greenBg)",
  text: "var(--text)",
  textSub: "var(--textSub)",
  textMuted: "var(--textMuted)",
};

export function resolveScale(nameOrAlias) {
  if (!nameOrAlias) return null;
  if (SCALES[nameOrAlias]) return SCALES[nameOrAlias];
  const hit = Object.values(SCALES).find((s) => (s.aliases || []).includes(nameOrAlias));
  return hit || null;
}

const SCALE_NAMES = Object.keys(SCALES);

const MODULE_ID_TO_CATALOG_MODULE = {
  ortopedica: "Ortopedia",
  orthopedics: "Ortopedia",
  neurologica: "Neurofuncional",
  neuro: "Neurofuncional",
  cardiorespiratoria: "Cardiorrespiratória",
  cardio: "Cardiorrespiratória",
  geriatria: "Geriatria",
  pediatria: "Pediatria",
  oncologia: "Oncologia",
  reumatologia: "Reumatologia",
  uroginecologia: "Uroginecologia",
  dermatofuncional: "Dermatofuncional",
  esportiva: "Esportiva",
};

const UNIVERSAL_SCALE_KEYS = new Set([
  "Numeric Pain Rating Scale (NPRS)",
  "Global Rating of Change (GRC)",
  "Patient Global Impression of Change (PGIC)",
  "Patient-Specific Functional Scale (PSFS)",
]);

export function filterScaleNamesByContext({ scaleNames = SCALE_NAMES, moduleId = null, clinicalContext = "" } = {}) {
  const catalog = buildScalesCatalog();
  const moduleByKey = new Map(catalog.items.map((it) => [it.key, it.module]));
  const targetModule = moduleId ? MODULE_ID_TO_CATALOG_MODULE[String(moduleId).toLowerCase()] || null : null;
  const ctx = String(clinicalContext || "").toLowerCase();

  const hasMsContext = /esclerose\s*m[úu]ltipla|desmielinizante|\bmsfc\b|\bedss\b/i.test(ctx);
  const hasRheumContext = /artrite|reumat|espondil|l[úu]pus|fibromialgia|\bhaq\b/i.test(ctx);
  const hasStrokeContext = /\bavc\b|\bave\b|hemiparesia|hemiplegia|acidente vascular/i.test(ctx);

  return scaleNames.filter((name) => {
    const scaleModule = moduleByKey.get(name) || "Ortopedia";
    const upper = name.toUpperCase();

    // EDSS somente com contexto explícito de Esclerose Múltipla / doença desmielinizante
    if (/\bEDSS\b|EXPANDED DISABILITY STATUS/i.test(upper) && !hasMsContext) {
      return false;
    }

    // HAQ somente em contexto reumatológico (nunca em AVC/Neuro geral)
    if (/\bHAQ\b|HEALTH ASSESSMENT QUESTIONNAIRE/i.test(upper)) {
      if (targetModule && targetModule !== "Reumatologia" && !hasRheumContext) return false;
      if (hasStrokeContext && !hasRheumContext) return false;
    }

    if (!targetModule) return true;
    if (scaleModule === targetModule) return true;
    if (UNIVERSAL_SCALE_KEYS.has(name)) return true;
    return false;
  });
}

export default function ScalePickerDropdown({
  value,
  onSelect,
  placeholder = "Selecionar escala…",
  accent = "var(--green)",
  moduleId = null,
  clinicalContext = "",
  style,
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 767px)").matches
      : false
  );
  const [openUpward, setOpenUpward] = useState(false);
  const rootRef = useRef(null);
  const sheetRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else mq.addListener?.(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else mq.removeListener?.(onChange);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    if (isMobile) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = prevOverflow;
      };
    }
    const onDoc = (e) => {
      if (
        rootRef.current &&
        !rootRef.current.contains(e.target) &&
        (!sheetRef.current || !sheetRef.current.contains(e.target))
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDoc);
    };
  }, [open, isMobile]);

  const handleToggle = () => {
    if (!open && !isMobile && rootRef.current && typeof window !== "undefined") {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setOpenUpward(spaceBelow < 340 && spaceAbove > spaceBelow);
    }
    setOpen((o) => !o);
  };

  const contextNames = useMemo(
    () => filterScaleNamesByContext({ scaleNames: SCALE_NAMES, moduleId, clinicalContext }),
    [moduleId, clinicalContext]
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return contextNames;
    return contextNames.filter((name) => {
      const s = SCALES[name];
      const hay = `${name} ${(s?.aliases || []).join(" ")} ${s?.shortName || ""}`.toLowerCase();
      return hay.includes(query);
    });
  }, [q, contextNames]);

  const selected = value ? resolveScale(value) : null;

  const pickerBody = (
    <>
      <div style={{ padding: isMobile ? "10px 12px" : 8, borderBottom: `1px solid ${C.border}`, background: C.card, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 10, padding: "0 10px" }}>
          <Search size={15} strokeWidth={1.75} style={{ color: C.textMuted, flexShrink: 0 }} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar escala ou questionário…"
            aria-label="Buscar escala"
            style={{
              width: "100%",
              border: "none",
              outline: "none",
              background: "transparent",
              color: C.text,
              fontSize: isMobile ? 16 : 13,
              lineHeight: 1.25,
              padding: isMobile ? "11px 0" : "9px 0",
              fontFamily: F,
            }}
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="Limpar busca"
              style={{ background: "transparent", border: "none", color: C.textMuted, cursor: "pointer", padding: 4, display: "flex", alignItems: "center" }}
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
      <div style={{ overflowY: "auto", WebkitOverflowScrolling: "touch", flex: 1, minHeight: 0, padding: isMobile ? "6px 8px 20px" : 6 }}>
        {filtered.length === 0 && (
          <div style={{ padding: "18px 12px", fontSize: 13, color: C.textMuted, textAlign: "center" }}>Nenhuma escala encontrada.</div>
        )}
        {filtered.map((name) => {
          const s = SCALES[name];
          const active = value && (value === name || (s?.aliases || []).includes(value));
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                onSelect(name);
                setOpen(false);
                setQ("");
              }}
              style={{
                width: "100%",
                minHeight: isMobile ? 46 : 38,
                textAlign: "left",
                background: active ? C.greenBg : "transparent",
                border: "none",
                borderRadius: 8,
                padding: isMobile ? "11px 12px" : "10px 12px",
                cursor: "pointer",
                fontFamily: F,
                display: "flex",
                alignItems: "baseline",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: active ? C.green : C.text, whiteSpace: "nowrap", flexShrink: 0, lineHeight: 1.25 }}>
                {s?.shortName || name}
              </span>
              <span style={{ fontSize: 12, color: C.textSub, lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {name}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );

  const mobileSheet = open && isMobile ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selecionar escala"
      data-testid="scale-picker-mobile-sheet"
      onClick={() => setOpen(false)}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9998,
        background: "rgba(0,0,0,0.62)",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        fontFamily: F,
      }}
    >
      <div
        ref={sheetRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 540,
          height: "82dvh",
          maxHeight: "88dvh",
          background: C.card,
          borderTop: `1px solid ${C.border}`,
          borderRadius: "18px 18px 0 0",
          boxShadow: "0 -12px 32px rgba(0,0,0,0.35)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px 10px", borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: C.text }}>Selecionar escala</div>
            <div style={{ fontSize: 11, color: C.textMuted }}>{filtered.length} disponíveis</div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar seletor de escalas"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: C.cardAlt,
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              color: C.text,
              fontSize: 12,
              fontWeight: 700,
              padding: "7px 12px",
              cursor: "pointer",
              fontFamily: F,
            }}
          >
            <X size={14} strokeWidth={2} />
            <span>Fechar</span>
          </button>
        </div>
        {pickerBody}
      </div>
    </div>
  ) : null;

  return (
    <div ref={rootRef} style={{ position: "relative", width: "100%", fontFamily: F, ...style }}>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        style={{
          width: "100%",
          boxSizing: "border-box",
          background: C.surface,
          border: `1px solid ${open ? accent : C.border}`,
          borderRadius: 8,
          color: selected ? C.text : C.textMuted,
          fontSize: 13,
          lineHeight: 1.25,
          padding: "9px 12px",
          cursor: "pointer",
          fontFamily: F,
          display: "flex",
          alignItems: "center",
          gap: 8,
          textAlign: "left",
        }}
      >
        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {selected ? (
            <>
              <strong style={{ fontWeight: 700, color: C.text }}>{selected.shortName}</strong>
              <span style={{ color: C.textSub, fontSize: 12 }}> · {selected.name || value}</span>
            </>
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown size={14} strokeWidth={1.75} style={{ color: C.textMuted, flexShrink: 0, transition: "transform 0.15s", transform: open ? "rotate(180deg)" : "none" }} />
      </button>

      {open && !isMobile && (
        <div
          style={{
            position: "absolute",
            ...(openUpward ? { bottom: "calc(100% + 6px)" } : { top: "calc(100% + 6px)" }),
            left: 0,
            right: 0,
            zIndex: 120,
            background: C.card,
            border: `1px solid ${C.border}`,
            borderRadius: 10,
            boxShadow: "var(--shadow-hover)",
            overflow: "hidden",
            maxHeight: 320,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {pickerBody}
        </div>
      )}

      {mobileSheet && (typeof document !== "undefined" && document.body ? createPortal(mobileSheet, document.body) : mobileSheet)}
    </div>
  );
}
