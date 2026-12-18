/* eslint-disable react-refresh/only-export-components */
import { useState, useEffect, useRef, useMemo } from "react";
import { Search, ChevronDown } from "lucide-react";
import SCALES from "../scales";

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

export default function ScalePickerDropdown({
  value,
  onSelect,
  placeholder = "Selecionar escala…",
  accent = "var(--green)",
  style,
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return SCALE_NAMES;
    return SCALE_NAMES.filter((name) => {
      const s = SCALES[name];
      const hay = `${name} ${(s?.aliases || []).join(" ")} ${s?.shortName || ""}`.toLowerCase();
      return hay.includes(query);
    });
  }, [q]);

  const selected = value ? resolveScale(value) : null;

  return (
    <div ref={rootRef} style={{ position: "relative", width: "100%", fontFamily: F, ...style }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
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

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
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
          <div style={{ padding: 8, borderBottom: `1px solid ${C.border}`, position: "sticky", top: 0, background: C.card, zIndex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "0 10px" }}>
              <Search size={14} strokeWidth={1.75} style={{ color: C.textMuted, flexShrink: 0 }} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar escala…"
                style={{
                  width: "100%",
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  color: C.text,
                  fontSize: 13,
                  lineHeight: 1.25,
                  padding: "9px 0",
                  fontFamily: F,
                }}
              />
            </div>
          </div>
          <div style={{ overflowY: "auto", padding: 6 }}>
            {filtered.length === 0 && (
              <div style={{ padding: "14px 12px", fontSize: 13, color: C.textMuted, textAlign: "center" }}>Nenhuma escala encontrada.</div>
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
                    textAlign: "left",
                    background: active ? C.greenBg : "transparent",
                    border: "none",
                    borderRadius: 8,
                    padding: "10px 12px",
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
                  <span style={{ fontSize: 12, color: C.textSub, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
