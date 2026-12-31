import React, { useState, useEffect, useMemo, useCallback, Suspense, startTransition, lazy } from "react";
import { sanitizeCrefitoDisplay } from "./core/reports/reportSanitizer";
import { Navigate, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Flag,
  Headphones,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Moon,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Stethoscope,
  Sun,
  Trash2,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useMediaQuery, PaywallModal } from "./components";
import { ModuleActivateConfirmModal, ManageModulesModal } from "./components/ModuleSwapModals";
import LanguageSwitcher from "./components/LanguageSwitcher";
import { useSubscription } from "./hooks/useSubscription";
import { useSupabasePatients, useSupabaseAssessments, useSupabaseLogs } from "./hooks/useSupabaseData";
import { clearCache, fetchAiPresenceMap } from "./data/supabaseService";
import { hasAnySavedAIAnalysis } from "./core/ai/aiService";
import { buildPatientClinicalSummary } from "./core/patient/patientSummary";
import PatientSummaryModal from "./components/PatientSummaryModal";
import { deduplicateLogsForDisplay } from "./core/evolution/logDedup";
import { clearEHRCache } from "./core/ehr/clinicalRecordStore";
import { TRIAL_READ_ONLY_EVENT, isTrialReadOnly, notifyTrialReadOnlyBlocked } from "./core/licensing/trialWriteGuard";
import { supabase } from "./lib/supabase";
import { filterPatientsByModule, MODULE_LABELS, deduplicatePatientsForDisplay, isDemoPatientName } from "./data/moduleAssignment";
import AssignModulesModal from "./components/AssignModulesModal";
import SupportModal from "./components/SupportModal";
import { SITE_COMPANY } from "./config/site";
import { getModule, getActiveModules, getLazyModuleComponent } from "./core/modules/moduleRegistry";
import SasyraLogo from "./components/SasyraLogo";
import InstagramLink from "./components/InstagramLink";
import AppMenu from "./components/AppMenu";
import HelpTips from "./components/HelpTips";
import ClinicalAiFormattedText from "./components/ClinicalAiFormattedText";
import { formatDateBR } from "./core/reports/reportSanitizer";
import { trackActivationEvent, trackLastAccess } from "./data/activationEvents";
import { ModuleIconBadge, formatDisplayName } from "./components/ClinicalIcon";
import { applyTheme, getInitialTheme } from "./utils/theme";
import { normalizeDecimalString, normalizePatientAnthropometrics } from "./utils/numericInput";

const Agenda = lazy(() => import("./screens/Agenda"));
const Financeiro = lazy(() => import("./screens/Financeiro"));
const Plans = lazy(() => import("./screens/Plans"));
const SubscriptionSettings = lazy(() => import("./screens/SubscriptionSettings"));
const Integrations = lazy(() => import("./screens/Integrations"));
const GlobalDashboard = lazy(() => import("./screens/GlobalDashboard"));

const LazyFallback = () => (
  <div style={{ padding: 48, textAlign: "center", color: "var(--textMuted)", fontSize: 13 }}> Carregando módulo clínico...
  </div>
);

// ── Clinical Precision Design Tokens ──────────────────────────────────────────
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
  emerald:     "var(--emerald)",
  emeraldBg:   "var(--emeraldBg)",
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
  primary:     "var(--primary)",
  primaryText: "var(--primaryText)",
};
const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

// ── Micro-styles ──────────────────────────────────────────────────────────────
const inp = (extra = {}) => ({
  width: "100%",
  boxSizing: "border-box",
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 8,
  color: C.text,
  fontSize: 13,
  padding: "9px 12px",
  outline: "none",
  fontFamily: F,
  ...extra,
});
const sel = (extra = {}) => ({ ...inp(), cursor: "pointer", ...extra });
const lbl = (extra = {}) => ({
  display: "block",
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: C.textMuted,
  marginBottom: 5,
  ...extra,
});
const cardStyle = (extra = {}) => ({
  background: C.card,
  border: `1px solid ${C.border}`,
  borderRadius: 14,
  padding: "20px 22px",
  marginBottom: 14,
  boxShadow: "var(--shadow-card)",
  ...extra,
});
const primaryBtn = (extra = {}) => ({
  background: "var(--primary)",
  color: "var(--primaryText)",
  border: "none",
  borderRadius: 9,
  padding: "9px 16px",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: F,
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  transition: "background 0.15s ease",
  ...extra,
});
const ghostBtn = (extra = {}) => ({
  background: C.surface,
  color: C.textSub,
  border: `1px solid ${C.border}`,
  borderRadius: 9,
  padding: "7px 13px",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: F,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  transition: "border-color 0.15s ease, color 0.15s ease",
  ...extra,
});

const PROF_LABELS = { fisio: "Fisioterapeuta" };

// ── Patient List (Ortopedia) ──────────────────────────────────────────────────

function PatientList({
  patients, onSelect, onAdd, onLogout, onAgenda, onViewChange, onSupport,
  user, assessmentHistory, logs = [], cloudAiPresence, onDelete, onDashboard, plan, theme,
  onToggleTheme, noHeader, onUpdatePatientById,
}) {
  const { t } = useTranslation();
  const [showClinicasUpsell, setShowClinicasUpsell] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ nome: "", dataNasc: "", sexo: "", profissao: "", convenio: "", telefone: "", peso: "", altura: "" });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [search, setSearch] = useState("");
  const [aiTarget, setAiTarget] = useState(null);
  const [aiViewing, setAiViewing] = useState("");
  const isMobile = useMediaQuery("(max-width:767px)");

  const aiAnalyses = useMemo(() => {
    const map = {};
    for (const p of patients) {
      const pid = p.id || p.nome;
      if (!pid) continue;
      try {
        const raw = localStorage.getItem(`sasyra_ai_analysis:ortopedica:${pid}`);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const text = typeof parsed === "string" ? parsed : (parsed?.text || "");
        if (text && text !== "Carregando...") map[pid] = text;
      } catch { /* ignore */ }
    }
    return map;
  }, [patients]);

  const openAiAnalysis = (p) => {
    const pid = p.id || p.nome;
    setAiViewing(aiAnalyses[pid] || "");
    setAiTarget(p);
  };

  const [hideDemoPatients, setHideDemoPatients] = useState(() => {
    try { return localStorage.getItem("sasyra_hide_demo_patients") === "1"; } catch { return false; }
  });
  const toggleHideDemoPatients = () => {
    const next = !hideDemoPatients;
    setHideDemoPatients(next);
    try { localStorage.setItem("sasyra_hide_demo_patients", next ? "1" : "0"); } catch { /* ignore */ }
  };

  const demoPatientCount = useMemo(() => {
    return deduplicatePatientsForDisplay(patients).filter((p) => {
      const am = p.assignedModules;
      if (am && am.length > 0 && !am.includes("ortopedica")) return false;
      return isDemoPatientName(p.nome);
    }).length;
  }, [patients]);

  const filteredPatients = useMemo(() => {
      const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const q = norm(search).trim();
      const qDigits = q.replace(/\D/g, "");
      const deduped = deduplicatePatientsForDisplay(patients);
      return deduped.filter(p => {
        const am = p.assignedModules;
        if (am && am.length > 0 && !am.includes("ortopedica")) return false;
        if (hideDemoPatients && isDemoPatientName(p.nome)) return false;
        if (!q) return true;
        const nome = norm(p.nome);
        const tel = String(p.telefone || "").replace(/\D/g, "");
        const nomeMatch = nome.includes(q);
        const telMatch = qDigits.length > 0 && tel.includes(qDigits);
        return nomeMatch || telMatch;
      });
    },
    [patients, search, hideDemoPatients]
  );

  const modulePatientCount = useMemo(() => {
    return patients.filter(p => {
      const am = p.assignedModules;
      if (am && am.length > 0 && !am.includes("ortopedica")) return false;
      return true;
    }).length;
  }, [patients]);

  const redFlagCount = useMemo(() => {
    const map = {};
    const latest = {};
    (assessmentHistory || []).forEach(a => {
      const pid = a.patientId;
      const ts = a.id || 0;
      if (!latest[pid] || ts > latest[pid].ts) {
        latest[pid] = { ts, count: a.selectedRedFlags?.length || 0 };
      }
    });
    Object.keys(latest).forEach(pid => { map[pid] = latest[pid].count; });
    return map;
  }, [assessmentHistory]);

  const [summaryModal, setSummaryModal] = useState({ open: false, summary: null, autoPlay: false });

  const handleAdd = () => {
    const trimmedName = f.nome.trim();
    if (!trimmedName) return;
    const norm = (v) => String(v || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const targetNorm = norm(trimmedName);
    const hasDuplicate = (patients || []).some((p) => !p?.archivedAt && norm(p?.nome) === targetNorm);
    if (hasDuplicate && typeof window !== "undefined" && typeof window.confirm === "function") {
      const ok = window.confirm(`Já existe um paciente cadastrado com o nome "${trimmedName}". Deseja cadastrar mesmo assim (homônimo)?`);
      if (!ok) return;
    }
    const newPatient = {
      ...normalizePatientAnthropometrics(f),
      id: Date.now(),
      data: new Date().toISOString().slice(0, 10),
      assignedModules: ["ortopedica"],
    };
    onAdd(newPatient);
    setF({ nome: "", dataNasc: "", sexo: "", profissao: "", convenio: "", telefone: "", peso: "", altura: "" });
    setShowForm(false);
    onSelect?.(newPatient);
  };

  const modalOverlay = {
    position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15, 23, 42, 0.55)",
    backdropFilter: "blur(4px)",
    display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000,
  };

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text, padding: isMobile ? 14 : 28 }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}> {!noHeader && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, gap: 12, flexWrap: "wrap" }}>
            <SasyraLogo size="sm" />
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <AppMenu
                hasPatient={false}
                theme={theme}
                onNavigate={(v) => { if (v === "patients") { /* já está na lista */ } else if (v === "agenda") { onAgenda?.(); } else if (v === "financeiro") { onViewChange?.("financeiro"); } else if (v === "subscription") { onViewChange?.("subscription"); } }}
                onToggleTheme={onToggleTheme}
                onLogout={onLogout}
                onSupport={onSupport}
                triggerLabel="Menu"
              />
            </div>
          </div>
        )}

        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", color: C.text, marginBottom: 3 }}> {t("dashboard.greeting", { name: formatDisplayName(user) })}
          </div>
          <div style={{ fontSize: 13, color: C.textMuted }}> {PROF_LABELS[user.prof] || user.prof}{sanitizeCrefitoDisplay(user?.crefito) ? ` · ${sanitizeCrefitoDisplay(user.crefito)}` : ""}
          </div>
        </div> {(plan === "start" || plan === "evidencia") && showClinicasUpsell && (
          <div style={{ ...cardStyle({ background: C.cardAlt, borderColor: C.borderLight }), position: "relative" }}>
            <button onClick={() => setShowClinicasUpsell(false)} style={{ position: "absolute", top: 10, right: 12, background: "transparent", border: "none", color: C.textMuted, cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</button>
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: C.greenBg, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Building2 size={20} strokeWidth={1.75} />
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 3 }}>Migre para Clínicas &amp; Equipes</div>
                <div style={{ fontSize: 12, color: C.textSub, lineHeight: 1.5 }}> Até <strong style={{ color: C.text }}>3 CREFITOs</strong> inclusos · Financeiro consolidado por profissional · Profissionais extras a partir de R$ 9,90/mês.
                </div>
              </div>
              <button onClick={() => onViewChange?.("plans")} style={primaryBtn({ fontSize: 12 })}> Ver Planos <ArrowRight size={14} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: C.text }}> Pacientes {filteredPatients.length > 0 && <span style={{ color: C.textMuted, fontWeight: 500, fontSize: 13 }}>({filteredPatients.length})</span>}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {demoPatientCount > 0 && (
              <button
                type="button"
                onClick={toggleHideDemoPatients}
                title={hideDemoPatients ? "Exibir novamente pacientes de demonstração/teste" : "Ocultar pacientes de demonstração/teste sem apagar dados"}
                style={ghostBtn({ fontSize: 12, padding: "8px 12px" })}
              >
                {hideDemoPatients ? `Mostrar ocultos (${demoPatientCount})` : "Ocultar demonstrações"}
              </button>
            )}
            <HelpTips moduleId="default" />
            <button
              onClick={() => {
                if (isTrialReadOnly()) { notifyTrialReadOnlyBlocked(); return; }
                setShowForm(!showForm);
              }}
              disabled={isTrialReadOnly() && !showForm}
              title={isTrialReadOnly() ? "Modo somente leitura — assine um plano para cadastrar novos pacientes" : undefined}
              style={{
                ...primaryBtn({ padding: "9px 16px", fontSize: 13 }),
                ...(isTrialReadOnly() && !showForm ? { opacity: 0.5, cursor: "not-allowed" } : {}),
              }}
            > {!showForm && <Plus size={15} strokeWidth={2} />}
              {showForm ? "Cancelar" : (isTrialReadOnly() ? "Novo Paciente (Somente leitura)" : "Novo Paciente")}
            </button>
          </div>
        </div>
        {!showForm && patients.length > 0 && (
          <div style={{ position: "relative", marginBottom: 16 }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por nome ou telefone…"
              aria-label="Buscar paciente por nome ou telefone"
              style={{ ...inp(), paddingLeft: 36 }}
            />
            <Search size={16} strokeWidth={1.75} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: C.textMuted, pointerEvents: "none" }} />
          </div>
        )}
        {showForm && (
          <div style={{ ...cardStyle(), marginBottom: 16, borderColor: "var(--primary)" }}>
            <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>
              Cadastro rápido: informe o nome (obrigatório) e telefone opcional. Os demais dados podem ser completados na seção recolhida <strong>Identificação do Paciente</strong> dentro da avaliação.
            </div>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "12px 16px", marginBottom: 16 }}> {[
                { k: "nome", l: `${t("patient.nameLabel")} *`, pl: "Nome completo do paciente" },
                { k: "telefone", l: `${t("patient.phoneLabel")} (opcional)`, pl: "(99) 99999-9999" },
              ].map(({ k, l, pl }) => (
                <div key={k}>
                  <span style={lbl()}>{l}</span>
                  <input type="text" value={f[k]} placeholder={pl || ""} onChange={e => setF(p => ({ ...p, [k]: e.target.value }))} style={inp()} />
                </div>
              ))}
            </div>
            <button onClick={handleAdd} disabled={!f.nome.trim()} style={{ ...primaryBtn({ width: "100%", justifyContent: "center", padding: "11px", fontSize: 14 }), opacity: f.nome.trim() ? 1 : 0.45, cursor: f.nome.trim() ? "pointer" : "not-allowed" }}> Cadastrar e Abrir Avaliação
            </button>
          </div>
        )}

        {filteredPatients.length === 0 && !showForm && (
          <div style={{ ...cardStyle(), textAlign: "center", padding: "48px 24px" }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: C.greenBg, color: C.green, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
              <Stethoscope size={24} strokeWidth={1.75} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, marginBottom: 6 }}>Nenhum paciente encontrado</div>
            <div style={{ fontSize: 13, color: C.textMuted }}> {modulePatientCount === 0
                ? (patients.length > 0 ? "Nenhum paciente atribuído a este módulo. Utilize a atribuição abaixo." : 'Clique em "Novo Paciente" para iniciar o prontuário')
                : "Nenhum resultado para o termo buscado."}
            </div>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}> {patients.length > 0 && filteredPatients.length < patients.length && search.trim() === "" && (
            <div style={{ fontSize: 12, color: C.textMuted, textAlign: "center", padding: "6px 0" }}> Pacientes de outros módulos ({patients.length - filteredPatients.length}).
              <button onClick={() => setAssignTarget({})} style={{ background: "transparent", border: "none", color: C.green, cursor: "pointer", fontFamily: F, fontSize: 12, fontWeight: 600, marginLeft: 6, textDecoration: "underline" }}> Atribuir paciente
              </button>
            </div>
          )}
          {[...filteredPatients].reverse().map(p => {
            const pid = p.id || p.nome;
            const count = redFlagCount[pid] || 0;
            return (
              <div key={p.id} style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
                <div style={{
                  flex: 1, background: C.card, border: `1px solid ${count ? C.red : C.border}`,
                  borderRadius: 12, padding: "15px 18px",
                  fontFamily: F, color: C.text, display: "flex", alignItems: "center", gap: 10, width: "100%",
                  boxShadow: "var(--shadow-card)",
                  transition: "border-color 0.15s ease",
                  borderLeft: count ? `4px solid ${C.red}` : `1px solid ${C.border}`,
                }}>
                <button type="button" onClick={() => onSelect(p)} style={{
                  flex: 1, background: "transparent", border: "none", padding: 0, cursor: "pointer",
                  textAlign: "left", fontFamily: F, color: C.text, display: "flex", alignItems: "center", gap: 14, minWidth: 0,
                }}>
                  <div style={{
                    width: 40, height: 40,
                    background: count ? C.redBg : C.greenBg,
                    border: `1px solid ${C.border}`,
                    borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 15, fontWeight: 700, color: count ? C.red : C.green, flexShrink: 0,
                  }}> {count ? <Flag size={17} strokeWidth={1.75} /> : p.nome[0]?.toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 3, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span>{p.nome}</span>
                      {hasAnySavedAIAnalysis("ortopedica", pid, { assessmentHistory, cloudPresence: cloudAiPresence }) && (
                        <span
                          title="Avaliação com IA gerada"
                          aria-label="Avaliação com IA gerada"
                          style={{
                            display: "inline-flex", alignItems: "center", fontSize: 10, fontWeight: 700,
                            color: "#0F766E", background: "rgba(15, 118, 110, 0.1)",
                            border: "1px solid rgba(15, 118, 110, 0.28)", borderRadius: 999,
                            padding: "1px 7px", letterSpacing: "0.03em",
                          }}
                        >
                          IA
                        </span>
                      )}
                      {p.hasExpress && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, color: C.amber, background: C.amberBg, borderRadius: 6, padding: "2px 8px", fontWeight: 600 }}>
                          <Zap size={11} strokeWidth={1.75} /> Atendimento Express · Evolução Pendente
                        </span>
                      )}
                      {count > 0 && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: C.red, background: C.redBg, borderRadius: 6, padding: "2px 7px", fontWeight: 600 }}>
                          <Flag size={11} strokeWidth={1.75} /> {count} Red Flag{count > 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    {p.telefone && (
                      <div style={{ fontSize: 12, color: C.textMuted, display: "flex", gap: 10, flexWrap: "wrap" }}>
                        <span>{p.telefone}</span>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}> {(p.assignedModules || ["ortopedica"]).map(mid => (
                        <span key={mid} style={{ background: C.greenBg, borderRadius: 6, padding: "2px 8px", fontSize: 10, fontWeight: 600, color: C.green }}> {MODULE_LABELS[mid] || mid}
                        </span>
                      ))}
                    </div>
                  </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const assess = (assessmentHistory || []).find((a) => String(a?.patientId) === String(pid)) || null;
                      const pLogs = (logs || []).filter((l) => String(l?.patientId) === String(pid));
                      const sum = buildPatientClinicalSummary({ patient: p, moduleId: "ortopedica", assessment: assess, logs: pLogs });
                      setSummaryModal({ open: true, summary: sum, autoPlay: true });
                    }}
                    title="Ouvir e ver resumo clínico rápido"
                    aria-label={`Ouvir resumo clínico de ${p.nome}`}
                    style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      width: 32, height: 32, borderRadius: 999,
                      background: C.greenBg, border: `1px solid ${C.green}45`,
                      color: C.green, fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0,
                    }}
                  >
                    ▶
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelect(p)}
                    aria-label={`Abrir ficha de ${p.nome}`}
                    style={{ background: "transparent", border: "none", padding: 4, cursor: "pointer", display: "inline-flex", alignItems: "center", flexShrink: 0 }}
                  >
                    <ArrowRight size={17} strokeWidth={1.75} style={{ color: C.green }} />
                  </button>
                </div>
                <button onClick={() => { if (isTrialReadOnly()) { notifyTrialReadOnlyBlocked(); return; } setAssignTarget(p); }}
                  disabled={isTrialReadOnly()}
                  style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, cursor: isTrialReadOnly() ? "not-allowed" : "pointer", opacity: isTrialReadOnly() ? 0.45 : 1, width: 44, display: "flex", alignItems: "center", justifyContent: "center", color: C.textSub, flexShrink: 0, boxShadow: "var(--shadow-card)" }}
                  title={isTrialReadOnly() ? "Modo somente leitura" : "Atribuir a módulos"}>
                  <Users size={16} strokeWidth={1.75} />
                </button>
                <button onClick={() => { if (isTrialReadOnly()) { notifyTrialReadOnlyBlocked(); return; } setDeleteTarget(p); }}
                  disabled={isTrialReadOnly()}
                  style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, cursor: isTrialReadOnly() ? "not-allowed" : "pointer", opacity: isTrialReadOnly() ? 0.45 : 1, width: 44, display: "flex", alignItems: "center", justifyContent: "center", color: C.textSub, flexShrink: 0, boxShadow: "var(--shadow-card)" }}
                  title={isTrialReadOnly() ? "Exclusão bloqueada no modo somente leitura" : "Excluir paciente"}>
                  <Trash2 size={16} strokeWidth={1.75} />
                </button>
                <button onClick={() => onDashboard?.(p)}
                  style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, cursor: "pointer", width: 44, display: "flex", alignItems: "center", justifyContent: "center", color: C.textSub, flexShrink: 0, boxShadow: "var(--shadow-card)" }}
                  title="Dashboard Integrado">
                  <BarChart3 size={16} strokeWidth={1.75} />
                </button>
                {aiAnalyses[pid] && (
                  <button onClick={() => openAiAnalysis(p)}
                    style={{ background: C.card, border: `1px solid ${C.green}40`, borderRadius: 12, cursor: "pointer", width: 44, display: "flex", alignItems: "center", justifyContent: "center", color: C.green, flexShrink: 0, boxShadow: "var(--shadow-card)" }}
                    title="Ver Análise por IA">
                    <Sparkles size={16} strokeWidth={1.75} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div> {deleteTarget && (
        <div style={modalOverlay} onClick={() => setDeleteTarget(null)}>
          <div onClick={e => e.stopPropagation()} style={{
            background: "var(--surface)", border: `1px solid ${C.red}`, borderRadius: 16, padding: "26px 28px",
            maxWidth: 420, width: "90%", textAlign: "center", fontFamily: F, boxShadow: "var(--shadow-hover)",
          }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: C.redBg, color: C.red, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
              <AlertTriangle size={22} strokeWidth={1.75} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.red, marginBottom: 8 }}>Arquivar paciente</div>
            <div style={{ fontSize: 13, color: C.textSub, marginBottom: 8, lineHeight: 1.55 }}> Deseja arquivar este paciente da sua lista de atendimentos ativos?
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 14, padding: "8px 12px", background: C.cardAlt, borderRadius: 8, border: `1px solid ${C.border}` }}> {deleteTarget.nome}
            </div>
            <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 18, lineHeight: 1.5 }}> Em conformidade com a <strong>Resolução COFFITO nº 414/2012</strong> (guarda mínima de 5 anos), todas as avaliações, evoluções e laudos permanecem preservados na nuvem e disponíveis para download no Dossiê de Portabilidade.
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => setDeleteTarget(null)} style={ghostBtn({ padding: "10px 20px" })}> Cancelar
              </button>
              <button onClick={() => { onDelete(deleteTarget); setDeleteTarget(null); }}
                style={{ background: C.red, border: "none", borderRadius: 9, padding: "10px 20px", fontSize: 13, fontWeight: 600, color: "#fff", cursor: "pointer", fontFamily: F }}> Confirmar arquivamento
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

      {aiTarget && (
        <div style={modalOverlay} onClick={() => setAiTarget(null)}>
          <div onClick={e => e.stopPropagation()} style={{
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, padding: "22px 24px",
            maxWidth: 640, width: "92%", maxHeight: "88vh", overflowY: "auto", fontFamily: F, boxShadow: "var(--shadow-hover)",
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <Sparkles size={15} strokeWidth={1.75} style={{ color: C.green }} />
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: C.text }}>Análise Clínica por IA</h2>
                </div>
                <p style={{ margin: 0, fontSize: 12, color: C.textMuted }}>Paciente: <strong>{aiTarget.nome}</strong></p>
              </div>
              <button type="button" onClick={() => setAiTarget(null)} aria-label="Fechar" style={{ background: C.cardAlt, border: `1px solid ${C.border}`, color: C.textSub, borderRadius: 8, width: 32, height: 32, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ background: C.card, border: `1px solid ${C.green}30`, borderRadius: 10, padding: 16 }}>
              <ClinicalAiFormattedText text={aiViewing} fontSize={13} lineHeight={1.7} textColor={C.text} headingColor={C.green} />
            </div>
          </div>
        </div>
      )}
      <PatientSummaryModal
        isOpen={summaryModal.open}
        onClose={() => setSummaryModal({ open: false, summary: null, autoPlay: false })}
        summary={summaryModal.summary}
        autoPlay={summaryModal.autoPlay}
      />
    </div>
  );
}

// ── Executive Fisioterapia Module Picker ──────────────────────────────────────
function FisioSubModulePicker({
  user, onSelect, onLogout, theme, onToggleTheme,
  unlockedModules = [], maxModules = 2, isAllAccess = false, billingStatus = "active", onUpgrade, onSubscription, onSupport, onManageModules, swapNotice, trialStatus, planLabel, hydrated = true, onAgenda, onFinanceiro, subError = null, retrySubscription,
}) {
  const { t } = useTranslation();
  const activeModules = getActiveModules();
  const remainingSlots = isAllAccess ? Infinity : Math.max(0, (maxModules ?? 2) - unlockedModules.length);
  const unlockedActiveModules = activeModules.filter((m) => isAllAccess || unlockedModules.includes(m.id));
  const availableActiveModules = activeModules.filter((m) => !isAllAccess && !unlockedModules.includes(m.id) && remainingSlots > 0);
  const lockedActiveModules = activeModules.filter((m) => !isAllAccess && !unlockedModules.includes(m.id) && remainingSlots <= 0);
  const displayName = formatDisplayName(user);
  const isMobile = useMediaQuery("(max-width:767px)");

  // Card de expansão: ocultável por 30 dias (sem apagar nada, só UI).
  const [expansionCardHidden, setExpansionCardHidden] = useState(() => {
    try {
      const ts = localStorage.getItem("sasyra_hide_expansion_card");
      if (!ts) return false;
      const diff = Date.now() - Number(ts);
      return Number.isFinite(diff) && diff > 0 && diff < 30 * 24 * 60 * 60 * 1000;
    } catch { return false; }
  });
  const dismissExpansionCard = () => {
    setExpansionCardHidden(true);
    try { localStorage.setItem("sasyra_hide_expansion_card", String(Date.now())); } catch {}
  };

  const renderModuleCard = (s) => {
    const unlocked = isAllAccess || unlockedModules.includes(s.id);
    const locked = !unlocked && remainingSlots <= 0;
    const modTitle = t(`moduleData.${s.id}.title`, { defaultValue: s.title });
    const modDesc = t(`moduleData.${s.id}.desc`, { defaultValue: s.desc });
    return (
      <button
        key={s.id}
        onClick={() => onSelect(s.id)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 16,
          textAlign: "left",
          padding: "18px 20px",
          marginBottom: 12,
          background: C.card,
          border: locked
            ? `1px solid rgba(180, 83, 9, 0.35)`
            : unlocked
              ? `1px solid rgba(var(--green-rgb), 0.38)`
              : `1px solid ${C.border}`,
          borderRadius: 14,
          cursor: "pointer",
          fontFamily: F,
          color: C.text,
          boxShadow: "var(--shadow-card)",
          transition: "border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease",
        }}
      >
        <ModuleIconBadge moduleId={s.id} size={40} locked={locked} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 4, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>{modTitle}</span> {unlocked && (
              <span style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                fontSize: 11, fontWeight: 600, color: C.emerald, background: C.emeraldBg,
                borderRadius: 999, padding: "2px 9px",
              }}>
                <CheckCircle2 size={12} strokeWidth={1.75} /> {t("dashboard.badgeActive")}
              </span>
            )}
            {!unlocked && !locked && (
              <span style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                fontSize: 11, fontWeight: 600, color: C.primary, background: C.greenBg,
                borderRadius: 999, padding: "2px 9px",
              }}>
                {t("dashboard.badgeAvailable")}
              </span>
            )}
            {locked && (
              <span style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                fontSize: 11, fontWeight: 600, color: C.amber, background: C.amberBg,
                borderRadius: 999, padding: "2px 9px",
              }}>
                <Lock size={11} strokeWidth={1.75} /> {maxModules === 1 ? t("dashboard.badgeComboOrAll") : t("dashboard.badgeAllAccess")}
              </span>
            )}
          </div>
          <div style={{ fontSize: 13, color: C.textSub, lineHeight: 1.5 }}>{modDesc}</div>
        </div>
        <span style={{ color: locked ? C.amber : C.primary, flexShrink: 0, display: "flex", alignItems: "center" }}> {locked ? <Lock size={18} strokeWidth={1.75} /> : <ArrowRight size={18} strokeWidth={1.75} />}
        </span>
      </button>
    );
  };

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text }}> {/* Executive Top Navigation Bar */}
      <header style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        background: C.surface,
        borderBottom: `1px solid ${C.border}`,
        padding: isMobile ? "10px 16px" : "0 28px",
        minHeight: 64,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
      }}>
        <SasyraLogo size="sm" />

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}> {!hydrated ? (
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              background: C.surface, color: C.textMuted,
              border: `1px solid ${C.border}`,
              borderRadius: 999, padding: "6px 12px", fontSize: 12, fontWeight: 600,
            }}>
              <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
              <span>{t("dashboard.loadingPlan")}</span>
            </div>
          ) : subError ? (
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              background: C.redBg, color: C.red,
              borderRadius: 999, padding: "6px 12px", fontSize: 12, fontWeight: 600,
            }}>
              <AlertTriangle size={14} strokeWidth={1.75} />
              <span>{subError}</span>
              <button
                type="button"
                onClick={() => retrySubscription?.()}
                style={{
                  background: "none", border: "none", color: C.red,
                  fontWeight: 700, cursor: "pointer", fontSize: 12,
                  fontFamily: "'Inter','Segoe UI',system-ui,sans-serif",
                  textDecoration: "underline", padding: 0,
                }}
              >
                Tentar novamente
              </button>
            </div>
          ) : trialStatus?.isTrial ? (
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              background: C.amberBg, color: C.amber,
              borderRadius: 999, padding: "6px 12px", fontSize: 12, fontWeight: 600,
            }}>
              <Clock size={14} strokeWidth={1.75} />
              <span>
                {t("dashboard.trialBadge", {
                  remaining: trialStatus.evaluationsRemaining,
                  max: trialStatus.maxEvaluations,
                  days: trialStatus.daysRemaining,
                })}
              </span>
            </div>
          ) : (
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: C.greenBg, color: C.primary,
              borderRadius: 999, padding: "6px 12px", fontSize: 12, fontWeight: 600,
            }}>
              <CheckCircle2 size={14} strokeWidth={1.75} />
              <span>{planLabel || t("dashboard.activePlanFallback")}</span>
            </div>
          )}

          <HelpTips moduleId="default" />
          <AppMenu
            hasPatient={false}
            theme={theme}
            planLabel={planLabel}
            onNavigate={(v) => { if (v === "patients") { onSelect?.("ortopedica"); } else if (v === "agenda") { onAgenda?.(); } else if (v === "financeiro") { onFinanceiro?.(); } else if (v === "subscription") { onSubscription?.(); } }}
            onBackToModules={onManageModules ? () => onManageModules() : null}
            onToggleTheme={onToggleTheme}
            onLogout={onLogout}
            onSupport={onSupport}
            triggerLabel="Menu"
          />
        </div>
      </header> {/* Main Content */}
      <main style={{ maxWidth: 740, margin: "0 auto", padding: isMobile ? "24px 16px 48px" : "36px 24px 64px" }}> {/* Welcome Header */}
        <section style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
            <h1 style={{ fontSize: isMobile ? 22 : 26, fontWeight: 700, letterSpacing: "-0.02em", margin: 0, color: C.text }}>
              {t("dashboard.greeting", { name: displayName })}
            </h1> {sanitizeCrefitoDisplay(user?.crefito) && (
              <span style={{
                fontSize: 11, fontWeight: 600, color: C.textSub,
                background: C.surface, border: `1px solid ${C.border}`,
                borderRadius: 999, padding: "3px 10px",
              }}> {sanitizeCrefitoDisplay(user.crefito)}
              </span>
            )}
            <span data-testid="app-build-version" style={{
              fontSize: 10, fontWeight: 700, color: C.textMuted,
              background: C.surface, border: `1px solid ${C.border}`,
              borderRadius: 999, padding: "2px 8px",
            }}>v65</span>
          </div>
          <p style={{ fontSize: 14, color: C.textSub, margin: 0 }}>
            {t("dashboard.clinicalSubtitle")}
          </p>
        </section>
        {swapNotice && (
          <div style={{
            display: "flex", alignItems: "center", gap: 9,
            background: C.emeraldBg, color: C.emerald,
            border: `1px solid rgba(var(--green-rgb), 0.35)`,
            borderRadius: 10, padding: "10px 14px", marginBottom: 18,
            fontSize: 12, fontWeight: 600,
          }}>
            <CheckCircle2 size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
            <span>{swapNotice}</span>
          </div>
        )}
        {(billingStatus === "canceled" || billingStatus === "past_due_or_canceled") && (
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12,
            background: C.amberBg, color: C.amber,
            border: `1px solid ${C.amber}`,
            borderRadius: 12, padding: "14px 16px", marginBottom: 18,
            fontSize: 12.5, lineHeight: 1.5,
          }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <strong>Modo Portabilidade (Assinatura Cancelada):</strong> Não há novas cobranças ativas. Todos os seus prontuários, avaliações e evoluções seguem preservados no banco de dados para resgate integral (LGPD / COFFITO 5 anos).
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {onSubscription && (
                <button type="button" onClick={onSubscription} style={primaryBtn({ padding: "8px 14px", fontSize: 12 })}>
                  Baixar Meus Prontuários
                </button>
              )}
              {onUpgrade && (
                <button type="button" onClick={onUpgrade} style={ghostBtn({ padding: "8px 12px", fontSize: 12 })}>
                  Reativar Plano
                </button>
              )}
            </div>
          </div>
        )}
        {trialStatus?.isTrial && trialStatus?.isOver && (
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12,
            background: C.redBg, color: C.red,
            border: `1px solid ${C.red}`,
            borderRadius: 12, padding: "14px 16px", marginBottom: 18,
            fontSize: 12.5, lineHeight: 1.5,
          }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <strong>Modo Somente Leitura (Amostra Grátis encerrada):</strong>{" "}
              {trialStatus.isExpired
                ? "o período de 7 dias terminou."
                : "as 5 avaliações com IA foram utilizadas."}{" "}
              Você ainda pode consultar seus prontuários e exportar em texto. Assine um plano para criar pacientes, fazer avaliações, evoluções e novas análises com IA.
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {onSubscription && (
                <button type="button" onClick={onSubscription} style={ghostBtn({ padding: "8px 14px", fontSize: 12 })}>
                  Exportar Prontuários (Texto)
                </button>
              )}
              {onUpgrade && (
                <button type="button" onClick={onUpgrade} style={primaryBtn({ padding: "8px 14px", fontSize: 12 })}>
                  Escolher Plano
                </button>
              )}
            </div>
          </div>
        )}
        {/* Active Modules Section — only unlocked shown prominently; locked collapsed to a subtle bar */}
        <section>
          <div style={{
            fontSize: 11, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", color: C.textMuted, marginBottom: 12,
          }}>
            {!hydrated
              ? t("dashboard.loadingPlan")
              : availableActiveModules.length > 0
                ? (unlockedActiveModules.length === 0
                  ? `Fisioterapia Clínica — Ative até ${maxModules} especialidades (Trial)`
                  : `Fisioterapia Clínica — ${unlockedActiveModules.length} de ${maxModules} especialidades ativas`)
                : t("dashboard.activeSectionTitle", { count: unlockedActiveModules.length })}
          </div>
          {!hydrated ? (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
              padding: "32px 16px", color: C.textMuted, fontSize: 13,
              background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14,
            }}>
              <Loader2 size={18} strokeWidth={1.75} className="animate-spin" />
              <span>{t("dashboard.loadingModules")}</span>
            </div>
          ) : (
            <>
              {unlockedActiveModules.map(renderModuleCard)}
              {availableActiveModules.map(renderModuleCard)}
            </>
          )}

          {hydrated && lockedActiveModules.length > 0 && (
            <div style={{
              background: C.cardAlt,
              border: `1px solid ${C.border}`,
              borderRadius: 12,
              padding: "12px 16px",
              marginTop: 4,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 200, fontSize: 12.5, color: C.textSub }}>
                <Lock size={14} strokeWidth={1.75} style={{ color: C.amber, flexShrink: 0 }} />
                <span>
                  Atende outras áreas?{" "}
                  {lockedActiveModules.map((m, i) => (
                    <span key={m.id}>
                      {i > 0 && " · "}
                      <strong style={{ color: C.text, fontWeight: 600 }}>+ {t(`moduleData.${m.id}.title`, { defaultValue: m.title })}</strong>
                    </span>
                  ))}{" "}
                  — liberar no {maxModules === 1 ? "Combo 2" : "All Access"}
                </span>
              </div>
              {onUpgrade && (
                <button onClick={onUpgrade} style={{ background: "none", border: "none", color: C.primary, fontWeight: 600, fontSize: 12, cursor: "pointer", padding: 0, fontFamily: F, display: "inline-flex", alignItems: "center", gap: 4 }}>
                  Ver planos <ArrowUpRight size={14} strokeWidth={1.75} />
                </button>
              )}
            </div>
          )}
        </section> {/* Subtle Institutional Expansion Card — só para planos não-All Access após hidratar */}
        {hydrated && !isAllAccess && !expansionCardHidden && (
          <section style={{
            position: "relative",
            marginTop: 20,
            background: C.cardAlt,
            border: `1px solid ${C.border}`,
            borderRadius: 12,
            padding: isMobile ? "12px 14px" : "14px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}>
            <button
              type="button"
              onClick={dismissExpansionCard}
              aria-label="Ocultar por 30 dias"
              title="Ocultar por 30 dias"
              style={{ position: "absolute", top: 8, right: 8, background: "transparent", border: "none", color: C.textMuted, cursor: "pointer", fontSize: 16, lineHeight: 1, padding: 2 }}
            >×</button>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 200 }}>
              <div style={{
                width: 34, height: 34, borderRadius: 9,
                background: C.surface, border: `1px solid ${C.border}`,
                color: C.primary, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <Sparkles size={16} strokeWidth={1.75} />
              </div>
              <div style={{ paddingRight: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 2 }}>
                  {t("dashboard.expansionTitle")}
                </div>
                <div style={{ fontSize: 12, color: C.textSub }}>
                  {t("dashboard.expansionDesc")}
                </div>
              </div>
            </div> {onUpgrade && (
              <button onClick={onUpgrade} style={ghostBtn({ fontSize: 12, flexShrink: 0 })}>
                {t("dashboard.explorePlans")} <ArrowUpRight size={14} strokeWidth={1.75} />
              </button>
            )}
          </section>
        )}

        <footer style={{
          marginTop: 28,
          paddingTop: 14,
          borderTop: `1px solid ${C.border}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          fontSize: 11.5,
          color: C.textMuted,
        }}>
          <span>{SITE_COMPANY.legalName} · CNPJ {SITE_COMPANY.cnpj}</span>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            {onSubscription && (
              <button onClick={onSubscription} style={{ background: "none", border: "none", color: C.primary, fontWeight: 600, fontSize: 11.5, cursor: "pointer", padding: 0, fontFamily: F }}>
                Exportar Prontuários / Cancelar Assinatura
              </button>
            )}
            {onSupport && (
              <button onClick={onSupport} style={{ background: "none", border: "none", color: C.primary, fontWeight: 600, fontSize: 11.5, cursor: "pointer", padding: 0, fontFamily: F }}>
                Suporte / Fale Conosco
              </button>
            )}
            <InstagramLink variant="text" />
          </div>
        </footer>
      </main>
    </div>
  );
}

function SubModuleLayout({ title, onBack, theme, onToggleTheme, onAgenda, onFinanceiro, onSubscription, onSupport, onLogout, children }) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery("(max-width:767px)");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text, position: "relative", overflowX: "clip" }}>
      <div className="no-print" style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 100,
        maxWidth: "100vw", boxSizing: "border-box",
        background: C.surface, borderBottom: `1px solid ${C.border}`,
      }}>
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: isMobile ? "0 12px" : "0 20px", height: 60, gap: 8,
        }}>
          <button
            onClick={onBack}
            style={ghostBtn({
              color: C.text,
              padding: isMobile ? "6px 10px" : "7px 14px",
              fontSize: isMobile ? 12 : 13,
              maxWidth: isMobile ? "calc(100vw - 76px)" : "none",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            })}
          >
            <ArrowLeft size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(o => !o)}
              aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={mobileMenuOpen}
              style={{
                width: 36, height: 36, borderRadius: 8, background: C.surface,
                border: `1px solid ${C.border}`, color: C.text, cursor: "pointer",
                display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}
            >
              {mobileMenuOpen ? <X size={18} strokeWidth={1.75} /> : <Menu size={18} strokeWidth={1.75} />}
            </button>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {onAgenda && (
                <button onClick={onAgenda} style={ghostBtn({ fontSize: 12 })}>
                  <Calendar size={14} strokeWidth={1.75} /> {t("nav.agenda")}
                </button>
              )}
              {onFinanceiro && (
                <button onClick={onFinanceiro} style={ghostBtn({ fontSize: 12 })}>
                  <Wallet size={14} strokeWidth={1.75} /> {t("nav.financial")}
                </button>
              )}
              {onSubscription && (
                <button onClick={onSubscription} style={ghostBtn({ fontSize: 12 })}>
                  <CreditCard size={14} strokeWidth={1.75} /> Assinatura
                </button>
              )}
              {onSupport && (
                <button onClick={onSupport} style={ghostBtn({ fontSize: 12 })}>
                  <Headphones size={14} strokeWidth={1.75} /> Suporte
                </button>
              )}
              <LanguageSwitcher />
              <button
                onClick={onToggleTheme}
                style={{
                  width: 34, height: 34, borderRadius: 8, background: C.surface,
                  border: `1px solid ${C.border}`, color: C.textSub, cursor: "pointer",
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                }}
                title={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
                aria-label={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
              > {theme === "dark" ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
              </button>
            </div>
          )}
        </div>

        {isMobile && mobileMenuOpen && (
          <div className="no-print" style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(15,23,42,0.5)", backdropFilter: "blur(2px)" }} onClick={() => setMobileMenuOpen(false)}>
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "absolute", top: 0, right: 0, bottom: 0, width: "min(320px, 88vw)",
                background: "var(--surface)", borderLeft: `1px solid ${C.border}`,
                display: "flex", flexDirection: "column", fontFamily: F, color: C.text,
                boxShadow: "var(--shadow-hover)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", borderBottom: `1px solid ${C.border}` }}>
                <SasyraLogo size="sm" showSubtitle={false} />
                <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Fechar menu" style={{ width: 36, height: 36, borderRadius: 8, background: C.surface, border: `1px solid ${C.border}`, color: C.text, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  <X size={18} strokeWidth={1.75} />
                </button>
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, margin: "8px 4px 8px" }}>Navegação</div>
                {onAgenda && (
                  <button onClick={() => { setMobileMenuOpen(false); onAgenda(); }} style={{ width: "100%", minHeight: 46, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: 500, color: C.text, marginBottom: 4, textAlign: "left" }}>
                    <Calendar size={17} strokeWidth={1.75} style={{ color: C.textSub }} /> {t("nav.agenda")}
                  </button>
                )}
                {onFinanceiro && (
                  <button onClick={() => { setMobileMenuOpen(false); onFinanceiro(); }} style={{ width: "100%", minHeight: 46, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: 500, color: C.text, marginBottom: 4, textAlign: "left" }}>
                    <Wallet size={17} strokeWidth={1.75} style={{ color: C.textSub }} /> {t("nav.financial")}
                  </button>
                )}
                {onSubscription && (
                  <button onClick={() => { setMobileMenuOpen(false); onSubscription(); }} style={{ width: "100%", minHeight: 46, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: 500, color: C.text, marginBottom: 4, textAlign: "left" }}>
                    <CreditCard size={17} strokeWidth={1.75} style={{ color: C.textSub }} /> Assinatura
                  </button>
                )}
                {onSupport && (
                  <button onClick={() => { setMobileMenuOpen(false); onSupport(); }} style={{ width: "100%", minHeight: 46, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: 500, color: C.text, marginBottom: 4, textAlign: "left" }}>
                    <Headphones size={17} strokeWidth={1.75} style={{ color: C.textSub }} /> Suporte
                  </button>
                )}

                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, margin: "18px 4px 8px" }}>Configurações / Preferências</div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 44, padding: "0 4px" }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Idioma (PT-BR / EN)</span>
                  <LanguageSwitcher />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 44, padding: "0 4px" }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Modo {theme === "dark" ? "Claro" : "Escuro"}</span>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    style={{ width: 40, height: 40, borderRadius: 9, background: C.surface, border: `1px solid ${C.border}`, color: C.textSub, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                    aria-label={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
                  >
                    {theme === "dark" ? <Sun size={17} strokeWidth={1.75} /> : <Moon size={17} strokeWidth={1.75} />}
                  </button>
                </div>

                {onLogout && (
                  <button onClick={() => { setMobileMenuOpen(false); onLogout(); }} style={{ width: "100%", minHeight: 46, background: "var(--redBg)", border: "1px solid var(--red)", borderRadius: 10, padding: "12px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: 700, color: "var(--red)", marginTop: 12, textAlign: "left" }}>
                    <LogOut size={17} strokeWidth={1.75} /> Sair
                  </button>
                )}
              </div>

              <div style={{ padding: "12px 16px", borderTop: `1px solid ${C.border}` }}>
                <InstagramLink variant="text" />
              </div>
            </div>
          </div>
        )}
      </div>
      <div style={{ paddingTop: 60 }}> {children}
      </div>
    </div>
  );
}

// ── App ───────────────────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(e, info) { console.error("SASYRA Error:", e, info); }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div style={{
        padding: 40, textAlign: "center", fontFamily: F, color: C.text, background: C.bg,
        minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16,
      }}>
        <div style={{ width: 48, height: 48, borderRadius: 12, background: C.redBg, color: C.red, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <AlertTriangle size={24} strokeWidth={1.75} />
        </div>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Algo deu errado</h1>
        <p style={{ fontSize: 13, color: C.textSub, margin: 0 }}>O SASYRA encontrou um erro inesperado. Os dados permanecem salvos no navegador.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          {this.props.onReset && (
            <button onClick={() => { this.setState({ hasError: false }); this.props.onReset(); }} style={ghostBtn()}>
              <ArrowLeft size={14} strokeWidth={1.75} /> Voltar ao Painel
            </button>
          )}
          <button onClick={() => { this.setState({ hasError: false }); window.location.reload(); }} style={primaryBtn()}>
            <RotateCw size={14} strokeWidth={1.75} /> Recarregar
          </button>
        </div>
      </div>
    );
  }
}

function mergeCloudWithLocal(localList, cloudList) {
  const map = new Map();
  for (const item of (localList || [])) {
    if (!item) continue;
    const key = String(item.id ?? item.nome ?? item.patientId ?? item.date);
    if (!map.has(key)) map.set(key, item);
  }
  for (const item of (cloudList || [])) {
    if (!item) continue;
    const key = String(item.id ?? item.nome ?? item.patientId ?? item.date);
    map.set(key, item);
  }
  return Array.from(map.values());
}

export default function Sasyra() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("sasyra_auth_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    trackLastAccess();
  }, []);

  const userId = user?.id || user?.nome;
  const { patients: supabasePatients, addPatient: persistNewPatient, updatePatient: persistUpdatedPatient, deletePatient: persistArchivePatient } = useSupabasePatients(userId);
  const { assessments: supabaseAssessments, addAssessment: persistNewAssessment } = useSupabaseAssessments(userId);
  const { logs: supabaseLogs, addLog: persistNewLog } = useSupabaseLogs(userId);
  const [cloudAiPresence, setCloudAiPresence] = useState({});
  useEffect(() => {
    if (!userId) { setCloudAiPresence({}); return; }
    fetchAiPresenceMap(userId).then(setCloudAiPresence).catch(() => {});
  }, [userId]);

  const [patients, setPatients] = useState(() => { try { const d = localStorage.getItem("sasyra_patients"); return d ? JSON.parse(d) : []; } catch { return []; } });
  const [patientView, setPatientViewState] = useState(true);
  const setPatientView = useCallback((v) => {
    startTransition(() => setPatientViewState(v));
  }, []);
  const [tab, setTab] = useState("avaliacao");
  const [supportOpen, setSupportOpen] = useState(false);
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
  const [subModule, setSubModuleState] = useState(() => {
    try { return sessionStorage.getItem("sasyra_active_sub_module") || null; } catch { return null; }
  });
  const setSubModule = useCallback((v) => {
    try {
      if (v) sessionStorage.setItem("sasyra_active_sub_module", v);
      else sessionStorage.removeItem("sasyra_active_sub_module");
    } catch { /* ignore */ }
    startTransition(() => setSubModuleState(v));
  }, []);

  useEffect(() => {
    if (supabasePatients.length > 0) {
      setPatients(prev => deduplicatePatientsForDisplay(mergeCloudWithLocal(prev.filter(p => !p.archivedAt), supabasePatients)));
    }
  }, [supabasePatients]);
  useEffect(() => {
    if (supabaseAssessments.length > 0) {
      setAssessmentHistory(prev => mergeCloudWithLocal(prev, supabaseAssessments));
    }
  }, [supabaseAssessments]);
  useEffect(() => {
    if (supabaseLogs.length > 0) {
      setLogs(prev => deduplicateLogsForDisplay(mergeCloudWithLocal(prev, supabaseLogs)));
    }
  }, [supabaseLogs]);

  const [pt, setPt] = useState({ nome: "", dataNasc: "", sexo: "", lateralidade: "", estadoCivil: "", profissao: "", convenio: "", sessoesAuth: "", telefone: "", peso: "", altura: "", data: new Date().toISOString().slice(0, 10) });
  const up = (fieldOrId, valueOrField, maybeVal) => {
    const hasThreeArgs = maybeVal !== undefined;
    const field = hasThreeArgs ? valueOrField : fieldOrId;
    const rawVal = hasThreeArgs ? maybeVal : valueOrField;
    const nextVal = (field === "peso" || field === "altura") ? normalizeDecimalString(rawVal) : rawVal;
    const targetId = hasThreeArgs ? fieldOrId : (pt.id || pt.nome);

    setPt(p => ({ ...p, [field]: nextVal }));
    if (targetId) {
      setPatients(ps => {
        const nextList = ps.map(p => (p.id || p.nome) === targetId ? { ...p, [field]: nextVal } : p);
        try { localStorage.setItem("sasyra_patients", JSON.stringify(nextList)); } catch { /* ignore */ }
        return nextList;
      });
      persistUpdatedPatient?.(targetId, { [field]: nextVal });
    }
  };

  const selectPatient = (p) => {
    setPt({
      nome: "", dataNasc: "", sexo: "", lateralidade: "", estadoCivil: "",
      profissao: "", convenio: "", sessoesAuth: "", telefone: "", peso: "", altura: "",
      data: new Date().toISOString().slice(0, 10),
      ...normalizePatientAnthropometrics(p || {}),
    });
    if (p?.hasExpress) {
      setShowExpressModal(true);
    }
    // Ao trocar de paciente, retorna sempre para a aba "Avaliação" (nunca abre
    // preso em "Relatório" nem salta direto para "Evolução").
    setTab("avaliacao");
    setIsExpress(false);
    setPatientView(false);
  };

  const clearSelectedPatient = useCallback(() => {
    // Isolamento na troca de módulo: zera o paciente selecionado e o estado da
    // avaliação, evitando misturar dados/chunks de especialidades diferentes.
    setPt({ nome: "", dataNasc: "", sexo: "", lateralidade: "", estadoCivil: "", profissao: "", convenio: "", sessoesAuth: "", telefone: "", peso: "", altura: "", data: new Date().toISOString().slice(0, 10) });
    setTab("avaliacao");
  }, []);

  const completeExpressEvaluation = () => {
    setShowExpressModal(false);
    setPatientView(false);
    setPatients(ps => ps.map(x => (x.id || x.nome) === (pt.id || pt.nome) ? { ...x, hasExpress: false } : x));
  };

  const addPatient = (p) => {
    const firstPatient = patients.length === 0;
    if (firstPatient) {
      trackActivationEvent("first_patient", { nome: p?.nome ? true : false });
    }
    if (!canAddPatient(patients.length)) {
      if (trialStatus?.isOver) {
        setPaywallFeature({ name: "Amostra Grátis encerrada", desc: "Sua amostra grátis terminou. Assine um plano para criar novos pacientes, avaliações e evoluções — seus prontuários continuam preservados em modo leitura e exportação." });
      } else {
        setPaywallFeature({ name: "Gestão de Pacientes", desc: "Você atingiu o limite de pacientes ativos do plano atual. Faça upgrade para cadastrar pacientes ilimitados." });
      }
      setPaywallOpen(true);
      return;
    }
    const tempId = p.id || Date.now();
    const normalized = { assignedModules: ["ortopedica"], ...normalizePatientAnthropometrics(p), id: tempId, _tempId: true };
    setPatients(ps => {
      const nextList = [...ps, normalized];
      try { localStorage.setItem("sasyra_patients", JSON.stringify(nextList)); } catch { /* ignore */ }
      return nextList;
    });
    const pending = persistNewPatient?.(normalized);
    if (pending && typeof pending.then === "function") {
      pending.then((saved) => {
        if (!saved?.id || saved.id === tempId) return;
        setPatients((ps) => {
          const nextList = ps.map((item) => ((item.id || item.nome) === tempId ? { ...item, ...saved, _tempId: false } : item));
          try { localStorage.setItem("sasyra_patients", JSON.stringify(nextList)); } catch { /* ignore */ }
          return nextList;
        });
        setPt((curr) => ((curr.id || curr.nome) === tempId ? { ...curr, ...saved, _tempId: false } : curr));
      }).catch(() => {});
    }
  };

  const updatePatientById = (id, updates) => {
    if (isTrialReadOnly() || trialStatus?.isOver) {
      setPaywallFeature({ name: "Amostra Grátis encerrada", desc: "Sua amostra grátis terminou. Assine um plano para editar pacientes." });
      setPaywallOpen(true);
      return;
    }
    const normalizedUpdates = normalizePatientAnthropometrics(updates);
    setPatients(ps => {
      const nextList = ps.map(p => (p.id || p.nome) === id ? { ...p, ...normalizedUpdates } : p);
      try { localStorage.setItem("sasyra_patients", JSON.stringify(nextList)); } catch { /* ignore */ }
      return nextList;
    });
    setPt(prev => ((prev.id || prev.nome) === id ? { ...prev, ...normalizedUpdates } : prev));
    persistUpdatedPatient?.(id, normalizedUpdates);
  };

  const deletePatient = (p) => {
    if (isTrialReadOnly() || trialStatus?.isOver) {
      setPaywallFeature({ name: "Amostra Grátis encerrada", desc: "Sua amostra grátis terminou. Assine um plano para excluir/arquivar pacientes." });
      setPaywallOpen(true);
      return;
    }
    const pid = p.id || p.nome;
    setPatients(ps => ps.filter(x => (x.id || x.nome) !== pid));
    persistArchivePatient?.(pid);
  };

  const handleLogout = async () => {
    try { await supabase.auth.signOut(); } catch { /* ignore */ }
    clearEHRCache();
    clearCache();
    try {
      const preservedPrefixes = ["sasyra_theme", "sasyra_lang"];
      const clinicalPrefixes = [
        "sasyra_", "neuro_", "cardio_", "ped_", "pediatria_", "uro_", "geriatria_",
        "dermato_", "reumato_", "esportiva_", "onco_", "pe_", "cf_", "to_", "nutri_",
      ];
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (preservedPrefixes.some((p) => key.startsWith(p))) continue;
        if (clinicalPrefixes.some((p) => key.startsWith(p))) {
          localStorage.removeItem(key);
        }
      }
    } catch { /* ignore */ }
    setUser(null);
    setModule("fisioterapia");
    setSubModule(null);
    setPatientView(true);
    setPatients([]);
    setAssessmentHistory([]);
    setLogs([]);
    setAppView("patients");
    navigate("/login", { replace: true });
  };

  const navigateToPatientFromAgenda = useCallback((patient, targetTab) => {
    setPt(prev => ({ ...prev, ...patient }));
    setPatientView(false);
    setTab(targetTab || "avaliacao");
    setAppView("patients");
  }, [setAppView, setPatientView]);

  const navigateAppView = useCallback((v) => {
    if (v === "patients") setPatientView(true);
    setAppView(v);
  }, [setAppView, setPatientView]);

  const goToDashboard = useCallback((p) => {
    setPt(p);
    setAppView("globalDashboard");
  }, [setAppView]);

  const [isExpress, setIsExpress] = useState(false);
  const [showExpressModal, setShowExpressModal] = useState(false);

  // ── Subscription / Paywall ────────────────────────────────────────────────
  const {
    canAddPatient, canUseFeature, plan, label: planLabel,
    consumeAI, buyAndUseAI, aiRemaining, aiLimit, hasExpansion, purchaseAIExpansion,
    unlockedModules, moduleSwapAnchors, moduleSwapStatus, maxModules, isAllAccess,
    canAccessModule, confirmActivateModule, deactivateModule, nextBilling, billingStatus,
    trialStatus, canExportFullReport, hydrated, subError, retrySubscription,
  } = useSubscription();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallMode, setPaywallMode] = useState("ai");
  const [paywallFeature, setPaywallFeature] = useState({ name: "", desc: "" });
  const [pendingActivateModuleId, setPendingActivateModuleId] = useState(null);
  const [manageModulesOpen, setManageModulesOpen] = useState(false);
  const [swapNotice, setSwapNotice] = useState("");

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
      desc: "No Trial Gratuito você pode visualizar o relatório na tela, copiar em texto simples e exportar em .txt. Faça upgrade para um plano pago (a partir de R$ 69,90/mês) para gerar PDF timbrado, imprimir e enviar ao paciente ou médico pelo WhatsApp.",
    });
    setPaywallOpen(true);
  }, []);

  // CTA central "Escolher Plano": qualquer camada de salvamento bloqueada pelo
  // modo somente leitura do Trial dispara este evento e abre o paywall.
  useEffect(() => {
    const onBlocked = () => {
      setPaywallMode("ai");
      setPaywallFeature({
        name: "Amostra Grátis encerrada",
        desc: "Sua amostra grátis (7 dias ou 5 avaliações com IA) terminou. Seus prontuários continuam em modo leitura e exportação. Assine um plano para criar ou editar registros.",
      });
      setPaywallOpen(true);
    };
    window.addEventListener(TRIAL_READ_ONLY_EVENT, onBlocked);
    return () => window.removeEventListener(TRIAL_READ_ONLY_EVENT, onBlocked);
  }, []);

  const handleSelectSubModule = useCallback((sm) => {
    const mod = getModule(sm);
    setSwapNotice("");
    if (isAllAccess || unlockedModules.includes(sm)) {
      clearSelectedPatient();
      setSubModule(sm);
      setPatientView(mod?.hasPatientList || false);
      return;
    }
    if (unlockedModules.length < maxModules && mod?.status !== "coming_soon") {
      setPendingActivateModuleId(sm);
      return;
    }
    setPaywallMode("module");
    setPaywallFeature({
      name: mod?.title || sm,
      desc: maxModules === 1
        ? "Seu plano 1 Especialidade permite 1 módulo ativo. Faça upgrade para o Combo 2 Especialidades ou All Access para liberar mais áreas."
        : `Você atingiu o limite de ${maxModules} módulos do seu plano. Faça upgrade para o plano All Access (R$ 149,90/mês) para liberar o 3º módulo e futuras atualizações.`,
    });
    setPaywallOpen(true);
  }, [isAllAccess, unlockedModules, maxModules, setSubModule, setPatientView, clearSelectedPatient]);

  const handleConfirmActivateModule = useCallback(async (moduleId) => {
    const mod = getModule(moduleId);
    const res = await confirmActivateModule(moduleId);
    if (!res?.allowed) {
      if (res?.reason === "MODULE_LIMIT_REACHED") {
        setPendingActivateModuleId(null);
        setPaywallMode("module");
        setPaywallFeature({ name: mod?.title || moduleId, desc: res.message || "" });
        setPaywallOpen(true);
      }
      return res;
    }
    setPendingActivateModuleId(null);
    clearSelectedPatient();
    setSubModule(moduleId);
    setPatientView(mod?.hasPatientList || false);
    return res;
  }, [confirmActivateModule, setSubModule, setPatientView, clearSelectedPatient]);

  const handleDeactivateModule = useCallback(async (moduleId) => {
    const mod = getModule(moduleId);
    const res = await deactivateModule(moduleId);
    if (res?.allowed) {
      setManageModulesOpen(false);
      if (subModule === moduleId) {
        setSubModule(null);
      }
      const modTitle = t(`moduleData.${moduleId}.title`, { defaultValue: mod?.title || moduleId });
      setSwapNotice(t("dashboard.swapSuccessBanner", { module: modTitle }));
    }
    return res;
  }, [deactivateModule, subModule, setSubModule, t]);

  useEffect(() => { if (trialStatus?.isOver) return; const t = setTimeout(() => { try { localStorage.setItem("sasyra_patients", JSON.stringify(patients)); } catch { /* ignore */ } }, 500); return () => clearTimeout(t); }, [patients, trialStatus?.isOver]);
  useEffect(() => { if (trialStatus?.isOver) return; const t = setTimeout(() => { try { localStorage.setItem("sasyra_assessments", JSON.stringify(assessmentHistory)); } catch { /* ignore */ } }, 500); return () => clearTimeout(t); }, [assessmentHistory, trialStatus?.isOver]);
  useEffect(() => { if (trialStatus?.isOver) return; const t = setTimeout(() => { try { localStorage.setItem("sasyra_logs", JSON.stringify(logs)); } catch { /* ignore */ } }, 500); return () => clearTimeout(t); }, [logs, trialStatus?.isOver]);

  const saveExpressAssessment = (expressData) => {
    if (trialStatus?.isOver) {
      notifyTrialReadOnlyBlocked();
      return false;
    }
    if (!pt.id && !pt.nome) return;
    const pid = pt.id || pt.nome;
    const vs = expressData.vitalSigns;
    if (vs?.spo2 || vs?.glucose || vs?.heartRate || vs?.bpSystolic) {
      const vitalLog = {
        id: Date.now() + 1, patientId: pid, moduleId: "ortopedica",
        data: new Date().toISOString().slice(0, 10),
        recordedAt: new Date().toISOString(),
        recordedBy: { nome: user?.nome || "Fisioterapeuta", crefito: sanitizeCrefitoDisplay(user?.crefito) },
        eva: null, procedimentos: [], resposta: "", evolucao: "",
        metas: "", escalas: "", escalaData: null,
        pa: vs.bpSystolic && vs.bpDiastolic ? `${vs.bpSystolic}/${vs.bpDiastolic}` : "",
        spo2: vs.spo2 || "", glucose: vs.glucose || "", heartRate: vs.heartRate || "",
        isExpressVital: true,
      };
      setLogs(l => [vitalLog, ...l]);
      persistNewLog?.(vitalLog);
    }
    const expressEntry = {
      id: Date.now(), date: new Date().toISOString().slice(0, 10), patientId: pid,
      queixa: expressData.queixa, localDor: expressData.localDor, regiao: expressData.regiao,
      vitalSigns: expressData.vitalSigns, redFlags: expressData.redFlags,
      impressaoClinica: expressData.impressaoClinica,
      evaMov: expressData.evaMov ?? null, evaRep: expressData.evaRep ?? null,
      autoCIF: expressData.autoCIF, recommendedScales: expressData.recommendedScales,
      honorario: expressData.honorario,
      recordedBy: { nome: user?.nome || "Fisioterapeuta", crefito: user?.crefito || "" },
      isExpress: true, status: "Incompleto/Triagem",
    };
    setAssessmentHistory(prev => [...prev, expressEntry]);
    persistNewAssessment?.(expressEntry);
    setPatients(ps => ps.map(p =>
      (p.id || p.nome) === pid ? { ...p, hasExpress: true, expressDate: new Date().toISOString().slice(0, 10) } : p
    ));
    setIsExpress(false);
    setPatientView(true);
  };

  // Unificação de autenticação: redireciona para o único /login se não autenticado
  if (!user) return <Navigate to="/login" replace />;

  // ── Module picker (com trava no 3º módulo para All Access) ──
  if (module === "fisioterapia" && !subModule) {
    if (appView === "plans") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Plans onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    if (appView === "subscription") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><SubscriptionSettings onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} patients={patients} assessments={assessmentHistory} logs={logs} user={user} /></Suspense></ErrorBoundary>;
    if (appView === "agenda") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Agenda patients={patients} onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={navigateAppView} /></Suspense></ErrorBoundary>;
    if (appView === "financeiro") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Financeiro onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={navigateAppView} /></Suspense></ErrorBoundary>;
    if (appView === "integrations") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Integrations onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    return (
      <>
        <FisioSubModulePicker
          user={user}
          theme={theme}
          onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")}
          unlockedModules={unlockedModules}
          maxModules={maxModules}
          isAllAccess={isAllAccess}
          billingStatus={billingStatus}
          trialStatus={trialStatus}
          planLabel={planLabel}
          hydrated={hydrated}
          subError={subError}
          retrySubscription={retrySubscription}
          swapNotice={swapNotice}
          onUpgrade={() => setAppView("plans")}
          onSubscription={() => setAppView("subscription")}
          onSupport={() => setSupportOpen(true)}
          onManageModules={() => setManageModulesOpen(true)}
          onSelect={handleSelectSubModule}
          onLogout={handleLogout}
          onAgenda={() => setAppView("agenda")}
          onFinanceiro={() => setAppView("financeiro")}
        />
        <SupportModal
          isOpen={supportOpen}
          onClose={() => setSupportOpen(false)}
          userEmail={user?.email}
          userName={user?.nome}
        />
        <ModuleActivateConfirmModal
          open={Boolean(pendingActivateModuleId)}
          moduleId={pendingActivateModuleId}
          unlockedCount={unlockedModules.length}
          maxModules={maxModules}
          pendingAnchors={moduleSwapAnchors}
          onConfirm={handleConfirmActivateModule}
          onClose={() => setPendingActivateModuleId(null)}
        />
        <ManageModulesModal
          open={manageModulesOpen}
          unlockedModules={unlockedModules}
          swapStatus={moduleSwapStatus}
          maxModules={maxModules}
          nextBilling={nextBilling}
          onDeactivate={handleDeactivateModule}
          onUpgrade={() => { setManageModulesOpen(false); setAppView("plans"); }}
          onClose={() => setManageModulesOpen(false)}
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
    if (appView === "plans") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Plans onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    if (appView === "subscription") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><SubscriptionSettings onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} patients={patients} assessments={assessmentHistory} logs={logs} user={user} /></Suspense></ErrorBoundary>;
    if (appView === "agenda") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Agenda patients={patients} onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={navigateAppView} /></Suspense></ErrorBoundary>;
    if (appView === "financeiro") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Financeiro onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={navigateAppView} /></Suspense></ErrorBoundary>;
    if (appView === "integrations") return <ErrorBoundary><Suspense fallback={<LazyFallback />}><Integrations onNavigate={(v) => v === "back" ? setAppView("patients") : setAppView(v)} /></Suspense></ErrorBoundary>;
    const mod = getModule(subModule);
    const Comp = getLazyModuleComponent(subModule);
    if (mod && !canAccessModule(subModule)) {
      return (
        <ErrorBoundary>
          <PaywallModal
            open={true}
            mode="module" onClose={() => setSubModule(null)}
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
        <ErrorBoundary onReset={() => { setSubModule(null); setAppView("patients"); setPatientView(true); }}>
          <SubModuleLayout title={t(`moduleData.${mod.id}.title`, { defaultValue: mod.title })} onBack={() => { clearSelectedPatient(); setSubModule(null); }} theme={theme} onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")} onAgenda={() => setAppView("agenda")} onFinanceiro={() => setAppView("financeiro")} onSubscription={() => setAppView("subscription")} onSupport={() => setSupportOpen(true)} onLogout={handleLogout}>
            <Suspense fallback={<LazyFallback />}>
              {/* eslint-disable-next-line react-hooks/static-components -- lazy components are pre-created at module registration and cached; identity is stable */}
              <Comp key={subModule}
                user={user}
                students={filteredPatients}
                allPatients={patients}
                logs={logs}
                currentModuleId={subModule}
                student={pt}
                onSelectStudent={selectPatient}
                onAddStudent={addPatient}
                onUpdateStudent={up}
                onDeleteStudent={deletePatient}
                onUpdateStudentById={updatePatientById}
                plan={plan}
                cloudAiPresence={cloudAiPresence}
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
            <SupportModal
              isOpen={supportOpen}
              onClose={() => setSupportOpen(false)}
              userEmail={user?.email}
              userName={user?.nome}
            />
          </SubModuleLayout>
        </ErrorBoundary>
      );
    }
  }

  if (appView === "agenda") return (
    <ErrorBoundary onReset={() => { setSubModule(null); setAppView("patients"); setPatientView(true); }}><Suspense fallback={<LazyFallback />}>
      <Agenda patients={patients} onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={navigateAppView} />
    </Suspense></ErrorBoundary>
  );
  if (appView === "financeiro") return (
    <ErrorBoundary onReset={() => { setSubModule(null); setAppView("patients"); setPatientView(true); }}><Suspense fallback={<LazyFallback />}>
      <Financeiro onNavigateToPatient={navigateToPatientFromAgenda} onNavigate={navigateAppView} />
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
        <PatientList
          patients={patients}
          onSelect={selectPatient}
          onAdd={addPatient}
          onLogout={handleLogout}
          onAgenda={() => setAppView("agenda")}
          onViewChange={(v) => setAppView(v)}
          onSupport={() => setSupportOpen(true)}
          user={user}
          assessmentHistory={assessmentHistory}
          logs={logs}
          cloudAiPresence={cloudAiPresence}
          onDelete={deletePatient}
          onDashboard={goToDashboard}
          plan={plan}
          theme={theme}
          onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")}
          noHeader={subModule === "ortopedica"}
          onUpdatePatientById={updatePatientById}
        />
        <PaywallModal open={paywallOpen} mode={paywallMode} onClose={() => setPaywallOpen(false)}
          featureName={paywallFeature.name} featureDesc={paywallFeature.desc}
          onUpgrade={() => { setPaywallOpen(false); setAppView("plans"); }} /> {renderExpressModal()}
        <SupportModal
          isOpen={supportOpen}
          onClose={() => setSupportOpen(false)}
          userEmail={user?.email}
          userName={user?.nome}
        />
      </ErrorBoundary>
    );
    if (subModule === "ortopedica") {
      const mod = getModule("ortopedica");
      return (
        <ErrorBoundary key="ortopedica">
          <SubModuleLayout title={t("moduleData.ortopedica.title", { defaultValue: mod?.title || "Fisioterapia Ortopédica" })} onBack={() => setSubModule(null)} theme={theme} onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")} onAgenda={() => setAppView("agenda")} onFinanceiro={() => setAppView("financeiro")} onSubscription={() => setAppView("subscription")} onSupport={() => setSupportOpen(true)} onLogout={handleLogout}> {content}
          </SubModuleLayout>
        </ErrorBoundary>
      );
    }
    return content;
  }

  const paywallModal = (
    <PaywallModal open={paywallOpen} mode={paywallMode} onClose={() => setPaywallOpen(false)}
      featureName={paywallFeature.name} featureDesc={paywallFeature.desc}
      onUpgrade={() => { setPaywallOpen(false); setAppView("plans"); }} />
  );

  function renderExpressModal() {
    return showExpressModal ? (
      <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
        <div style={{ background: "var(--surface)", border: `1px solid ${C.amber}`, borderRadius: 16, padding: "26px 28px", maxWidth: 460, width: "90%", textAlign: "center", fontFamily: F, boxShadow: "var(--shadow-hover)" }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: C.amberBg, color: C.amber, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
            <Zap size={22} strokeWidth={1.75} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.text, marginBottom: 8 }}>Atendimento Express Detectado</div>
          <div style={{ fontSize: 13, color: C.textSub, lineHeight: 1.6, marginBottom: 18 }}> Este paciente possui uma avaliação <strong>Express</strong> recente.
            Deseja realizar a <strong>Evolução Completa</strong> e preencher os dados omitidos?
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button onClick={() => { setShowExpressModal(false); }} style={ghostBtn({ padding: "10px 18px" })}> Não, manter Express
            </button>
            <button onClick={completeExpressEvaluation} style={primaryBtn({ padding: "10px 18px" })}> Realizar Evolução Completa
            </button>
          </div>
        </div>
      </div>
    ) : null;
  }

  const OrthopedicsComp = getLazyModuleComponent("ortopedica");
  return (
    <ErrorBoundary onReset={() => { setSubModule(null); setAppView("patients"); setPatientView(true); }}>
      <Suspense fallback={<LazyFallback />}> {OrthopedicsComp && (
          /* eslint-disable-next-line react-hooks/static-components -- lazy components are pre-created at module registration and cached; identity is stable */
          <OrthopedicsComp
            user={user}
            pt={pt}
            up={up}
            regiao={regiao}
            setRegiao={setRegiao}
            tab={tab}
            setTab={setTab}
            assessmentHistory={assessmentHistory}
          cloudAiPresence={cloudAiPresence}
            setAssessmentHistory={setAssessmentHistory}
            logs={logs}
            setLogs={setLogs}
            onPersistAssessment={persistNewAssessment}
            onPersistLog={persistNewLog}
            isExpress={isExpress}
            setIsExpress={setIsExpress}
            saveExpressAssessment={saveExpressAssessment}
            plan={plan}
            planLabel={planLabel}
            canUseFeature={canUseFeature}
            tryFeature={tryFeature}
            onUpgrade={() => setAppView("plans")}
            useAI={consumeAI}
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
            theme={theme}
            onToggleTheme={() => setTheme(t => t === "dark" ? "light" : "dark")}
            onBackToModules={() => { clearSelectedPatient(); setPatientView(true); setSubModule(null); }}
            onLogout={handleLogout}
            paywallModal={paywallModal}
            expressModal={renderExpressModal()}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}
