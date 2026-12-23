const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

export const BORG_CR10_OPTIONS = [
  { value: "0", label: "0 — Repouso / Nenhum esforço", short: "Nenhum esforço", color: "#16A34A", bg: "rgba(22, 163, 74, 0.12)" },
  { value: "0.5", label: "0.5 — Muito, muito leve", short: "Muito, muito leve", color: "#16A34A", bg: "rgba(22, 163, 74, 0.12)" },
  { value: "1", label: "1 — Muito leve", short: "Muito leve", color: "#16A34A", bg: "rgba(22, 163, 74, 0.12)" },
  { value: "2", label: "2 — Leve", short: "Leve", color: "#22C55E", bg: "rgba(34, 197, 94, 0.12)" },
  { value: "3", label: "3 — Moderado", short: "Moderado", color: "#CA8A04", bg: "rgba(202, 138, 4, 0.14)" },
  { value: "4", label: "4 — Pouco intenso", short: "Pouco intenso", color: "#CA8A04", bg: "rgba(202, 138, 4, 0.14)" },
  { value: "5", label: "5 — Intenso", short: "Intenso", color: "#EA580C", bg: "rgba(234, 88, 12, 0.14)" },
  { value: "6", label: "6 — Intenso+", short: "Intenso+", color: "#EA580C", bg: "rgba(234, 88, 12, 0.14)" },
  { value: "7", label: "7 — Muito intenso", short: "Muito intenso", color: "#DC2626", bg: "rgba(220, 38, 38, 0.14)" },
  { value: "8", label: "8 — Muito intenso+", short: "Muito intenso+", color: "#DC2626", bg: "rgba(220, 38, 38, 0.14)" },
  { value: "9", label: "9 — Quase máximo", short: "Quase máximo", color: "#B91C1C", bg: "rgba(185, 28, 28, 0.15)" },
  { value: "10", label: "10 — Máximo", short: "Máximo", color: "#991B1B", bg: "rgba(153, 27, 27, 0.16)" },
];

export function normalizeBorgValue(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  const str = String(raw).trim();
  if (BORG_CR10_OPTIONS.some((o) => o.value === str)) return str;
  const cleaned = str.replace(/^borg\s*/i, "").replace(/\/10\s*$/i, "").replace(",", ".").trim();
  if (BORG_CR10_OPTIONS.some((o) => o.value === cleaned)) return cleaned;
  return str;
}

export function getBorgOption(raw) {
  const norm = normalizeBorgValue(raw);
  return BORG_CR10_OPTIONS.find((o) => o.value === norm) || null;
}

export default function BorgSelect({
  value = "",
  onChange,
  label = "",
  placeholder = "Selecionar Borg (0–10)…",
  style = {},
  ariaLabel,
  id,
}) {
  const norm = normalizeBorgValue(value);
  const selected = getBorgOption(norm);
  const isLegacyCustom = Boolean(norm && !selected);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <select
        id={id}
        aria-label={ariaLabel || label || "Escala de Borg (CR10)"}
        value={norm}
        onChange={(e) => onChange?.(e.target.value)}
        style={{
          width: "100%",
          boxSizing: "border-box",
          background: selected ? selected.bg : "var(--surface)",
          border: `1.5px solid ${selected ? selected.color : "var(--border)"}`,
          borderRadius: 8,
          color: selected ? selected.color : "var(--text)",
          fontSize: 12,
          fontWeight: selected ? 700 : 500,
          padding: "7px 10px",
          minHeight: 34,
          outline: "none",
          cursor: "pointer",
          fontFamily: F,
          ...style,
        }}
      >
        <option value="">{placeholder}</option>
        {isLegacyCustom && (
          <option value={norm}>{norm} (registro anterior)</option>
        )}
        {BORG_CR10_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value} style={{ color: opt.color, background: "#ffffff" }}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
