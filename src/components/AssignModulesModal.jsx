import { useState } from "react";
import { getActiveModules } from "../core/modules/moduleRegistry";

const C = {
  bg:"var(--bg)", surface:"var(--surface)", card:"var(--card)",
  border:"var(--border)", green:"var(--green)", greenBg:"var(--greenBg)",
  text:"var(--text)", textSub:"var(--textSub)", textMuted:"var(--textMuted)",
  red:"var(--red)", amber:"var(--amber)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const modalOverlay = {
  position:"fixed", top:0, left:0, right:0, bottom:0,
  background:"rgba(0,0,0,0.6)", display:"flex",
  alignItems:"center", justifyContent:"center", zIndex:1100,
};

export default function AssignModulesModal({ patient, assignedModules, onSave, onClose }) {
  const activeModules = getActiveModules();
  const activeIds = new Set(activeModules.map(m => m.id));
  const [selected, setSelected] = useState(() =>
    (assignedModules || []).filter(id => activeIds.has(id))
  );

  const toggle = (id) => {
    setSelected(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  return (
    <div style={modalOverlay} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        background:C.surface, border:`1px solid ${C.border}`, borderRadius:16,
        padding:"24px 28px", maxWidth:440, width:"90%", fontFamily:F,
      }}>
        <div style={{ fontSize:16, fontWeight:800, color:C.text, marginBottom:4 }}>
          Atribuir paciente a módulos
        </div>
        <div style={{ fontSize:13, color:C.textSub, marginBottom:18 }}>
          {patient?.nome || "Paciente"} aparecerá apenas nos módulos ativos marcados abaixo:
        </div>

        <div style={{ display:"flex", flexDirection:"column", gap:8, marginBottom:14 }}>
          {activeModules.map(mod => {
            const active = selected.includes(mod.id);
            return (
              <label key={mod.id} style={{
                display:"flex", alignItems:"center", gap:12, padding:"8px 12px",
                background: active ? `${C.green}10` : C.card,
                border:`1px solid ${active ? C.green+"50" : C.border}`,
                borderRadius:10, cursor:"pointer", transition:"all 0.12s",
              }}>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggle(mod.id)}
                  style={{ accentColor:C.green, width:16, height:16, cursor:"pointer" }}
                />
                <span style={{ fontSize:13, fontWeight: active ? 700 : 400, color: active ? C.green : C.text }}>
                  {mod.icon} {mod.title}
                </span>
              </label>
            );
          })}
        </div>

        <div style={{ fontSize:11, color:C.textMuted, marginBottom:16, lineHeight:1.4 }}>
          ⏳ Demais especialidades (Pediatria, Educação Física, Nutrição, etc.) estarão disponíveis em breve no plano All Access.
        </div>

        <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
          <button onClick={onClose} style={{
            background:"transparent", border:`1px solid ${C.border}`, borderRadius:10,
            padding:"10px 20px", fontSize:13, fontWeight:700, color:C.textSub,
            cursor:"pointer", fontFamily:F,
          }}>
            Cancelar
          </button>
          <button onClick={() => onSave(selected)} style={{
            background:C.green, border:"none", borderRadius:10, padding:"10px 20px",
            fontSize:13, fontWeight:800, color:"#061A0C", cursor:"pointer", fontFamily:F,
          }}>
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
