import React, { useState, useEffect, useMemo, useCallback, Suspense, startTransition, lazy } from "react";
import { useTranslation } from "react-i18next";
import { useMediaQuery, PaywallModal } from "./components";
import LanguageSwitcher from "./components/LanguageSwitcher";
import { useSubscription } from "./hooks/useSubscription";
import { useSupabasePatients, useSupabaseAssessments, useSupabaseLogs } from "./hooks/useSupabaseData";
import { filterPatientsByModule, MODULE_LABELS } from "./data/moduleAssignment";
import AssignModulesModal from "./components/AssignModulesModal";
import { getModule, getActiveModules, getLazyModuleComponent } from "./core/modules/moduleRegistry";
import LogoSVG from "./components/LogoSVG";

const Agenda = lazy(() => import("./screens/Agenda"));
const Financeiro = lazy(() => import("./screens/Financeiro"));
const Plans = lazy(() => import("./screens/Plans"));
const SubscriptionSettings = lazy(() => import("./screens/SubscriptionSettings"));
const Integrations = lazy(() => import("./screens/Integrations"));
const GlobalDashboard = lazy(() => import("./screens/GlobalDashboard"));

// No longer needed for lazy imports, but kept for Suspense boundary safety
const LazyFallback = () => (
  <div style={{ padding: 40, textAlign: "center", color: "var(--textSub)", fontSize: 13 }}>
    Carregando...
  </div>
);

// ── Design tokens ─────────────────────────────────────────────────────────────
const C = {
  bg:          "var(--bg)",
  surface:     "var(--surface)",
  card:        "var(--card)",
  cardAlt:     "var(--cardAlt)",
  border:      "var(--border)",
  borderLight: "var(--borderLight)",
  green:       "var(--green)",
  greenDim:    "var(--greenDim)",
  greenDeep:   "var(--greenDeep)",
  greenBg:     "var(--greenBg)",
  greenBgHov:  "var(--greenBgHov)",
  amber:       "var(--amber)",
  amberBg:     "var(--amberBg)",
  red:         "var(--red)",
  redBg:       "var(--redBg)",
  blue:        "var(--blue)",
  blueBg:      "var(--blueBg)",
  purple:      "var(--purple)",
  purpleBg:    "var(--purpleBg)",
  text:        "var(--text)",
  textSub:     "var(--textSub)",
  textMuted:   "var(--textMuted)",
  textDim:     "var(--textDim)",
  white:       "var(--white)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

// ── Micro-styles ──────────────────────────────────────────────────────────────
const inp = (extra={}) => ({ width:"100%", boxSizing:"border-box", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:13, padding:"9px 12px", outline:"none", fontFamily:F, ...extra });
const sel = (extra={}) => ({...inp(), cursor:"pointer", ...extra});
const lbl = (extra={}) => ({ display:"block", fontSize:10, fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:C.textMuted, marginBottom:5, ...extra });
const cardStyle = (extra={}) => ({ background:C.card, border:`1px solid ${C.border}`, borderRadius:14, padding:"20px 22px", marginBottom:14, ...extra });
const primaryBtn = (extra={}) => ({ background:C.green, color:"#061A0C", border:"none", borderRadius:8, padding:"10px 20px", fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const ghostBtn = (extra={}) => ({ background:"transparent", color:C.green, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const iconBtn = (active=false, activeColor=C.green, extra={}) => ({ background: active ? `${activeColor}18` : C.surface, border:`1px solid ${active ? activeColor+"50" : C.border}`, color: active ? activeColor : C.textMuted, borderRadius:8, padding:"6px 14px", fontSize:12, fontWeight: active ? 700 : 400, cursor:"pointer", fontFamily:F, transition:"all 0.12s", ...extra });

// ── Login Screen ────────────────────────────────────────────────────────────────
function LoginScreen({ onLogin, theme, onToggleTheme }) {
  const { t } = useTranslation();
  const [nome, setNome] = useState("");
  const [crefito, setCrefito] = useState("");
  const [crefitoError, setCrefitoError] = useState("");

  const registry = {
    label: "CREFITO",
    placeholder: "Ex: 278187-F",
    pattern: /^(\d{4,7})-(F)$/i,
    hint: 'Formato: XXXXXX-F (ex: 278187-F)',
    validate: () => ""
  };

  const validateRegistry = (v) => {
    const trimmed = v.trim();
    if (!trimmed) return "Registro profissional é obrigatório.";
    const match = trimmed.match(registry.pattern);
    if (!match) return `Formato inválido. ${registry.hint}`;
    return registry.validate(match);
  };

  const handleCrefitoChange = (v) => {
    setCrefito(v);
    setCrefitoError(validateRegistry(v));
  };

  const canEnter = nome.trim() && crefito.trim() && !validateRegistry(crefito);

  const handleEnter = () => {
    if (!canEnter) return;
    onLogin({ prof:"fisio", nome: nome.trim(), crefito: crefito.trim() });
  };

  return (
    <div style={{ background:`radial-gradient(ellipse at 50% 0%, ${C.card} 0%, ${C.bg} 70%)`, minHeight:"100vh", fontFamily:F, color:C.text, position:"relative", overflow:"auto" }}>
      <div style={{ position:"sticky", top:0, zIndex:10, display:"flex", justifyContent:"flex-end", alignItems:"center", gap:8, padding:"16px 24px" }}>
        <LanguageSwitcher />
        <button onClick={onToggleTheme} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.textMuted, padding:"7px 12px", fontSize:16, lineHeight:1, cursor:"pointer", fontFamily:F }}>
          {theme === "dark" ? "☀️" : "🌙"}
        </button>
      </div>

      <div style={{ maxWidth:520, margin:"0 auto", padding:"0 24px 60px", textAlign:"center" }}>

        <svg viewBox="0 0 400 70" width="200" height="38" style={{ display:"block", margin:"0 auto 24px" }}>
          <g transform="translate(78,36)">
            <line x1="0" y1="-28" x2="0" y2="28" stroke={C.textDim} strokeWidth="1.5" strokeDasharray="2 5"/>
            <path d="M -20 14 C -10 4,0 0,20 -14" fill="none" stroke={C.green} strokeWidth="5" strokeLinecap="round"/>
            <path d="M -20 -5 C -5 0,5 4,20 15" fill="none" stroke={C.greenDim} strokeWidth="3.5" strokeLinecap="round"/>
            <path d="M -12 24 C -4 13,4 -6,15 -24" fill="none" stroke={C.greenDeep} strokeWidth="3" strokeLinecap="round"/>
            <circle cx="0" cy="0" r="6" fill={C.amber}/>
          </g>
          <text x="200" y="50" fill={C.text} fontSize="32" fontWeight="900" letterSpacing="8" fontFamily={F} textAnchor="middle">SASYRA</text>
        </svg>

        <div style={{ position:"relative", marginBottom:16 }}>
          <div style={{ fontSize:11, fontWeight:600, letterSpacing:3, textTransform:"uppercase", color:C.green, marginBottom:8, opacity:0.8 }}>
            SASYRA — Sistema de Avaliação Científica
          </div>
          <h1 style={{ fontSize:34, fontWeight:900, margin:"0 0 6px", lineHeight:1.15, letterSpacing:"-0.5px" }}>
            <span style={{ background:"linear-gradient(135deg, #4ADE80, #16A34A)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>
              Sua clínica merece<br/>decisões com respaldo científico.
            </span>
          </h1>
          <p style={{ fontSize:15, fontWeight:400, color:C.textSub, lineHeight:1.6, margin:"10px auto 28px", maxWidth:460 }}>
            O SASYRA transforma horas de pesquisa em segundos. Enquanto você avalia,
            o sistema cruza cada achado clínico com as diretrizes internacionais 
            — JOSPT, NICE, Cochrane — e entrega um plano de tratamento hierarquizado 
            por nível de evidência, com referência e ano da publicação.
          </p>
          <div style={{ display:"flex", justifyContent:"center", gap:10, flexWrap:"wrap", marginBottom:24 }}>
            {["JOSPT · Nível A", "NICE · Guideline 2024", "Cochrane · Revisão Sistemática", "PubMed · Atualizado"].map((s,i) => (
              <span key={i} style={{ fontSize:9, fontWeight:700, letterSpacing:"0.3px", color:C.green, background:`${C.green}14`, padding:"4px 10px", borderRadius:20, border:`1px solid ${C.green}25` }}>
                {s}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:28 }}>
          {[
            { icon:"⚡", value:"15 min", label:"Avaliação completa", sub:"O que levava 90 min" },
            { icon:"📋", value:"1 clique", label:"Relatório completo", sub:"CIF + evidências + evolução" },
            { icon:"📈", value:"+R$ 35", label:"Valor agregado", sub:"por sessão atendida" },
            { icon:"🏆", value:"50+", label:"Clínicas parceiras", sub:"em todo o Brasil" },
          ].map((p,i) => (
            <div key={i}
              style={{
                background:`${C.card}80`, border:`1px solid ${C.border}50`, borderRadius:12,
                padding:"14px 12px", textAlign:"center", backdropFilter:"blur(4px)",
                transition:"transform 0.2s, border-color 0.2s",
                cursor:"default",
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = C.green; e.currentTarget.style.transform = "translateY(-2px)" }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = `${C.border}50`; e.currentTarget.style.transform = "none" }}>
              <div style={{ fontSize:20, marginBottom:2 }}>{p.icon}</div>
              <div style={{ fontSize:20, fontWeight:900, color:C.green, lineHeight:1.1, marginBottom:1 }}>{p.value}</div>
              <div style={{ fontSize:12, fontWeight:700, color:C.text, marginBottom:2 }}>{p.label}</div>
              <div style={{ fontSize:11, fontWeight:500, color:C.textSub, lineHeight:1.3 }}>{p.sub}</div>
            </div>
          ))}
        </div>

        <div style={{ background:`linear-gradient(135deg, #0D9E5C14, ${C.card})`, border:`1px solid ${C.green}40`, borderRadius:16, padding:"20px 20px", marginBottom:28, position:"relative", overflow:"hidden" }}>
          <div style={{ position:"absolute", top:"-40%", right:"-10%", width:180, height:180, borderRadius:"50%", background:`${C.green}08`, pointerEvents:"none" }} />
          <div style={{ position:"relative", zIndex:1 }}>
            <div style={{ display:"flex", alignItems:"baseline", justifyContent:"center", gap:4, marginBottom:4 }}>
              <span style={{ fontSize:13, color:C.textMuted, fontWeight:500 }}>Trial Gratuito · planos a partir de</span>
              <span style={{ fontSize:34, fontWeight:900, color:C.green, letterSpacing:"-1px" }}>R$ 69,90</span>
              <span style={{ fontSize:13, color:C.textDim, fontWeight:400 }}>/mês</span>
            </div>
            <div style={{ display:"flex", justifyContent:"center", gap:12, flexWrap:"wrap", marginTop:8 }}>
              {["✅ 7 dias ou 5 avaliações IA grátis", "💳 Sem cartão", "🚫 Sem fidelidade"].map((tag,i) => (
                <span key={i} style={{ fontSize:11, color:C.textSub, fontWeight:500 }}>{tag}</span>
              ))}
            </div>
            <div style={{ marginTop:10, padding:"8px 14px", background:`${C.amber}14`, borderRadius:8, border:`1px solid ${C.amber}25`, display:"inline-block", marginLeft:"auto", marginRight:"auto" }}>
              <span style={{ fontSize:11, fontWeight:700, color:C.amber }}>
                ⚡ Se paga em 1 única sessão
              </span>
            </div>
          </div>
        </div>

        <div style={{ maxWidth:360, margin:"0 auto" }}>
          <div style={{ textAlign:"left", marginBottom:12 }}>
            <span style={lbl()}>{t("auth.nameLabel")}</span>
            <input type="text" value={nome} onChange={e => setNome(e.target.value)} placeholder={t("auth.namePlaceholder")}
              style={inp({ padding:"11px 14px", fontSize:14 })} />
          </div>
          <div style={{ textAlign:"left", marginBottom:18 }}>
            <span style={lbl()}>{registry.label} <span style={{ color:C.green, fontWeight:700 }}>*</span></span>
            <input type="text" value={crefito} onChange={e => handleCrefitoChange(e.target.value)} placeholder={registry.placeholder}
              style={{ ...inp({ padding:"11px 14px", fontSize:14 }), borderColor: crefito && crefitoError ? "var(--red)" : undefined }} />
            {registry.hint && !crefitoError && <span style={{ color:C.textDim, fontSize:11, marginTop:4, display:"block" }}>{registry.hint}</span>}
            {crefito && crefitoError && <span style={{ color:"var(--red)", fontSize:11, marginTop:4, display:"block" }}>{crefitoError}</span>}
          </div>
          <button onClick={handleEnter} disabled={!canEnter}
            style={{
              ...primaryBtn(),
              width:"100%", justifyContent:"center", padding:"14px", fontSize:15, fontWeight:800,
              opacity: !canEnter ? 0.4 : 1,
              cursor: !canEnter ? "not-allowed" : "pointer"
            }}>
            {t("app.enter")}
          </button>
          <p style={{ color:C.textDim, fontSize:11, marginTop:14, lineHeight:1.5 }}>
            {t("app.disclaimer")}
          </p>
        </div>
      </div>
    </div>
  );
}

const PROF_LABELS = { fisio:"Fisioterapeuta" };

function ModuleSelector({ user, onSelect, onLogout, theme, onToggleTheme }) {
  const { t } = useTranslation();
  const [selectedModule, setSelectedModule] = useState(() => {
    if (user.prof === "fisio") return "fisioterapia";
    if (user.prof === "to") return "terapiaOcupacional";
    if (user.prof === "educFisico") return "educacaoFisica";
    if (user.prof === "nutricionista") return "nutricao";
    if (user.prof === "pediatria") return "pediatria";
    if (user.prof === "crossfit") return "crossfit";
    if (user.prof === "neurofuncional") return "neuro";
    return null;
  });
  return (
    <div style={{ background:`radial-gradient(ellipse at 50% 0%, ${C.card} 0%, ${C.bg} 70%)`, minHeight:"100vh", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", fontFamily:F, padding:24, position:"relative" }}>
      <div style={{ maxWidth:500, width:"100%", textAlign:"center" }}>
        <div style={{ position:"absolute", top:20, right:20, display:"flex", alignItems:"center", gap:8 }}>
          <LanguageSwitcher />
          <button onClick={onToggleTheme} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.textMuted, padding:"7px 12px", fontSize:16, lineHeight:1, cursor:"pointer", fontFamily:F, transition:"all 0.2s" }}>
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
        </div>
        <div style={{ marginBottom:8 }}>
          <svg viewBox="0 0 400 70" width="280" height="54" style={{ display:"block", margin:"0 auto" }}>
            <g transform="translate(78,36)">
              <line x1="0" y1="-28" x2="0" y2="28" stroke={C.textDim} strokeWidth="1.5" strokeDasharray="2 5"/>
              <path d="M -20 14 C -10 4,0 0,20 -14" fill="none" stroke={C.green} strokeWidth="5" strokeLinecap="round"/>
              <path d="M -20 -5 C -5 0,5 4,20 15" fill="none" stroke={C.greenDim} strokeWidth="3.5" strokeLinecap="round"/>
              <path d="M -12 24 C -4 13,4 -6,15 -24" fill="none" stroke={C.greenDeep} strokeWidth="3" strokeLinecap="round"/>
              <circle cx="0" cy="0" r="6" fill={C.amber}/>
            </g>
            <text x="200" y="50" fill={C.text} fontSize="32" fontWeight="900" letterSpacing="8" fontFamily={F} textAnchor="middle">SASYRA</text>
          </svg>
        </div>
        <div style={{ marginBottom:28 }}>
          <div style={{ fontSize:20, fontWeight:800, color:C.text, marginBottom:4 }}>{t("modules.greeting", { name: user.nome })}</div>
          <div style={{ fontSize:13, color:C.textMuted }}>{PROF_LABELS[user.prof] || user.prof}{user.crefito ? ` · ${user.crefito}` : ""}</div>
        </div>
        <p style={{ color:C.textMuted, fontSize:14, marginBottom:24, lineHeight:1.6 }}>{t("modules.title")}:</p>
        {[
          { id:"fisioterapia", icon:"🦵", title:t("modules.fisioterapia"), desc:"Avaliação ortopédica, escalas funcionais, CIF, diário de evolução e prescrição baseada em evidências", color:C.green },
          { id:"terapiaOcupacional", icon:"🤲", title:t("modules.terapiaOcupacional"), desc:"Avaliação de AVDs/AIVDs, COPM, MIF, função manual, cognição e reabilitação baseada em evidências", color:C.purple },
          { id:"educacaoFisica", icon:"🏋️", title:t("modules.educacaoFisica"), desc:"Avaliação física (Pollock, VO₂máx, 1RM), prescrição automatizada de treino e periodização baseada no ACSM", color:C.blue },
          { id:"nutricao", icon:"🥗", title:t("modules.nutricao"), desc:"Avaliação antropométrica, BIA, recordatório alimentar, gasto energético, exames bioquímicos e plano alimentar baseado em evidências", color:C.amber },
          { id:"pediatria", icon:"👶", title:t("modules.pediatria"), desc:"Fisioterapia pediátrica: desenvolvimento motor, escalas GMFCS/AIMS/M-CHAT, marcos motores e plano terapêutico infantil", color:C.blue },
          { id:"crossfit", icon:"💪", title:t("modules.crossfit"), desc:"Treinamento e performance: WODs, benchmarks, 1RM olímpico, RPE, periodização e prevenção de lesões em atletas", color:C.amber },
          { id:"neuro", icon:"🧠", title:t("modules.neuro"), desc:"Reabilitação neurológica: escalas (MAS, BBS, MIF), avaliação de marcha, tônus, coordenação e treino funcional", color:C.purple },
        ].map(m => (
          <button key={m.id} onClick={() => setSelectedModule(m.id)}
            style={{
              width:"100%", display:"flex", alignItems:"center", gap:16, textAlign:"left", padding:"18px 20px", marginBottom:12,
              background: selectedModule === m.id ? `${m.color}18` : C.card,
              border: selectedModule === m.id ? `2px solid ${m.color}70` : `1px solid ${C.border}`,
              borderRadius:14, cursor:"pointer", fontFamily:F, color:C.text, transition:"all 0.12s",
            }}>
            <div style={{ fontSize:28, flexShrink:0 }}>{m.icon}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:16, fontWeight:700, color: selectedModule === m.id ? m.color : C.text, marginBottom:3 }}>{m.title}</div>
              <div style={{ fontSize:12, color:C.textMuted, lineHeight:1.5 }}>{m.desc}</div>
            </div>
            {selectedModule === m.id && <span style={{ fontSize:18, color:m.color }}>✓</span>}
          </button>
        ))}
        <div style={{ display:"flex", gap:10, marginTop:8 }}>
          <button onClick={onLogout} style={{ ...ghostBtn(), flex:1, justifyContent:"center", padding:"12px" }}>{t("modules.logout")}</button>
          <button onClick={() => selectedModule && onSelect(selectedModule)} disabled={!selectedModule}
            style={{ ...primaryBtn({ flex:1, justifyContent:"center", padding:"12px", fontSize:14, opacity: !selectedModule ? 0.4 : 1, cursor: !selectedModule ? "not-allowed" : "pointer" }) }}>
            {t("modules.accessModule")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Patient List ──────────────────────────────────────────────────────────────
function PatientList({ patients, onSelect, onAdd, onLogout, onAgenda, onViewChange, user, assessmentHistory, onDelete, onDashboard, plan, theme, onToggleTheme, noHeader, onUpdatePatientById }) {
  const { t } = useTranslation();
  const [showClinicasUpsell, setShowClinicasUpsell] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ nome:"", dataNasc:"", sexo:"", profissao:"", convenio:"", telefone:"", peso:"", altura:"" });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const isMobile = useMediaQuery("(max-width:767px)");
  const filteredPatients = useMemo(() =>
    patients.filter(p => {
      const am = p.assignedModules;
      if (!am || am.length === 0) return true;
      return am.includes("ortopedica");
    }),
    [patients]
  );

  const redFlagCount = useMemo(() => {
    const map = {};
    const latest = {};
    (assessmentHistory||[]).forEach(a => {
      const pid = a.patientId;
      const ts = a.id || 0;
      if (!latest[pid] || ts > latest[pid].ts) {
        latest[pid] = { ts, count: a.selectedRedFlags?.length || 0 };
      }
    });
    Object.keys(latest).forEach(pid => { map[pid] = latest[pid].count; });
    return map;
  }, [assessmentHistory]);

  const handleAdd = () => {
    if (!f.nome.trim()) return;
    onAdd({ ...f, id:Date.now(), data:new Date().toISOString().slice(0,10), assignedModules: ["ortopedica"] });
    setF({ nome:"", dataNasc:"", sexo:"", profissao:"", convenio:"", telefone:"", peso:"", altura:"" });
    setShowForm(false);
  };

  const modalOverlay = {
    position:"fixed", top:0, left:0, right:0, bottom:0, background:"rgba(0,0,0,0.6)",
    display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000,
  };

  return (
    <div style={{ background:`radial-gradient(ellipse at 50% 0%, ${C.card} 0%, ${C.bg} 70%)`, minHeight:"100vh", fontFamily:F, color:C.text, padding:isMobile?12:24 }}>
      <div style={{ maxWidth:680, margin:"0 auto" }}>
        {!noHeader && (
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:28 }}>
          <LogoSVG C={C} F={F}/>
          <div style={{ display:"flex", gap:8 }}>
              <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                <LanguageSwitcher styles={{ alignSelf:"center" }} />
                <button onClick={onToggleTheme} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.textMuted, padding:"5px 8px", fontSize:14, lineHeight:1, cursor:"pointer", fontFamily:F, transition:"all 0.2s" }}>
                  {theme === "dark" ? "☀️" : "🌙"}
                </button>
              </div>
              <button onClick={onAgenda} style={ghostBtn({ fontSize:12 })}>📅 Agenda</button>
              <button onClick={() => onViewChange?.("financeiro")} style={ghostBtn({ fontSize:12 })}>💰 Financeiro</button>
              <button onClick={() => onViewChange?.("integrations")} style={ghostBtn({ fontSize:12 })}>🔗 Integrações</button>
              <button onClick={onLogout} style={ghostBtn({ fontSize:12 })}>{t("modules.logout")}</button>
            </div>
          </div>
        )}

        <div style={{ marginBottom:28 }}>
          <div style={{ fontSize:22, fontWeight:800, color:C.text, marginBottom:2 }}>Olá, {user.nome}</div>
          <div style={{ fontSize:13, color:C.textMuted }}>{PROF_LABELS[user.prof] || user.prof}{user.crefito ? ` · CREFITO ${user.crefito}` : ""}</div>
        </div>

        {(plan === "start" || plan === "evidencia") && showClinicasUpsell && (
          <div style={{ background:"linear-gradient(135deg, #1a2e1a 0%, #0F1F0F 100%)", border:`1px solid ${C.green}40`, borderRadius:14, padding:"16px 20px", marginBottom:20, position:"relative" }}>
            <button onClick={() => setShowClinicasUpsell(false)} style={{ position:"absolute", top:8, right:10, background:"transparent", border:"none", color:C.textMuted, cursor:"pointer", fontSize:16, lineHeight:1 }}>×</button>
            <div style={{ display:"flex", gap:14, alignItems:"center", flexWrap:"wrap" }}>
              <div style={{ fontSize:28 }}>🏥</div>
              <div style={{ flex:1, minWidth:200 }}>
                <div style={{ fontSize:14, fontWeight:800, color:C.green, marginBottom:4 }}>Migre para Clínicas & Equipes</div>
                <div style={{ fontSize:12, color:C.textSub, lineHeight:1.5 }}>
                  Até <strong style={{ color:C.text }}>3 CREFITOs</strong> inclusos · Financeiro consolidado por profissional · Margem de <strong style={{ color:C.green }}>90%</strong> por assinante · Profissionais extras por apenas <strong style={{ color:C.text }}>R$ 9,90/mês</strong>
                </div>
              </div>
              <button onClick={() => onViewChange?.("plans")} style={{ background:C.green, color:"#061A0C", border:"none", borderRadius:8, padding:"8px 18px", fontSize:12, fontWeight:800, cursor:"pointer", fontFamily:F, whiteSpace:"nowrap" }}>Ver Planos →</button>
            </div>
          </div>
        )}

        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
          <span style={{ fontSize:15, fontWeight:700, color:C.text }}>Pacientes {filteredPatients.length > 0 && <span style={{ color:C.textMuted, fontWeight:400, fontSize:13 }}>({filteredPatients.length})</span>}</span>
          <button onClick={() => setShowForm(!showForm)} style={primaryBtn({ padding:"9px 18px", fontSize:13 })}>
            {showForm ? "Cancelar" : "+ Novo Paciente"}
          </button>
        </div>

        {showForm && (
          <div style={{ ...cardStyle(), marginBottom:16, border:`1px solid ${C.green}50` }}>
            <div style={{ display:"grid", gridTemplateColumns:isMobile?"1fr":"1fr 1fr", gap:"12px 16px", marginBottom:14 }}>
              {[
                {k:"nome",l:t("patient.nameLabel"),pl:"Nome do paciente"},
                {k:"dataNasc",l:t("patient.birthLabel"),pl:"",type:"date"},
                {k:"sexo",l:t("patient.sexLabel"),type:"select",opts:["","Feminino","Masculino","Outro"]},
                {k:"profissao",l:t("patient.professionLabel"),pl:"Profissão"},
                {k:"convenio",l:t("patient.insuranceLabel"),type:"select",opts:["","Particular","Unimed","Bradesco Saúde","Amil","SulAmérica","Hapvida","NotreDame","IPSEMG","SUS / NASF","Outro"]},
                {k:"telefone",l:t("patient.phoneLabel"),pl:"(99) 99999-9999"},
                {k:"peso",l:t("patient.weightLabel"),pl:"kg"},
                {k:"altura",l:t("patient.heightLabel"),pl:"cm"},
              ].map(({k,l,pl,type,opts}) => (
                <div key={k}>
                  <span style={lbl()}>{l}</span>
                  {opts ? (
                    <select value={f[k]} onChange={e => setF(p=>({...p,[k]:e.target.value}))} style={sel()}>
                      {opts.map(o => <option key={o} value={o}>{o||"Selecionar…"}</option>)}
                    </select>
                  ) : (
                    <input type={type||"text"} value={f[k]} placeholder={pl||""} onChange={e => setF(p=>({...p,[k]:e.target.value}))} style={inp()} />
                  )}
                </div>
              ))}
            </div>
            <button onClick={handleAdd} disabled={!f.nome.trim()} style={{...primaryBtn({width:"100%",justifyContent:"center",padding:"11px",fontSize:14}),opacity:f.nome.trim()?1:0.4,cursor:f.nome.trim()?"pointer":"not-allowed"}}>Cadastrar Paciente</button>
          </div>
        )}

        {filteredPatients.length === 0 && !showForm && (
          <div style={{ ...cardStyle(), textAlign:"center", padding:"48px 24px" }}>
            <div style={{ fontSize:40, marginBottom:12 }}>🩺</div>
            <div style={{ fontSize:16, fontWeight:700, color:C.text, marginBottom:6 }}>Nenhum paciente encontrado</div>
            <div style={{ fontSize:13, color:C.textMuted, marginBottom:18 }}>{patients.length > 0 ? "Nenhum paciente atribuído a este módulo. Use o botão 👥 abaixo para atribuir." : 'Clique em "+ Novo Paciente" para começar'}</div>
          </div>
        )}

        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {patients.length > 0 && filteredPatients.length < patients.length && (
            <div style={{ fontSize:11, color:C.textMuted, textAlign:"center", padding:"6px 0" }}>
              {patients.length - filteredPatients.length} paciente(s) não atribuído(s) a este módulo.
              <button onClick={() => setAssignTarget({})} style={{ background:"transparent", border:"none", color:C.green, cursor:"pointer", fontFamily:F, fontSize:11, fontWeight:700, marginLeft:4, textDecoration:"underline" }}>
                Atribuir paciente
              </button>
            </div>
          )}
          {[...filteredPatients].reverse().map(p => {
            const pid = p.id || p.nome;
            const count = redFlagCount[pid] || 0;
            return (
              <div key={p.id} style={{ display:"flex", gap:8, alignItems:"stretch" }}>
                <button onClick={() => onSelect(p)} style={{
                  flex:1, background:C.card, border:`1px solid ${count ? "var(--red)" : C.border}`, borderRadius:12, padding:"16px 18px", cursor:"pointer",
                  textAlign:"left", fontFamily:F, color:C.text, display:"flex", alignItems:"center", gap:14, width:"100%",
                  transition:"all 0.12s", borderLeft: count ? `4px solid var(--red)` : `1px solid ${C.border}`
                }}>
                  <div style={{ width:40, height:40, background: count ? "var(--redBg)" : C.greenBg, border:`1px solid ${count ? "var(--red)" : C.green}40`, borderRadius:"50%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, fontWeight:800, color: count ? "var(--red)" : C.green, flexShrink:0, position:"relative" }}>
                    {count ? "🚩" : p.nome[0]?.toUpperCase()}
                  </div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:14, color:C.text, marginBottom:2, display:"flex", alignItems:"center", gap:6 }}>
                      {p.nome}
                      {p.hasExpress && <span style={{ fontSize:10, color:"#b45309", background:"#fef3c7", borderRadius:6, padding:"2px 7px", border:"1px solid #f59e0b", whiteSpace:"nowrap", fontWeight:700, letterSpacing:"0.03em" }}>⚡ Atendimento Express · Evolução Pendente</span>}
                      {count > 0 && <span style={{ fontSize:11, color:"#c00", background:"#fee", borderRadius:6, padding:"2px 6px", border:"1px solid #fcc", whiteSpace:"nowrap" }}>{'🚩'.repeat(count)}</span>}
                    </div>
                    <div style={{ fontSize:11, color:C.textMuted, display:"flex", gap:8, flexWrap:"wrap" }}>
                      {p.sexo && <span>{p.sexo}</span>}
                      {p.dataNasc && <span>Nasc: {p.dataNasc}</span>}
                      {p.profissao && <span>{p.profissao}</span>}
                      {p.convenio && <span>{p.convenio}</span>}
                    </div>
                    <div style={{ fontSize:10, color:C.textDim, display:"flex", gap:4, flexWrap:"wrap", marginTop:4 }}>
                      {(p.assignedModules || ["ortopedica"]).map(mid => (
                        <span key={mid} style={{ background:`${C.greenBg}`, border:`1px solid ${C.green}40`, borderRadius:4, padding:"1px 6px", fontSize:9, color:C.green }}>
                          {MODULE_LABELS[mid] || mid}
                        </span>
                      ))}
                    </div>
                  </div>
                  <span style={{ color:C.green, fontSize:16 }}>→</span>
                </button>
                <button onClick={() => setAssignTarget(p)}
                  style={{ background:"transparent", border:`1px solid ${C.border}`, borderRadius:12, cursor:"pointer", width:48, display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, color:C.textDim, fontFamily:F, flexShrink:0, transition:"all 0.12s" }}
                  title="Atribuir a módulos">👥</button>
                <button onClick={() => setDeleteTarget(p)}
                  style={{ background:"transparent", border:`1px solid ${C.border}`, borderRadius:12, cursor:"pointer", width:48, display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, color:C.textDim, fontFamily:F, flexShrink:0, transition:"all 0.12s" }}
                  title="Excluir paciente">🗑</button>
                <button onClick={() => onDashboard?.(p)}
                  style={{ background:"transparent", border:`1px solid ${C.border}`, borderRadius:12, cursor:"pointer", width:48, display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, color:C.textDim, fontFamily:F, flexShrink:0, transition:"all 0.12s" }}
                  title="Dashboard">📊</button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal de exclusão */}
      {deleteTarget && (
        <div style={modalOverlay} onClick={() => setDeleteTarget(null)}>
          <div onClick={e => e.stopPropagation()} style={{
            background:"var(--surface)", border:"1px solid var(--red)", borderRadius:16, padding:"24px 28px",
            maxWidth:420, width:"90%", textAlign:"center", fontFamily:F,
          }}>
            <div style={{ fontSize:40, marginBottom:12 }}>⚠️</div>
            <div style={{ fontSize:16, fontWeight:800, color:"var(--red)", marginBottom:8 }}>Excluir paciente</div>
            <div style={{ fontSize:13, color:"var(--textSub)", marginBottom:4, lineHeight:1.6 }}>
              Tem certeza que deseja excluir permanentemente o paciente?
            </div>
            <div style={{ fontSize:15, fontWeight:700, color:"var(--text)", marginBottom:16, padding:"8px 12px", background:"var(--card)", borderRadius:8, border:"1px solid var(--border)" }}>
              {deleteTarget.nome}
            </div>
            <div style={{ fontSize:11, color:"var(--textDim)", marginBottom:18, lineHeight:1.5 }}>
              Esta ação removerá todos os dados associados: avaliações, evoluções e relatórios. Esta operação <strong style={{color:"var(--red)"}}>não pode ser desfeita</strong>.
            </div>
            <div style={{ display:"flex", gap:10, justifyContent:"center" }}>
              <button onClick={() => setDeleteTarget(null)}
                style={{ background:"transparent", border:"1px solid var(--border)", borderRadius:10, padding:"10px 24px", fontSize:13, fontWeight:700, color:"var(--textSub)", cursor:"pointer", fontFamily:F }}>
                Cancelar
              </button>
              <button onClick={() => { onDelete(deleteTarget); setDeleteTarget(null); }}
                style={{ background:"var(--red)", border:"none", borderRadius:10, padding:"10px 24px", fontSize:13, fontWeight:800, color:"#fff", cursor:"pointer", fontFamily:F }}>
                Sim, desejo excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {assignTarget && (
        <AssignModulesModal
          patient={assignTarget}
          assignedModules={assignTarget.assignedModules || []}
          onSave={(selected) => {
            const pid = assignTarget.id || assignTarget.nome;
            if (onUpdatePatientById) {
              onUpdatePatientById(pid, { assignedModules: selected });
            }
            setAssignTarget(null);
          }}
          onClose={() => setAssignTarget(null)}
        />
      )}
    </div>
  );
}

// ── Fisioterapia Module Picker (Trio Ativo de Lançamento + Trava no 3º Módulo) ──
function FisioSubModulePicker({
  user, onSelect, onLogout, theme, onToggleTheme,
  unlockedModules = [], maxModules = 2, isAllAccess = false, onUpgrade, trialStatus,
}) {
  const { t } = useTranslation();
  const activeModules = getActiveModules();

  const renderModuleCard = (s) => {
    const unlocked = isAllAccess || unlockedModules.includes(s.id);
    const locked = !unlocked && unlockedModules.length >= maxModules;
    return (
      <button key={s.id} onClick={() => onSelect(s.id)}
        style={{
          width:"100%", display:"flex", alignItems:"center", gap:16, textAlign:"left", padding:"16px 18px", marginBottom:10,
          background: C.card,
          border: locked ? `1px solid ${C.amber}40` : unlocked ? `1px solid ${C.green}45` : `1px solid ${C.border}`,
          borderRadius:14, cursor:"pointer", fontFamily:F, color:C.text, transition:"all 0.12s",
        }}>
        <div style={{ fontSize:26, flexShrink:0 }}>{s.icon}</div>
        <div style={{ flex:1 }}>
          <div style={{ fontSize:15, fontWeight:700, color: s.color, marginBottom:3, display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
            <span>{s.title}</span>
            {unlocked && !isAllAccess && (
              <span style={{ fontSize:10, fontWeight:700, color:C.green, background:C.greenBg, borderRadius:6, padding:"1px 7px" }}>✓ Ativo</span>
            )}
            {locked && (
              <span style={{ fontSize:10, fontWeight:700, color:C.amber, background:C.amberBg, borderRadius:6, padding:"1px 7px" }}>🔒 {maxModules === 1 ? "Combo 2 / All Access" : "All Access"}</span>
            )}
          </div>
          <div style={{ fontSize:12, color:C.textMuted, lineHeight:1.45 }}>{s.desc}</div>
        </div>
        <span style={{ fontSize:18, color: locked ? C.amber : s.color }}>{locked ? "🔒" : "→"}</span>
      </button>
    );
  };

  return (
    <div style={{ background:`radial-gradient(ellipse at 50% 0%, ${C.card} 0%, ${C.bg} 70%)`, minHeight:"100vh", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", fontFamily:F, padding:24, position:"relative" }}>
      <div style={{ maxWidth:580, width:"100%", textAlign:"center" }}>
        <div style={{ position:"absolute", top:20, right:20, display:"flex", alignItems:"center", gap:8 }}>
          <button onClick={onToggleTheme} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.textMuted, padding:"7px 12px", fontSize:16, lineHeight:1, cursor:"pointer", fontFamily:F }}>
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
        </div>
        <div style={{ marginBottom:8 }}>
          <svg viewBox="0 0 400 70" width="280" height="54" style={{ display:"block", margin:"0 auto" }}>
            <g transform="translate(78,36)">
              <line x1="0" y1="-28" x2="0" y2="28" stroke={C.textDim} strokeWidth="1.5" strokeDasharray="2 5"/>
              <path d="M -20 14 C -10 4,0 0,20 -14" fill="none" stroke={C.green} strokeWidth="5" strokeLinecap="round"/>
              <path d="M -20 -5 C -5 0,5 4,20 15" fill="none" stroke={C.greenDim} strokeWidth="3.5" strokeLinecap="round"/>
              <path d="M -12 24 C -4 13,4 -6,15 -24" fill="none" stroke={C.greenDeep} strokeWidth="3" strokeLinecap="round"/>
              <circle cx="0" cy="0" r="6" fill={C.amber}/>
            </g>
            <text x="200" y="50" fill={C.text} fontSize="32" fontWeight="900" letterSpacing="8" fontFamily={F} textAnchor="middle">SASYRA</text>
          </svg>
        </div>
        <div style={{ marginBottom:18 }}>
          <div style={{ fontSize:20, fontWeight:800, color:C.text, marginBottom:4 }}>{t("modules.greeting", { name: user.nome })}</div>
          <div style={{ fontSize:13, color:C.textMuted }}>Fisioterapia Baseada em Evidências · {user.crefito ? `${user.crefito}` : "Prontuário Modular"}</div>
        </div>

        {trialStatus?.isTrial && (
          <div style={{ marginBottom:10, background:`${C.amber}12`, border:`1px solid ${C.amber}40`, borderRadius:10, padding:"10px 14px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, flexWrap:"wrap", textAlign:"left" }}>
            <div style={{ fontSize:12, color:C.text }}>
              ⏳ <strong>Trial Gratuito:</strong> {trialStatus.evaluationsRemaining} de {trialStatus.maxEvaluations} avaliações IA restantes · {trialStatus.daysRemaining} {trialStatus.daysRemaining === 1 ? "dia" : "dias"}
            </div>
            {onUpgrade && (
              <button onClick={onUpgrade} style={{ ...primaryBtn({ padding:"5px 12px", fontSize:11 }) }}>
                💳 Assinar Plano
              </button>
            )}
          </div>
        )}

        <div style={{ marginBottom:20, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"10px 14px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, flexWrap:"wrap", textAlign:"left" }}>
          <div style={{ fontSize:12, color: isAllAccess ? C.green : C.textSub }}>
            {isAllAccess
              ? "✨ Plano All Access ativo — os 3 módulos de Fisioterapia + futuras atualizações"
              : `🧩 ${unlockedModules.length} de ${maxModules} módulo(s) ativos no seu plano (3º módulo requer All Access)`}
          </div>
          {!isAllAccess && onUpgrade && (
            <button onClick={onUpgrade} style={{ ...ghostBtn({ padding:"5px 10px", fontSize:11 }) }}>
              🚀 Ver Planos
            </button>
          )}
        </div>

        <p style={{ color:C.textMuted, fontSize:12, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", textAlign:"left", marginBottom:10 }}>
          Fisioterapia Clínica — Módulos Ativos (3)
        </p>
        {activeModules.map(renderModuleCard)}

        <div style={{ marginTop:14, background:`${C.surface}80`, border:`1px dashed ${C.border}`, borderRadius:10, padding:"10px 14px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, flexWrap:"wrap", textAlign:"left" }}>
          <span style={{ fontSize:11, color:C.textMuted }}>
            ⏳ Expansão futura (Pediatria, Educação Física, Nutrição e mais) inclusa no plano <strong>All Access</strong> — Em breve.
          </span>
          {onUpgrade && (
            <button onClick={onUpgrade} style={{ background:"transparent", border:"none", color:C.green, fontSize:11, fontWeight:700, cursor:"pointer", fontFamily:F, padding:0 }}>
              Ver planos →
            </button>
          )}
        </div>

        <div style={{ marginTop:16 }}>
          <button onClick={onLogout} style={{ ...ghostBtn({ fontSize:12 }), color:C.textDim }}>{t("modules.logout")}</button>
        </div>
      </div>
    </div>
  );
}

function SubModuleLayout({ title, onBack, theme, onToggleTheme, onAgenda, onFinanceiro, children }) {
  return (
    <div style={{ background:`radial-gradient(ellipse at 50% 0%, ${C.card} 0%, ${C.bg} 70%)`, minHeight:"100vh", fontFamily:F, color:C.text, position:"relative" }}>
      <div style={{ position:"fixed", top:0, left:0, right:0, zIndex:100, display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 20px", background:C.bg, borderBottom:`1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background:"transparent", border:`1px solid ${C.border}`, borderRadius:8, color:C.text, padding:"6px 14px", fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:F, display:"flex", alignItems:"center", gap:6 }}>
          ← {title}
        </button>
        <div style={{ display:"flex", alignItems:"center", gap:6 }}>
          {onAgenda && <button onClick={onAgenda} style={ghostBtn({ fontSize:12 })}>📅 Agenda</button>}
          {onFinanceiro && <button onClick={onFinanceiro} style={ghostBtn({ fontSize:12 })}>💰 Financeiro</button>}
          <button onClick={onToggleTheme} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.textMuted, padding:"5px 8px", fontSize:14, lineHeight:1, cursor:"pointer", fontFamily:F }}>
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
        </div>
      </div>
      <div style={{ paddingTop:60 }}>
        {children}
      </div>
    </div>
  );
}

// ── App ───────────────────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props){super(props);this.state={hasError:false}}
  static getDerivedStateFromError(){return{hasError:true}}
  componentDidCatch(e,info){console.error("SASYRA Error:",e,info)}
  render(){return this.state.hasError?<div style={{padding:40,textAlign:"center",fontFamily:"system-ui",color:"#4ADE80",background:"#0E141B",minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:16}}><span style={{fontSize:48}}>🔧</span><h1 style={{fontSize:18,fontWeight:800,margin:0}}>Algo deu errado</h1><p style={{fontSize:13,color:"#5E7A96",margin:0}}>O SASYRA encontrou um erro inesperado. Os dados estão salvos no seu navegador.</p><button onClick={()=>{this.setState({hasError:false});window.location.reload()}} style={{background:"#4ADE80",color:"#0E141B",border:"none",borderRadius:8,padding:"10px 24px",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"system-ui"}}>↻ Recarregar</button></div>:this.props.children}
}

export default function Sasyra() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("sasyra_auth_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [theme, setTheme] = useState(() => localStorage.getItem("sasyra_theme") || "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("sasyra_theme", theme);
  }, [theme]);

  const userId = user?.id || user?.nome;
  const { patients: supabasePatients, setPatients: setSupabasePatients } = useSupabasePatients(userId);
  const { assessments: supabaseAssessments, setAssessments: setSupabaseAssessments } = useSupabaseAssessments(userId);
  const { logs: supabaseLogs, setLogs: setSupabaseLogs } = useSupabaseLogs(userId);

  const [patients, setPatients] = useState(() => { try { const d = localStorage.getItem("sasyra_patients"); return d ? JSON.parse(d) : []; } catch { return []; } });
  const [patientView, setPatientViewState] = useState(true);
  const setPatientView = useCallback((v) => {
    startTransition(() => setPatientViewState(v));
  }, []);
  const [tab, setTab] = useState("avaliacao");
  const [regiao, setRegiao] = useState("Centro-Oeste");
  const [assessmentHistory, setAssessmentHistory] = useState(() => { try { const d = localStorage.getItem("sasyra_assessments"); return d ? JSON.parse(d) : []; } catch { return []; } });
  const [logs, setLogs] = useState(() => { try { const d = localStorage.getItem("sasyra_logs"); return d ? JSON.parse(d) : []; } catch { return []; } });
  const [appView, setAppViewState] = useState("patients");
  const setAppView = useCallback((v) => {
    startTransition(() => setAppViewState(v));
  }, []);
  const [module, setModuleState] = useState(() => {
    const saved = localStorage.getItem("sasyra_module");
    return saved === "fisioterapia" || !saved ? "fisioterapia" : saved;
  });
  const setModule = useCallback((v) => {
    startTransition(() => setModuleState(v));
  }, []);
  const [subModule, setSubModuleState] = useState(null);
  const setSubModule = useCallback((v) => {
    startTransition(() => setSubModuleState(v));
  }, []);

  // Sync Supabase data when hooks finish loading (replaces localStorage on first Supabase load)
  useEffect(() => {
    if (supabasePatients.length > 0) setPatients(supabasePatients);
  }, [supabasePatients]);
  useEffect(() => {
    if (supabaseAssessments.length > 0) setAssessmentHistory(supabaseAssessments);
  }, [supabaseAssessments]);
  useEffect(() => {
    if (supabaseLogs.length > 0) setLogs(supabaseLogs);
  }, [supabaseLogs]);

  // Patient
  const [pt, setPt] = useState({ nome:"", dataNasc:"", sexo:"", lateralidade:"", estadoCivil:"", profissao:"", convenio:"", sessoesAuth:"", telefone:"", peso:"", altura:"", data:new Date().toISOString().slice(0,10) });
  const up = (k,v) => setPt(p=>({...p,[k]:v}));

  const selectPatient = (p) => {
    setPt(prev => ({ ...prev, ...p }));
    if (p.hasExpress) {
      setShowExpressModal(true);
    }
    setPatientView(false);
  };

  const completeExpressEvaluation = () => {
    setShowExpressModal(false);
    setPatientView(false);
    setPatients(ps => ps.map(x => (x.id || x.nome) === (pt.id || pt.nome) ? { ...x, hasExpress: false } : x));
  };

  const addPatient = (p) => {
    if (!canAddPatient(patients.length)) {
      setPaywallFeature({ name:"Gestão de Pacientes", desc:"Você atingiu o limite de pacientes ativos do plano atual. Faça upgrade para cadastrar pacientes ilimitados." });
      setPaywallOpen(true);
      return;
    }
    setPatients(ps => [...ps, { assignedModules: [], ...p }]);
  };

  const updatePatientById = (id, updates) =>
    setPatients(ps => ps.map(p =>
      (p.id || p.nome) === id ? { ...p, ...updates } : p
    ));

  const deletePatient = (p) => {
    const pid = p.id || p.nome;
    setPatients(ps => ps.filter(x => (x.id || x.nome) !== pid));
    setAssessmentHistory(prev => prev.filter(a => a.patientId !== pid));
    setLogs(l => l.filter(x => x.patientId !== pid));
  };

  const handleLogin = (userObj) => {
    setUser(userObj);
    try { localStorage.setItem("sasyra_auth_user", JSON.stringify(userObj)); } catch {}
    const m = "fisioterapia";
    localStorage.setItem("sasyra_module", m);
    setModule(m);
    setSubModule(null);
    setPatientView(false);
  };

  const handleLogout = () => {
    try { localStorage.removeItem("sasyra_auth_user"); } catch {}
    setUser(null);
    setModule(null);
    setPatientView(true);
    setPatients([]);
    setAssessmentHistory([]);
    setAppView("patients");
  };

  const navigateToPatientFromAgenda = useCallback((patient, targetTab) => {
    setPt(prev => ({ ...prev, ...patient }));
    setPatientView(false);
    setTab(targetTab || "avaliacao");
    setAppView("patients");
  }, []);

  const goToDashboard = useCallback((p) => {
    setPt(p);
    setAppView("globalDashboard");
  }, []);

  // Modo Express
  const [isExpress, setIsExpress] = useState(false);
  const [showExpressModal, setShowExpressModal] = useState(false);

  // ── Subscription / Paywall ────────────────────────────────────────────────
  const {
    canAddPatient, canUseFeature, plan, label: planLabel, setPlan, sub,
    useAI, buyAndUseAI, aiRemaining, aiLimit, hasExpansion, purchaseAIExpansion,
    unlockedModules, maxModules, isAllAccess, canAccessModule, activateModule,
    trialStatus, canExportFullReport,
  } = useSubscription();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallMode, setPaywallMode] = useState("ai");
  const [paywallFeature, setPaywallFeature] = useState({ name:"", desc:"" });

  const tryFeature = useCallback((feature, name, desc) => {
    if (canUseFeature(feature)) return true;
    setPaywallMode("ai");
    setPaywallFeature({ name, desc });
    setPaywallOpen(true);
    return false;
  }, [canUseFeature]);

  const handlePaywallExport = useCallback(() => {
    setPaywallMode("report");
    setPaywallFeature({
      name: "Exportação de Relatório Completo",
      desc: "No Trial Gratuito você testa todas as avaliações e IA. Faça upgrade para um plano pago (a partir de R$ 69,90/mês) para imprimir e exportar relatórios clínicos completos.",
    });
    setPaywallOpen(true);
  }, []);

  const handleSelectSubModule = useCallback((sm) => {
    const mod = getModule(sm);
    const decision = activateModule(sm);
    if (!decision.allowed) {
      setPaywallMode("module");
      setPaywallFeature({
        name: mod?.title || sm,
        desc: decision.message,
      });
      setPaywallOpen(true);
      return;
    }
    setSubModule(sm);
    setPatientView(mod?.hasPatientList || false);
  }, [activateModule, setSubModule, setPatientView]);

  // ── localStorage + Supabase sync ──────────────────────────────────────────
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem("sasyra_patients", JSON.stringify(patients)); } catch {} }, 500); return () => clearTimeout(t); }, [patients]);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem("sasyra_assessments", JSON.stringify(assessmentHistory)); } catch {} }, 500); return () => clearTimeout(t); }, [assessmentHistory]);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem("sasyra_logs", JSON.stringify(logs)); } catch {} }, 500); return () => clearTimeout(t); }, [logs]);

  const isMobile = useMediaQuery("(max-width:767px)");

  // ── Express Assessment (from PatientList triage) ─────────────────────────
  const saveExpressAssessment = (expressData) => {
    if (!pt.id && !pt.nome) return;
    const pid = pt.id || pt.nome;
    const vs = expressData.vitalSigns;
    if (vs?.spo2 || vs?.glucose || vs?.heartRate || vs?.bpSystolic) {
      setLogs(l => [{
        id:Date.now() + 1, patientId: pid,
        data: new Date().toISOString().slice(0,10),
        eva: null, procedimentos: [], resposta: "", evolucao: "",
        metas: "", escalas: "", escalaData: null,
        pa: vs.bpSystolic && vs.bpDiastolic ? `${vs.bpSystolic}/${vs.bpDiastolic}` : "",
        spo2: vs.spo2 || "", glucose: vs.glucose || "", heartRate: vs.heartRate || "",
        isExpressVital: true,
      }, ...l]);
    }
    setAssessmentHistory(prev => [...prev, {
      id:Date.now(), date:new Date().toISOString().slice(0,10), patientId:pid,
      queixa: expressData.queixa, localDor: expressData.localDor, regiao: expressData.regiao,
      vitalSigns: expressData.vitalSigns, redFlags: expressData.redFlags,
      impressaoClinica: expressData.impressaoClinica,
      autoCIF: expressData.autoCIF, recommendedScales: expressData.recommendedScales,
      honorario: expressData.honorario,
      isExpress: true, status: "Incompleto/Triagem",
    }]);
    setPatients(ps => ps.map(p =>
      (p.id || p.nome) === pid ? { ...p, hasExpress: true, expressDate: new Date().toISOString().slice(0,10) } : p
    ));
    setIsExpress(false);
    setPatientView(true);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  if (!user) return <LoginScreen onLogin={handleLogin} theme={theme} onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")} />;

  // ── Module picker (com trava no 3º módulo para All Access) ──
  if (module === "fisioterapia" && !subModule) {
    if (appView === "plans") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Plans onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    return (
      <>
        <FisioSubModulePicker
          user={user}
          theme={theme}
          onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")}
          unlockedModules={unlockedModules}
          maxModules={maxModules}
          isAllAccess={isAllAccess}
          trialStatus={trialStatus}
          onUpgrade={() => setAppView("plans")}
          onSelect={handleSelectSubModule}
          onLogout={handleLogout}
        />
        <PaywallModal
          open={paywallOpen}
          mode={paywallMode}
          onClose={() => setPaywallOpen(false)}
          featureName={paywallFeature.name}
          featureDesc={paywallFeature.desc}
          onUpgrade={() => { setPaywallOpen(false); setAppView("plans"); }}
        />
      </>
    );
  }

  // ── Módulos plug-and-play (data-driven via moduleRegistry + lazy loading) ──
  if (module === "fisioterapia" && subModule && subModule !== "ortopedica") {
    // Global views must be checked BEFORE sub-module rendering, or navigation gets stuck
    if (appView === "plans") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Plans onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    if (appView === "subscription") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><SubscriptionSettings onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    if (appView === "agenda") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Agenda patients={patients} onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={(v) => setAppView(v)} /></Suspense></ErrorBoundary>;
    if (appView === "financeiro") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Financeiro onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={(v) => setAppView(v)} /></Suspense></ErrorBoundary>;
    if (appView === "integrations") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Integrations onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    const mod = getModule(subModule);
    const Comp = getLazyModuleComponent(subModule);
    if (mod && !canAccessModule(subModule)) {
      return (
        <ErrorBoundary>
          <PaywallModal
            open={true}
            mode="module"
            onClose={() => setSubModule(null)}
            featureName={mod.title}
            featureDesc={`Você atingiu o limite de ${maxModules} módulos do seu plano. Faça upgrade para o plano All Access para desbloquear todas as especialidades.`}
            onUpgrade={() => setAppView("plans")}
          />
        </ErrorBoundary>
      );
    }
    if (mod && Comp) {
      const filteredPatients = filterPatientsByModule(patients, subModule);
      return (
        <ErrorBoundary>
          <SubModuleLayout title={mod.title} onBack={() => setSubModule(null)} theme={theme} onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")} onAgenda={() => setAppView("agenda")} onFinanceiro={() => setAppView("financeiro")}>
            <Suspense fallback={<LazyFallback />}>
              <Comp key={subModule}
                students={filteredPatients}
                allPatients={patients}
                currentModuleId={subModule}
                student={pt}
                onSelectStudent={selectPatient}
                onAddStudent={addPatient}
                onUpdateStudent={up}
                onDeleteStudent={deletePatient}
                onUpdateStudentById={updatePatientById}
                plan={plan}
                onUpgrade={() => { setAppView("plans"); }}
                canUseFeature={canUseFeature}
                tryFeature={tryFeature}
                aiRemaining={aiRemaining}
                aiLimit={aiLimit}
                hasExpansion={hasExpansion}
                purchaseAIExpansion={purchaseAIExpansion}
                onAgenda={() => setAppView("agenda")}
                onFinanceiro={() => setAppView("financeiro")}
                onSubscription={() => setAppView("subscription")}
                planLabel={planLabel}
                canExportFullReport={canExportFullReport}
                onPaywallExport={handlePaywallExport}
              />
            </Suspense>
          </SubModuleLayout>
        </ErrorBoundary>
      );
    }
  }

  if (appView === "agenda") return (
    <ErrorBoundary><Suspense fallback={<LazyFallback />}>
      <Agenda patients={patients} onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={(v) => setAppView(v)} />
    </Suspense></ErrorBoundary>
  );
  if (appView === "financeiro") return (
    <ErrorBoundary><Suspense fallback={<LazyFallback />}>
      <Financeiro onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={(v) => setAppView(v)} />
    </Suspense></ErrorBoundary>
  );
  if (appView === "plans") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Plans onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
  if (appView === "subscription") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><SubscriptionSettings onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
  if (appView === "integrations") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Integrations onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
  if (appView === "globalDashboard") return (
    <ErrorBoundary><Suspense fallback={<LazyFallback />}>
      <GlobalDashboard patient={pt} onBack={() => { setAppView("patients"); setPatientView(true); }} canExportFullReport={canExportFullReport} onPaywallExport={handlePaywallExport} />
    </Suspense></ErrorBoundary>
  );
  if (patientView) {
    const content = (
      <ErrorBoundary key="patientView">
        <PatientList patients={patients} onSelect={selectPatient} onAdd={addPatient} onLogout={handleLogout} onAgenda={() => setAppView("agenda")} onViewChange={(v) => setAppView(v)} user={user} assessmentHistory={assessmentHistory} onDelete={deletePatient} onDashboard={goToDashboard} plan={plan} theme={theme} onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")} noHeader={subModule === "ortopedica"} onUpdatePatientById={updatePatientById} />
        <PaywallModal open={paywallOpen} mode={paywallMode} onClose={() => setPaywallOpen(false)}
          featureName={paywallFeature.name} featureDesc={paywallFeature.desc}
          onUpgrade={() => { setPaywallOpen(false); setAppView("plans"); }} />
        {renderExpressModal()}
      </ErrorBoundary>
    );
    if (subModule === "ortopedica") {
      const mod = getModule("ortopedica");
      return <ErrorBoundary key="ortopedica"><SubModuleLayout title={mod?.title || "Fisioterapia Ortopédica"} onBack={() => setSubModule(null)} theme={theme} onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")} onAgenda={() => setAppView("agenda")} onFinanceiro={() => setAppView("financeiro")}>{content}</SubModuleLayout></ErrorBoundary>;
    }
    return content;
  }

  // Paywall modal (renders on top of assessment view)
  const paywallModal = (
    <PaywallModal open={paywallOpen} mode={paywallMode} onClose={() => setPaywallOpen(false)}
      featureName={paywallFeature.name} featureDesc={paywallFeature.desc}
      onUpgrade={() => { setPaywallOpen(false); setAppView("plans"); }} />
  );

  // Express modal render function (function declaration for hoisting)
  function renderExpressModal() { return showExpressModal ? (
    <div style={{ position:"fixed", top:0,left:0,right:0,bottom:0, background:"rgba(0,0,0,0.6)", display:"flex",alignItems:"center",justifyContent:"center", zIndex:1000 }}>
      <div style={{ background:"var(--surface)", border:`1px solid ${C.amber}50`, borderRadius:16, padding:"24px 28px", maxWidth:460, width:"90%", textAlign:"center", fontFamily:F }}>
        <div style={{ fontSize:36, marginBottom:10 }}>⚡</div>
        <div style={{ fontSize:16, fontWeight:800, color:C.amber, marginBottom:8 }}>Atendimento Express Detectado</div>
        <div style={{ fontSize:13, color:"var(--textSub)", lineHeight:1.6, marginBottom:18 }}>
          Este paciente possui uma avaliação <strong>Express</strong> recente.
          Deseja realizar a <strong>Evolução Completa</strong> e preencher os dados omitidos?
        </div>
        <div style={{ display:"flex", gap:10, justifyContent:"center" }}>
          <button onClick={() => { setShowExpressModal(false); }}
            style={{ background:"transparent", border:"1px solid var(--border)", borderRadius:10, padding:"10px 20px", fontSize:13, fontWeight:700, color:"var(--textSub)", cursor:"pointer", fontFamily:F }}>
            Não, manter como Express
          </button>
          <button onClick={completeExpressEvaluation}
            style={{ background:C.amber, border:"none", borderRadius:10, padding:"10px 20px", fontSize:13, fontWeight:800, color:"#061A0C", cursor:"pointer", fontFamily:F }}>
            Sim, realizar Evolução Completa
          </button>
        </div>
      </div>
    </div>
  ) : null; }

  const OrthopedicsComp = getLazyModuleComponent("ortopedica");
  return (
    <ErrorBoundary>
      <Suspense fallback={<LazyFallback />}>
        {OrthopedicsComp && (
          <OrthopedicsComp
            user={user}
            pt={pt}
            up={up}
            regiao={regiao}
            setRegiao={setRegiao}
            tab={tab}
            setTab={setTab}
            assessmentHistory={assessmentHistory}
            setAssessmentHistory={setAssessmentHistory}
            logs={logs}
            setLogs={setLogs}
            isExpress={isExpress}
            setIsExpress={setIsExpress}
            saveExpressAssessment={saveExpressAssessment}
            plan={plan}
            planLabel={planLabel}
            canUseFeature={canUseFeature}
            tryFeature={tryFeature}
            onUpgrade={() => setAppView("plans")}
            useAI={useAI}
            buyAndUseAI={buyAndUseAI}
            aiRemaining={aiRemaining}
            aiLimit={aiLimit}
            hasExpansion={hasExpansion}
            purchaseAIExpansion={purchaseAIExpansion}
            canExportFullReport={canExportFullReport}
            onPaywallExport={handlePaywallExport}
            onBackToPatients={() => setPatientView(true)}
            onOpenAgenda={() => setAppView("agenda")}
            onOpenFinanceiro={() => setAppView("financeiro")}
            onOpenSubscription={() => setAppView("subscription")}
            paywallModal={paywallModal}
            expressModal={renderExpressModal()}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}
