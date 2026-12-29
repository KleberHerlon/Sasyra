import { useMemo, useState } from "react";
import { Search, BookOpen, X, CheckCircle2, AlertTriangle, ExternalLink } from "lucide-react";
import { buildScalesCatalog } from "../data/scalesCatalog";

const C = {
  card: "var(--card)",
  surface: "var(--surface)",
  border: "var(--border)",
  borderLight: "var(--borderLight)",
  text: "var(--text)",
  textSub: "var(--textSub)",
  textMuted: "var(--textMuted)",
  green: "var(--green)",
  greenBg: "var(--greenBg)",
  amber: "var(--amber)",
  amberBg: "var(--amberBg)",
  blue: "var(--blue)",
  blueBg: "var(--blueBg)",
};

export default function ScalesLibraryModal({ open, onClose, onSelectScale = null }) {
  const [query, setQuery] = useState("");
  const [moduleFilter, setModuleFilter] = useState("Todos");
  const [statusFilter, setStatusFilter] = useState("Todos");

  const catalog = useMemo(() => buildScalesCatalog(), []);
  const modules = useMemo(() => {
    const set = new Set(catalog.items.map((i) => i.module));
    return ["Todos", ...Array.from(set)];
  }, [catalog]);

  const filtered = useMemo(() => {
    const norm = (v) => String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const q = norm(query).trim();
    return catalog.items.filter((item) => {
      if (moduleFilter !== "Todos" && item.module !== moduleFilter) return false;
      if (statusFilter !== "Todos" && item.validationStatus !== statusFilter) return false;
      if (!q) return true;
      const hay = norm(`${item.key} ${item.shortName} ${item.module} ${item.condition} ${item.aliases.join(" ")}`);
      return hay.includes(q);
    });
  }, [catalog, query, moduleFilter, statusFilter]);

  if (!open) return null;

  const rec = catalog.reconciliation;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Biblioteca de Escalas e Questionários"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1300,
        background: "rgba(15, 23, 42, 0.58)",
        backdropFilter: "blur(4px)",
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
          background: C.card,
          border: `1px solid ${C.border}`,
          borderRadius: 16,
          width: "min(920px, 100%)",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "14px 16px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, flex: 1 }}>
            <BookOpen size={18} strokeWidth={1.85} style={{ color: C.green, flexShrink: 0, marginTop: 2 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: C.text, lineHeight: 1.3 }}>Biblioteca de Escalas e Questionários</div>
              <div style={{ fontSize: 11, color: C.textMuted, lineHeight: 1.4, wordBreak: "break-word" }}>
                Reconciliação: {rec.totalPublicCount} únicas · {rec.itemByItem} item a item · {rec.directNumeric} escore direto · {rec.abbreviatedVariants} abreviadas · {rec.validatedCount} validadas / {rec.notValidatedCount} não validadas
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar biblioteca de escalas"
            style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, width: 34, height: 34, flexShrink: 0, cursor: "pointer", color: C.textMuted, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.borderLight}`, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: C.textMuted }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, sigla, módulo ou condição..."
              aria-label="Buscar escala na biblioteca"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px 10px 8px 32px",
                borderRadius: 8,
                border: `1px solid ${C.border}`,
                background: C.surface,
                color: C.text,
                fontSize: 12.5,
                outline: "none",
              }}
            />
          </div>
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            aria-label="Filtrar por módulo"
            style={{ padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.surface, color: C.text, fontSize: 12, flex: "1 1 130px", maxWidth: "100%" }}
          >
            {modules.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por status de validação"
            style={{ padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.surface, color: C.text, fontSize: 12, flex: "1 1 130px", maxWidth: "100%" }}
          >
            <option value="Todos">Todos os status</option>
            <option value="validado">Somente validadas</option>
            <option value="não validado">Não validadas</option>
          </select>
          <span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>
            {filtered.length} exibida(s)
          </span>
        </div>

        <div style={{ padding: "14px 16px", overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(270px, 100%), 1fr))", gap: 10 }}>
          {filtered.map((item) => {
            const isValid = item.validationStatus === "validado";
            return (
              <div
                key={item.key}
                style={{
                  background: C.surface,
                  border: `1px solid ${C.borderLight}`,
                  borderRadius: 10,
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{item.key}</div>
                    <div style={{ fontSize: 11, color: C.textMuted }}>{item.module} · {item.condition}</div>
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "2px 7px",
                      borderRadius: 999,
                      color: isValid ? C.green : C.amber,
                      background: isValid ? C.greenBg : C.amberBg,
                      border: `1px solid ${(isValid ? C.green : C.amber)}40`,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isValid ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                    {item.validationStatus}
                  </span>
                </div>

                <div style={{ fontSize: 11, color: C.textSub, lineHeight: 1.45 }}>
                  <div><strong>Faixa / Direção:</strong> {item.range} · {item.direction}</div>
                  {item.cutoffs !== "Consultar instrumento" && <div><strong>Cortes:</strong> {item.cutoffs}</div>}
                  <div><strong>PT-BR:</strong> {item.ptBrValidation}</div>
                  <div><strong>Fonte:</strong> {item.source}</div>
                  <div><strong>Licença:</strong> {item.licenseStatus}</div>
                </div>

                {onSelectScale && (
                  <button
                    type="button"
                    onClick={() => onSelectScale(item.key)}
                    style={{
                      marginTop: "auto",
                      background: C.greenBg,
                      color: C.green,
                      border: `1px solid ${C.green}45`,
                      borderRadius: 8,
                      padding: "6px 10px",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                    }}
                  >
                    <ExternalLink size={12} /> Usar na avaliação
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
