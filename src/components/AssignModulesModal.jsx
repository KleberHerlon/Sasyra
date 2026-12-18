import { useState } from "react";
import { Clock } from "lucide-react";
import { getActiveModules } from "../core/modules/moduleRegistry";
import { ModuleIconBadge } from "./ClinicalIcon";

const C = {
  bg: "var(--bg)",
  surface: "var(--surface)",
  card: "var(--card)",
  border: "var(--border)",
  green: "var(--green)",
  greenBg: "var(--greenBg)",
  text: "var(--text)",
  textSub: "var(--textSub)",
  textMuted: "var(--textMuted)",
  red: "var(--red)",
  amber: "var(--amber)",
  primary: "var(--primary)",
  primaryText: "var(--primaryText)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const modalOverlay = {
  position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
  background: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(4px)",
  display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100,
};

export default function AssignModulesModal({ patient, assignedModules, onSave, onClose }) {
  const activeModules = getActiveModules();
  const activeIds = new Set(activeModules.map(m => m.id));
  const [selected, setSelected] = useState(() =>
    (assignedModules || []).filter(id => activeIds.has(id))
  );

  const toggle = (id) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  return (
    <div style={modalOverlay} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16,
        padding: "24px 28px", maxWidth: 440, width: "90%", fontFamily: F, boxShadow: "var(--shadow-hover)",
      }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: C.text, marginBottom: 4 }}> Atribuir paciente a módulos
        </div>
        <div style={{ fontSize: 13, color: C.textSub, marginBottom: 18 }}> {patient?.nome || "Paciente"} aparecerá apenas nos módulos ativos marcados abaixo:
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}> {activeModules.map(mod => {
            const active = selected.includes(mod.id);
            return (
              <label key={mod.id} style={{
                display: "flex", alignItems: "center", gap: 12, padding: "9px 12px",
                background: active ? C.greenBg : C.card,
                border: `1px solid ${active ? C.primary : C.border}`,
                borderRadius: 10, cursor: "pointer", transition: "all 0.12s",
              }}>
                <input
                  type="checkbox" checked={active}
                  onChange={() => toggle(mod.id)}
                  style={{ accentColor: C.primary, width: 16, height: 16, cursor: "pointer" }}
                />
                <ModuleIconBadge moduleId={mod.id} size={28} />
                <span style={{ fontSize: 13, fontWeight: active ? 600 : 500, color: active ? C.primary : C.text }}> {mod.title}
                </span>
              </label>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "flex-start", gap: 7, fontSize: 11, color: C.textMuted, marginBottom: 18, lineHeight: 1.45 }}>
          <Clock size={14} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>Demais especialidades (Pediatria, Educação Física, Nutrição, etc.) estarão disponíveis em breve no plano All Access.</span>
        </div>

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{
            background: "transparent", border: `1px solid ${C.border}`, borderRadius: 10,
            padding: "10px 18px", fontSize: 13, fontWeight: 600, color: C.textSub,
            cursor: "pointer", fontFamily: F,
          }}> Cancelar
          </button>
          <button onClick={() => onSave(selected)} style={{
            background: C.primary, border: "none", borderRadius: 10, padding: "10px 18px",
            fontSize: 13, fontWeight: 600, color: C.primaryText, cursor: "pointer", fontFamily: F,
          }}> Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
