import { useState } from "react";
import { PlanCard } from "../components";
import { PLANS, PLAN_ORDER, AI_LIMITS } from "../data/plans";
import { useSubscription } from "../hooks/useSubscription";
import { getActiveModules, getComingSoonModules } from "../core/modules/moduleRegistry";

const C = {
  bg:          "var(--bg)",
  surface:     "var(--surface)",
  card:        "var(--card)",
  border:      "var(--border)",
  green:       "var(--green)",
  greenBg:     "var(--greenBg)",
  text:        "var(--text)",
  textSub:     "var(--textSub)",
  textMuted:   "var(--textMuted)",
  amber:       "var(--amber)",
  amberBg:     "var(--amberBg)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const ghostBtn = (extra={}) => ({ background:"transparent", color:C.green, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });

export default function Plans({ onNavigate }) {
  const { sub, plan: currentPlan, setPlan, trialStatus } = useSubscription();
  const [annual, setAnnual] = useState(sub.billing === "yearly");
  const [justBought, setJustBought] = useState(null);

  const activeModules = getActiveModules();
  const comingSoonModules = getComingSoonModules();

  const handleSelect = (key) => {
    if (key === currentPlan) {
      onNavigate?.("back");
      return;
    }
    setPlan(key, annual ? "yearly" : "monthly");
    setJustBought(key);
    setTimeout(() => onNavigate?.("back"), 600);
  };

  return (
    <div style={{ background:C.bg, minHeight:"100vh", fontFamily:F, color:C.text }}>
      <div style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding:"0 24px", display:"flex", alignItems:"center", justifyContent:"space-between", minHeight:60 }}>
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <button onClick={()=>onNavigate?.("back")} style={ghostBtn({ padding:"6px 10px", fontSize:11 })}>← Voltar</button>
          <span style={{ fontWeight:700, fontSize:14, color:C.textMuted }}>Planos Sasyra Fisioterapia</span>
        </div>
        <span style={{ fontWeight:700, fontSize:14, color:C.text }}>
          ⭐ {PLANS[currentPlan]?.name || currentPlan}
          {trialStatus.isTrial && ` (${trialStatus.evaluationsRemaining}/${trialStatus.maxEvaluations} aval.)`}
        </span>
      </div>

      <div style={{ maxWidth:1240, margin:"0 auto", padding:"32px 16px" }}>
        <div style={{ textAlign:"center", marginBottom:24 }}>
          <h1 style={{ fontSize:24, fontWeight:800, margin:"0 0 6px", color:C.text }}>Planos para Fisioterapeutas</h1>
          <p style={{ fontSize:13, color:C.textMuted, margin:0, lineHeight:1.6 }}>
            Comece grátis e desbloqueie os {activeModules.length} módulos ativos ({activeModules.map(m => m.title.replace("Fisioterapia ", "")).join(" · ")}) conforme sua clínica cresce.
          </p>
        </div>

        <div style={{ display:"flex", justifyContent:"center", marginBottom:28 }}>
          <div style={{ display:"inline-flex", background:C.surface, border:`1px solid ${C.border}`, borderRadius:99, padding:3 }}>
            <button onClick={()=>setAnnual(false)}
              style={{ padding:"7px 18px", borderRadius:99, fontSize:12, fontWeight:700, border:"none", cursor:"pointer", background:!annual?C.green:"transparent", color:!annual?"#061A0C":C.textMuted, fontFamily:F, transition:"all 0.15s" }}>
              Mensal
            </button>
            <button onClick={()=>setAnnual(true)}
              style={{ padding:"7px 18px", borderRadius:99, fontSize:12, fontWeight:700, border:"none", cursor:"pointer", background:annual?C.green:"transparent", color:annual?"#061A0C":C.textMuted, fontFamily:F, transition:"all 0.15s" }}>
              Anual <span style={{ fontSize:10, background:annual?`${C.amber}30`:"transparent", color:annual?C.amber:C.textMuted, borderRadius:4, padding:"1px 5px", marginLeft:4 }}>−20%</span>
            </button>
          </div>
        </div>

        <div style={{ display:"flex", flexWrap:"wrap", gap:14, justifyContent:"center", alignItems:"stretch" }}>
          {PLAN_ORDER.map(key => {
            const plan = PLANS[key];
            if (!plan) return null;
            const isCurrent = key === currentPlan;
            const aiLimit = AI_LIMITS[key] || 0;
            return (
              <div key={key} style={{ flex:1, minWidth:245, position:"relative" }}>
                {justBought === key && (
                  <div style={{ position:"absolute", inset:0, zIndex:10, background:"rgba(0,0,0,0.5)", backdropFilter:"blur(2px)", borderRadius:16, display:"flex", alignItems:"center", justifyContent:"center" }}>
                    <div style={{ fontSize:16, fontWeight:800, color:C.green, fontFamily:F }}>✅ Plano ativado!</div>
                  </div>
                )}
                <PlanCard plan={plan} isAnnual={annual} isCurrent={isCurrent} onSelect={handleSelect} aiLimit={aiLimit} />
              </div>
            );
          })}
        </div>

        {/* Expansão futura "Em breve" (não ativável nesta versão) */}
        <div style={{ marginTop:32, background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, padding:"18px 20px", maxWidth:920, marginLeft:"auto", marginRight:"auto" }}>
          <div style={{ fontSize:11, fontWeight:800, color:C.amber, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:8, textAlign:"center" }}>
            🚀 Expansão Futura Inclusa no Plano All Access (Em breve)
          </div>
          <p style={{ fontSize:12, color:C.textMuted, textAlign:"center", margin:"0 0 12px", lineHeight:1.5 }}>
            Assinantes <strong style={{ color:C.green }}>All Access</strong> receberão automaticamente as próximas especialidades sem custo adicional:
          </p>
          <div style={{ display:"flex", flexWrap:"wrap", gap:8, justifyContent:"center" }}>
            {comingSoonModules.map(mod => (
              <span key={mod.id} style={{ fontSize:11, color:C.textSub, background:C.card, border:`1px solid ${C.border}`, borderRadius:99, padding:"4px 12px", display:"inline-flex", alignItems:"center", gap:6 }}>
                <span>{mod.icon}</span>
                <span>{mod.title}</span>
                <span style={{ fontSize:9, fontWeight:800, color:C.amber, background:C.amberBg, borderRadius:6, padding:"1px 6px" }}>Em breve</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
