import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, AlertTriangle, RotateCcw } from "lucide-react";
import { GonioRow, MRCRow, JOINTS, MVMT, MUSCLES, AudioField } from "../components";
import { AI_LIMITS, AI_OVERAGE } from "../data/plans";
import { evaluateTrialStatus } from "../core/licensing/moduleEntitlements";
import { isTrialReadOnly } from "../core/licensing/trialWriteGuard";
import { useClinicalEnhancer } from "../core/ehr/useClinicalEnhancer";
import { useClinicalAI } from "../core/ai/useClinicalAI";
import { getModuleProtocol } from "../core/protocols/protocolRegistry";
import { normalizeEHRModuleKey } from "../core/ehr/clinicalRecordStore";
import { buildExecutiveSummaryAndNextSteps, buildModuleReportHTML, buildSessionFieldRows, escapeHtml, extractSpecialTestsRows, formatDateBR, formatDecimalBR, formatEnNumericText, formatEva, formatScaleScore, isEnglishLang, renderClinicalAiToHtml, resolveScaleInterpretation, safeList, safeText, sanitizeAiForReport, sanitizeCrefitoDisplay, sanitizeGlasgowInText, sessaoLabel, sortLogsChronological, stripInternalAiMarkersFromClinicalOutput, todayBR, translateCifHeading, translateClinicalTerm } from "../core/reports/reportSanitizer";
import GuidedEvolutionPanel from "./GuidedEvolutionPanel";
import EvolutionStructuredFields from "./EvolutionStructuredFields";
import BeforeAfterPhotosSection from "./BeforeAfterPhotosSection";
import EvolutionCharts from "./EvolutionCharts";
import { readOrExtractStructuredPlan } from "../core/ai/aiService";
import { buildSessionChecklistFromPlan } from "../core/evolution/structuredPlan";
import {
  mapChecklistToCategories,
  matchProcedureTagsForItem,
  buildDosePatchFromItem,
  buildPreFilledSessionPatch,
} from "../core/evolution/panelMapping";
import { groupCifByDomain } from "../data/cifEngine";
import { AI_CLINICAL_DISCLAIMER_EN, AI_CLINICAL_DISCLAIMER_PT } from "../config/site";
import { getSasyraLogoPrintSvg } from "./SasyraLogo";
import { buildEvolutionWhatsAppText, buildReportWhatsAppText } from "../utils/whatsappShare";
import { formatShortHash } from "../utils/integrityHash";
import ClinicalAiFormattedText from "./ClinicalAiFormattedText";
import WhatsAppShareModal from "./WhatsAppShareModal";

const STYLE = {
  evaColor: (v) => v <= 3 ? "#22c55e" : v <= 6 ? "#eab308" : "#ef4444",
};

function TagSelect({ options, value, onChange, colors }) {
  const toggle = (v) => onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v]);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}> {options.map((o) => {
        const v = o.value || o, l = o.label || o, active = value.includes(v);
        return (
          <button key={v} type="button" onClick={() => toggle(v)}
            style={{
              background: active ? `${colors.accent}18` : colors.surface,
              border: `1px solid ${active ? colors.accent + "50" : colors.border}`,
              color: active ? colors.accent : colors.textMuted,
              borderRadius: 10, padding: "6px 14px", fontSize: 12,
              fontWeight: active ? 700 : 400, cursor: "pointer",
              fontFamily: colors.font || "'Inter',sans-serif",
              transition: "all 0.12s",
            }}> {active && ""}{l}
          </button>
        );
      })}
    </div>
  );
}

function EvaSlider({ label, value, onChange, colors }) {
  const isDefined = value !== null && value !== undefined && value !== "" && value !== 0;
  const safeVal = isDefined ? Number(value) : 0;
  const c = STYLE.evaColor(safeVal);
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub }}>{label}</span>
        <span style={{ fontSize: 18, fontWeight: 900, color: c, lineHeight: 1 }}>{isDefined ? value : "—"}<span style={{ fontSize: 10, fontWeight: 400, color: colors.textMuted }}>/10</span></span>
      </div>
      <input key={isDefined ? "eva-defined" : "eva-empty"} type="range" min={0} max={10} value={safeVal} onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: c, height: 6, borderRadius: 3 }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: colors.textDim, marginTop: 1 }}>
        <span>Sem dor</span><span>Máxima</span>
      </div>
    </div>
  );
}

function loadSub() {
  try {
    const d = localStorage.getItem("sasyra_subscription");
    if (d) return JSON.parse(d);
  } catch {}
  return { plan: "avulso", aiAnalysesUsed: 0, aiPeriodStart: "", aiExpansion: null };
}

function monthKey() { return new Date().toISOString().slice(0, 7); }

function readQuota() {
  const sub = loadSub();
  const baseLimit = AI_LIMITS[sub.plan] || 0;
  const expLimit = sub.aiExpansion?.analyses || 0;
  const aiLimit = baseLimit + expLimit;
  const curMonth = monthKey();
  const used = sub.aiPeriodStart !== curMonth ? 0 : (sub.aiAnalysesUsed || 0);
  const remaining = Math.max(0, aiLimit - used);
  return { sub, plan: sub.plan, aiAnalysesUsed: used, aiLimit, remaining };
}

function consumeQuota() {
  const sub = loadSub();
  const curMonth = monthKey();
  const used = sub.aiPeriodStart !== curMonth ? 0 : (sub.aiAnalysesUsed || 0);
  sub.aiAnalysesUsed = used + 1;
  sub.aiPeriodStart = curMonth;
  localStorage.setItem("sasyra_subscription", JSON.stringify(sub));
  window.dispatchEvent(new CustomEvent("sasyra-sub-changed"));
  return sub;
}

function addInvoice(amount, desc) {
  const sub = loadSub();
  sub.invoices = [...(sub.invoices || []), { amount, date: new Date().toISOString(), status: "Pago", desc }];
  localStorage.setItem("sasyra_subscription", JSON.stringify(sub));
  window.dispatchEvent(new CustomEvent("sasyra-sub-changed"));
}

export function useEnhancer(moduleName, studentId, storageKey) {
  const legacyKey = storageKey || `${moduleName}_enhancer_${studentId}`;
  const ehr = useClinicalEnhancer(moduleName, studentId, legacyKey);

  const quotaHandler = useCallback(({ moduleId, forceOverage = false, phase = "check", result = null }) => {
    const sub = loadSub();
    if (sub.plan === "trial") {
      const trial = evaluateTrialStatus(sub);
      if (phase === "check") {
        if (!trial.canRunEvaluation) {
          return {
            allowed: false,
            reason: trial.expiredByTime
              ? "Período de 7 dias do Trial Gratuito encerrado. Assine um plano para continuar usando a IA."
              : "Limite de 5 avaliações completas do Trial Gratuito atingido. Assine um plano para desbloquear novas análises.",
          };
        }
        return { allowed: true, deferredCommit: true };
      }
      if (phase === "commit") {
        if (result?.fallback) {
          return { allowed: true, skipped: true };
        }
        if (result?.quota && typeof result.quota.used === "number") {
          return { allowed: true, synced: true };
        }
        const curMonth = monthKey();
        const used = sub.aiPeriodStart !== curMonth ? 0 : (sub.aiAnalysesUsed || 0);
        sub.aiAnalysesUsed = used + 1;
        sub.trialEvaluationsUsed = (sub.trialEvaluationsUsed || 0) + 1;
        sub.aiPeriodStart = curMonth;
        localStorage.setItem("sasyra_subscription", JSON.stringify(sub));
        window.dispatchEvent(new CustomEvent("sasyra-sub-changed"));
      }
      return { allowed: true };
    }

    const { plan, remaining } = readQuota();
    const baseLimit = AI_LIMITS[plan] || 0;
    const overage = AI_OVERAGE[plan] || AI_OVERAGE.avulso;

    if (phase === "check") {
      return { allowed: true, deferredCommit: true };
    }
    if (phase === "commit" && result?.fallback) {
      return { allowed: true, skipped: true };
    }
    if (phase === "commit" && result?.quota && typeof result.quota.used === "number") {
      return { allowed: true, synced: true };
    }

    if (remaining > 0 && baseLimit > 0) {
      consumeQuota();
      return { allowed: true };
    }
    if (!forceOverage && (plan === "avulso" || remaining <= 0)) {
      addInvoice(overage.pricePerAnalysis, `1 análise avulsa/extra IA (${moduleId}) — R$ ${overage.pricePerAnalysis.toFixed(2)}`);
      return { allowed: true };
    }
    addInvoice(overage.pricePerAnalysis, `1 análise extra IA (${moduleId}) — R$ ${overage.pricePerAnalysis.toFixed(2)}`);
    return { allowed: true };
  }, []);

  const ai = useClinicalAI({
    moduleId: moduleName,
    specialty: moduleName,
    patientId: studentId,
    legacyStorageKey: legacyKey,
    quotaHandler,
  });

  return {
    pain: ehr.pain,
    setPain: ehr.setPain,
    logs: ehr.logs,
    addLog: ehr.addLog,
    updateLog: ehr.updateLog,
    setLogs: ehr.setLogs,
    redFlags: ehr.redFlags,
    setRedFlags: ehr.setRedFlags,
    aiRes: ai.aiRes,
    setAiRes: ai.setAiRes,
    runAI: (opts) => {
      const flags = Array.isArray(ehr.redFlags) ? ehr.redFlags : [];
      if (opts && typeof opts === "object") {
        return ai.runAI({ redFlags: flags, ...opts });
      }
      if (typeof opts === "string") {
        return ai.runAI({ summaryText: opts, redFlags: flags });
      }
      return ai.runAI(opts);
    },
    aiLoading: ai.loading,
    aiRecovering: ai.recovering,
    aiProgress: ai.progressStage,
    aiError: ai.error,
    aiFallback: ai.fallback,
  };
}

export function PainSection({ pain, setPain, colors }) {
  return (
    <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "20px 22px", marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 16px", fontSize: 14, fontWeight: 700, color: colors.text, display: "flex", alignItems: "center", gap: 8 }}>
        <span></span> Dor e Funcionalidade
      </h3>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <EvaSlider label="EVA — Movimento" value={pain.evaMov} onChange={(v) => setPain(p => ({ ...p, evaMov: v }))} colors={colors} />
        <EvaSlider label="EVA — Repouso" value={pain.evaRep} onChange={(v) => setPain(p => ({ ...p, evaRep: v }))} colors={colors} />
      </div>
      <div style={{ marginTop: 16 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Localização da dor</span>
        <TagSelect options={["Cervical", "Torácica", "Lombar", "Ombro", "Braço", "Cotovelo", "Antebraço", "Punho/Mão", "Quadril", "Joelho", "Perna", "Tornozelo/Pé", "Cabeça", "Abdome"]}
          value={pain.localDor} onChange={(v) => setPain(p => ({ ...p, localDor: v }))} colors={colors} />
      </div>
      <div style={{ marginTop: 12 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Caráter</span>
        <TagSelect options={["Latejante", "Queimação", "Pontada", "Pressão", "Facada", "Formigamento", "Peso", "Cãibra", "Choques"]}
          value={pain.caraterDor} onChange={(v) => setPain(p => ({ ...p, caraterDor: v }))} colors={colors} />
      </div>
      <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Fatores de melhora</span>
          <TagSelect options={["Repouso", "Calor", "Frio", "Movimento", "Analgésico", "Posição específica"]}
            value={pain.melhora} onChange={(v) => setPain(p => ({ ...p, melhora: v }))} colors={colors} />
        </div>
        <div>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Fatores de piora</span>
          <TagSelect options={["Movimento", "Carga", "Postura", "Frio", "Stress", "Noite", "Trabalho", "Após atividade"]}
            value={pain.piora} onChange={(v) => setPain(p => ({ ...p, piora: v }))} colors={colors} />
        </div>
      </div>
    </div>
  );
}

export function RedFlagsSection({ redFlags, setRedFlags, flags, colors }) {
  const toggle = (f) => setRedFlags(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f]);
  return (
    <div style={{ background: colors.redBg || "rgba(239,68,68,0.06)", border: `1px solid ${colors.red || "#ef4444"}40`, borderRadius: 14, padding: "16px 20px", marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 16 }}>Red Flag: </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: colors.red || "#ef4444", textTransform: "uppercase", letterSpacing: "0.08em" }}>Red Flags — Investigar antes de prosseguir</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}> {flags.map((f) => (
          <button key={f} type="button" onClick={() => toggle(f)}
            style={{
              background: redFlags.includes(f) ? `${colors.red || "#ef4444"}18` : "transparent",
              border: `1px solid ${redFlags.includes(f) ? (colors.red || "#ef4444") + "50" : colors.border}`,
              color: redFlags.includes(f) ? (colors.red || "#ef4444") : colors.textMuted,
              borderRadius: 10, padding: "5px 12px", fontSize: 11,
              fontWeight: redFlags.includes(f) ? 700 : 400, cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif",
            }}> {f}{redFlags.includes(f) ? " Alerta: " : ""}
          </button>
        ))}
      </div>
    </div>
  );
}

import { PROCEDIMENTOS_CATEGORIES } from "../data/orthoKnowledgeBase";

function ProcedimentosCategorizados({ value, onChange, colors, categories, highlightedCategories = [], structuredDetails = {}, onChangeCategoryDetails = null }) {
  const cats = categories || PROCEDIMENTOS_CATEGORIES;
  const [expanded, setExpanded] = useState([]);
  const highlightKey = (highlightedCategories || []).join("|");
  useEffect(() => {
    if (!highlightKey) return;
    setExpanded((prev) => Array.from(new Set([...prev, ...highlightedCategories])));
  }, [highlightKey]);
  return (
    <div> {cats.map(cat => {
        const open = expanded.includes(cat.category);
        const isHighlighted = highlightedCategories.includes(cat.category);
        const catSd = (structuredDetails.byCategory && structuredDetails.byCategory[cat.category]) || {};
        return (
          <div key={cat.category} style={{ marginBottom: 6 }}>
            <div onClick={() => setExpanded(p => open ? p.filter(x => x !== cat.category) : [...p, cat.category])}
              style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", padding: "8px 10px", background: colors.surface, border: isHighlighted ? "1.5px solid rgba(34, 197, 94, 0.55)" : `1px solid ${colors.border}`, borderRadius: 8, userSelect: "none" }}>
              <span style={{ fontSize: 10, color: colors.textMuted, transition: "transform 0.15s", transform: open ? "rotate(90deg)" : "rotate(0deg)" }}>▶</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: colors.text, flex: 1 }}>{cat.category}</span>
              {isHighlighted && (
                <span style={{ fontSize: 9, fontWeight: 800, padding: "2px 6px", borderRadius: 999, background: "rgba(34, 197, 94, 0.14)", color: "#15803d" }}>Roteiro</span>
              )}
              <span style={{ fontSize: 10, color: colors.textMuted }}>{cat.items.length} procedimento{cat.items.length > 1 ? "s" : ""}</span>
            </div> {open && (
              <div style={{ padding: "8px 4px 4px 10px" }}>
                <TagSelect options={cat.items} value={value} onChange={onChange} colors={colors} />
                {isHighlighted && onChangeCategoryDetails && (
                  <div style={{ marginTop: 8, padding: "8px 10px", background: colors.cardAlt || colors.surface, border: `1px solid ${colors.border}`, borderRadius: 8, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 6 }}>
                    <input type="text" placeholder="Exercício / intervenção" value={catSd.exercicio || ""} onChange={e => onChangeCategoryDetails(cat.category, "exercicio", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px" }} />
                    <input type="text" placeholder="Séries" value={catSd.series || ""} onChange={e => onChangeCategoryDetails(cat.category, "series", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px" }} />
                    <input type="text" placeholder="Reps" value={catSd.repeticoes || ""} onChange={e => onChangeCategoryDetails(cat.category, "repeticoes", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px" }} />
                    <input type="text" placeholder="Carga" value={catSd.carga || ""} onChange={e => onChangeCategoryDetails(cat.category, "carga", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px" }} />
                    <input type="text" placeholder="Dor (0-10)" value={catSd.dorDurante ?? ""} onChange={e => onChangeCategoryDetails(cat.category, "dorDurante", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px" }} />
                    {cat.category === "Terapia Manual" && (
                      <input type="text" placeholder="Grau / técnica / dose manual" value={catSd.manualTecnicaGrauDose || ""} onChange={e => onChangeCategoryDetails(cat.category, "manualTecnicaGrauDose", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px", gridColumn: "1 / -1" }} />
                    )}
                    {(cat.category === "Eletroterapia" || cat.category === "Termoterapia") && (
                      <input type="text" placeholder="Parâmetros (Hz / µs / min / temp.)" value={catSd.eletroTermoParametros || ""} onChange={e => onChangeCategoryDetails(cat.category, "eletroTermoParametros", e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "6px 8px", gridColumn: "1 / -1" }} />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function SessionLogSection({ logs, addLog, updateLog = null, setLogs = null, onDirtyChange = null, colors, sessionLabel = "Sessão", proceduresCategories, specialty, extensions, defaultExpanded, pain, setPain, patientName = "", patientPhone = "", moduleLabel = "", canExportFullReport = null, onPaywallExport = null, patientId = null, assessmentId = null, aiRes = "", baselineAssessment = null }) {
  const { i18n } = useTranslation();
  const [showForm, setShowForm] = useState(defaultExpanded || false);
  const [waSessionModal, setWaSessionModal] = useState({ open: false, text: "", title: "" });
  const clinicianMeta = readStoredClinician() || {};
  const canExport = canExportFullReport == null ? evaluateTrialStatus(loadSub()).canExportFullReport : canExportFullReport;
  const resolvedExtensions = extensions || getModuleProtocol(normalizeEHRModuleKey(specialty))?.sessionExtensions || [];
  const hasNeuroFields = specialty === "neuro" || resolvedExtensions.includes("masSession");
  const neuroBase = hasNeuroFields ? { fadiga: 0, tonusHoje: "", queixaDia: "", toleranciaOrtostatica: "", fadigaCentral: [], pa: "", heartRate: "", spo2: "", masSession: {} } : {};
  const emptyLogForm = { data: todayBR(), eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", adms: [], mrcs: [], structuredDetails: {}, photos: {}, ...neuroBase };
  const [f, setF] = useState(emptyLogForm);
  const [guidedEnabled, setGuidedEnabled] = useState(false);
  const [guidedItems, setGuidedItems] = useState([]);
  const [editLogId, setEditLogId] = useState(null);
  const [editingLog, setEditingLog] = useState(null);

  useEffect(() => {
    if (typeof onDirtyChange !== "function") return;
    const hasDraft = Boolean(
      (f.eva !== "" && f.eva != null) ||
      (Array.isArray(f.procedimentos) && f.procedimentos.length > 0) ||
      String(f.resposta || "").trim() ||
      String(f.evolucao || "").trim() ||
      String(f.metas || "").trim() ||
      (f.structuredDetails && Object.values(f.structuredDetails).some((v) => v && (typeof v !== "object" || Object.values(v).some(Boolean)))) ||
      guidedItems.length > 0
    );
    onDirtyChange(hasDraft);
  }, [f, guidedItems, onDirtyChange]);

  const activeCategories = proceduresCategories || PROCEDIMENTOS_CATEGORIES;
  const guidedCategories = guidedEnabled ? mapChecklistToCategories(guidedItems, activeCategories) : [];

  const handleGuidedItemsChange = (nextItems) => {
    setGuidedItems(nextItems);
    const activeTags = new Set();
    let patchSource = null;
    for (const it of nextItems || []) {
      if (it.status === "feito" || it.status === "adaptado") {
        for (const tag of matchProcedureTagsForItem(it, activeCategories)) activeTags.add(tag);
        if (!patchSource) patchSource = it;
      }
    }
    const prevAutoTags = new Set();
    for (const it of guidedItems || []) {
      if (it.status === "feito" || it.status === "adaptado") {
        for (const tag of matchProcedureTagsForItem(it, activeCategories)) prevAutoTags.add(tag);
      }
    }
    setF((prev) => {
      const currentProcs = Array.isArray(prev.procedimentos) ? prev.procedimentos : [];
      const kept = currentProcs.filter((p) => !prevAutoTags.has(p) || activeTags.has(p));
      const mergedProcs = Array.from(new Set([...kept, ...activeTags]));
      const nextSd = patchSource ? buildDosePatchFromItem(patchSource, prev.structuredDetails) : prev.structuredDetails;
      return { ...prev, procedimentos: mergedProcs, structuredDetails: nextSd };
    });
  };

  const handleProcedimentosChange = (nextProcs) => {
    const prevProcs = Array.isArray(f.procedimentos) ? f.procedimentos : [];
    const added = (nextProcs || []).filter((p) => !prevProcs.includes(p));
    setF((p) => ({ ...p, procedimentos: nextProcs }));
    if (guidedEnabled && added.length > 0 && guidedItems.length > 0) {
      setGuidedItems((prev) =>
        prev.map((it) => {
          const itTags = matchProcedureTagsForItem(it, activeCategories);
          if (added.some((t) => itTags.includes(t)) && it.status !== "feito" && it.status !== "adaptado") {
            return { ...it, status: "feito" };
          }
          return it;
        })
      );
    }
  };

  const handleToggleGuided = (next) => {
    setGuidedEnabled(next);
    let activePlan = null;
    let activeItems = guidedItems;
    if (next) {
      activePlan = readOrExtractStructuredPlan(specialty || "geral", patientId, assessmentId, aiRes);
      if (guidedItems.length === 0 && activePlan) {
        activeItems = buildSessionChecklistFromPlan(activePlan);
        setGuidedItems(activeItems);
      }
    }
    if (next && (activeItems.length > 0 || activePlan)) {
      setF((prev) => {
        const patch = buildPreFilledSessionPatch(activeItems, activeCategories, prev.procedimentos, prev.structuredDetails, activePlan);
        return { ...prev, procedimentos: patch.procedimentos, structuredDetails: patch.structuredDetails };
      });
    }
  };

  const startEditLog = (log) => {
    const nextSd = log.structuredDetails && typeof log.structuredDetails === "object" ? log.structuredDetails : {};
    const nextChecklist = Array.isArray(log.guidedChecklist) ? log.guidedChecklist : [];
    const nextPhotos = log.photos && typeof log.photos === "object" ? log.photos : {};
    setEditingLog(log);
    setEditLogId(log.id);
    setGuidedItems(nextChecklist);
    setGuidedEnabled(nextChecklist.length > 0);
    setF({
      data: log.data || log.date || todayBR(),
      eva: log.eva ?? "",
      procedimentos: Array.isArray(log.procedimentos) ? log.procedimentos : [],
      resposta: log.resposta || "",
      evolucao: log.evolucao || "",
      metas: log.metas || "",
      adms: Array.isArray(log.adms) ? log.adms : [],
      mrcs: Array.isArray(log.mrcs) ? log.mrcs : [],
      structuredDetails: nextSd,
      photos: nextPhotos,
      ...(hasNeuroFields ? {
        fadiga: log.fadiga ?? 0,
        tonusHoje: log.tonusHoje || "",
        queixaDia: log.queixaDia || "",
        toleranciaOrtostatica: log.toleranciaOrtostatica || "",
        fadigaCentral: Array.isArray(log.fadigaCentral) ? log.fadigaCentral : [],
        pa: log.pa || "",
        heartRate: log.heartRate || "",
        spo2: log.spo2 || "",
        masSession: log.masSession && typeof log.masSession === "object" ? log.masSession : {},
      } : {}),
    });
    setShowForm(true);
  };

  const cancelEditLog = () => {
    setEditLogId(null);
    setEditingLog(null);
    setF(emptyLogForm);
    setGuidedItems([]);
    setGuidedEnabled(false);
    setShowForm(Boolean(defaultExpanded));
  };

  const handleSave = async () => {
    const payload = { ...f, guidedChecklist: guidedItems, phaseWorked: f.structuredDetails?.phaseWorked || "" };
    if (editLogId && editingLog) {
      if (typeof updateLog === "function") {
        const res = await updateLog(editLogId, payload);
        if (res === null || res === false) return false;
      } else if (typeof setLogs === "function") {
        setLogs((prev) => (Array.isArray(prev) ? prev.map((l) => (l.id === editLogId ? { ...l, ...payload, updatedAt: new Date().toISOString() } : l)) : prev));
      }
      setEditLogId(null);
      setEditingLog(null);
    } else if (typeof addLog === "function") {
      const res = await addLog(payload);
      if (res === null || res === false) return false;
    }
    setF(emptyLogForm);
    setGuidedItems([]);
    setGuidedEnabled(false);
    setShowForm(false);
    return true;
  };

  return (
    <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "20px 22px", marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 16px", fontSize: 14, fontWeight: 700, color: colors.text, display: "flex", alignItems: "center", gap: 8 }}>
        <span></span> {sessionLabel === "Evolução" ? "Registro de Evoluções" : "Registro de Sessões"}
      </h3> {!showForm ? (
        <button type="button" onClick={() => setShowForm(true)}
          style={{
            background: colors.accent || colors.green, color: "#fff", border: "none",
            borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 700,
            cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif",
          }}> + Nova {sessionLabel}
        </button>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <GuidedEvolutionPanel
            plan={guidedEnabled ? readOrExtractStructuredPlan(specialty || "geral", patientId, assessmentId, aiRes) : null}
            enabled={guidedEnabled}
            onToggle={handleToggleGuided}
            items={guidedItems}
            onChangeItems={handleGuidedItemsChange}
            accent={colors.accent || colors.green}
          />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div>
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Data</span>
              <input type="date" value={f.data} onChange={e => setF(p => ({ ...p, data: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, color: colors.text, fontSize: 13, padding: "9px 12px", outline: "none", fontFamily: colors.font || "'Inter',sans-serif" }} />
            </div>
            <EvaSlider label="EVA da sessão" value={f.eva} onChange={(v) => setF(p => ({ ...p, eva: v }))} colors={colors} />
            <div>
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Resposta</span>
              <select value={f.resposta} onChange={e => setF(p => ({ ...p, resposta: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, color: colors.text, fontSize: 12, padding: "9px 12px", outline: "none", cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif" }}>
                <option value="">Selecionar…</option> {["Excelente melhora", "Boa melhora", "Melhora parcial", "Sem melhora", "Piora", "Intercorrência"].map(o =><option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div> {/* ── Extensões de Sessão (dirigido por protocolo/extensões) ── */}
          {hasNeuroFields && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, background: colors.card, borderRadius: 10, padding: "12px 14px", border: `1px solid ${colors.border}` }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, letterSpacing: "0.06em", textTransform: "uppercase" }}> Status de Entrada — Avaliação Neurológica</div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Flutuação diária de tônus</span>
                  <select value={f.tonusHoje} onChange={e => setF(p => ({ ...p, tonusHoje: e.target.value }))}
                    style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, color: colors.text, fontSize: 12, padding: "9px 12px", outline: "none", cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif" }}>
                    <option value="">Selecionar…</option> {["Normal", "Aumentado", "Reduzido", "Variável"].map(o =><option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Tolerância ortostática</span>
                  <select value={f.toleranciaOrtostatica} onChange={e => setF(p => ({ ...p, toleranciaOrtostatica: e.target.value }))}
                    style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, color: colors.text, fontSize: 12, padding: "9px 12px", outline: "none", cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif" }}>
                    <option value="">Selecionar…</option> {["Boa", "Regular", "Limitada", "Intolerante"].map(o =><option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Nível de fadiga — {f.fadiga || 0}/10</span>
                <input type="range" min={0} max={10} value={f.fadiga || 0} onChange={e => setF(p => ({ ...p, fadiga: Number(e.target.value) }))}
                  style={{ width: "100%", accentColor: (f.fadiga || 0) <= 3 ? "#4ADE80" : (f.fadiga || 0) <= 6 ? "#FBBF24" : "#F87171", height: 6, borderRadius: 3 }} />
              </div>

              <div>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Queixa do dia</span>
                <input value={f.queixaDia} onChange={e => setF(p => ({ ...p, queixaDia: e.target.value }))}
                  placeholder="Relato do paciente sobre o dia..." style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, color: colors.text, fontSize: 13, padding: "10px 12px", outline: "none", fontFamily: colors.font || "'Inter',sans-serif" }} />
              </div>

              <div>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Sinais de fadiga central</span>
                <TagSelect options={["Bocejo", "Dormência", "Irritabilidade", "Perda de atenção", "Cefaleia", "Nenhum"]} value={f.fadigaCentral} onChange={v => setF(p => ({ ...p, fadigaCentral: v }))} colors={colors} />
              </div> {/* Vitais */}
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6 }}> Sinais Vitais</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}> {[
                    { k: "pa", label: "PA (mmHg)", placeholder: "Ex: 120x80", alert: (v) => { if (!v) return null; const [s, d] = (v || "").split(/[xX/]/).map(Number); if (!s || !d) return null; if (s < 90 || d < 60) return { color: "#F87171", text: "Hipotensão" }; if (s > 140 || d > 90) return { color: "#F87171", text: "Hipertensão" }; return s > 130 || d > 85 ? { color: "#FBBF24", text: "Elevado" } : null; } },
                    { k: "heartRate", label: "FC (bpm)", placeholder: "Ex: 72", type: "number", alert: (v) => { const n = Number(v); if (!n) return null; if (n < 50 || n > 120) return { color: "#F87171", text: "Alerta" }; if (n < 60 || n > 100) return { color: "#FBBF24", text: "Atenção" }; return null; } },
                    { k: "spo2", label: "SpO₂ (%)", placeholder: "Ex: 98", type: "number", alert: (v) => { const n = Number(v); if (!n) return null; if (n < 90) return { color: "#F87171", text: "Hipoxemia" }; if (n < 95) return { color: "#FBBF24", text: "Baixo" }; return null; } },
                  ].map(({ k, label, placeholder, type, alert: al }) => {
                    const a = al(f[k]);
                    return (
                      <div key={k}>
                        <span style={{ fontSize: 9, fontWeight: 700, color: colors.textSub, marginBottom: 3, display: "block" }}>{label}</span>
                        <input type={type || "text"} value={f[k] ?? ""} onChange={e => setF(p => ({ ...p, [k]: e.target.value }))} placeholder={placeholder}
                          style={{ width: "100%", boxSizing: "border-box", background: colors.surface, border: `1.5px solid ${a ? a.color : colors.border}`, borderRadius: 10, color: colors.text, fontSize: 12, padding: "7px 8px", outline: "none", fontFamily: colors.font || "'Inter',sans-serif", textAlign: "center" }} /> {a && <span style={{ fontSize: 8, fontWeight: 700, color: a.color, display: "block", marginTop: 2 }}>{a.text}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/*  Dor e Funcionalidade — colapsado */}
          {hasNeuroFields && pain && setPain && (
            <div style={{ background: colors.card, borderRadius: 10, border: `1px solid ${colors.border}` }}>
              <div onClick={() => setF(p => ({ ...p, _showPain: !p._showPain }))}
                style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", padding: "10px 14px", userSelect: "none" }}>
                <span style={{ fontSize: 10, color: colors.textMuted, transition: "transform 0.15s", transform: f._showPain ? "rotate(90deg)" : "rotate(0deg)" }}>▶</span>
                <span style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", flex: 1 }}> Dor e Funcionalidade</span>
              </div> {f._showPain && (
                <div style={{ padding: "0 14px 12px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <EvaSlider label="EVA — Movimento" value={pain.evaMov} onChange={(v) => setPain(p => ({ ...p, evaMov: v }))} colors={colors} />
                    <EvaSlider label="EVA — Repouso" value={pain.evaRep} onChange={(v) => setPain(p => ({ ...p, evaRep: v }))} colors={colors} />
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: colors.textSub, marginBottom: 4, display: "block" }}>Localização da dor</span>
                    <TagSelect options={["Cervical", "Torácica", "Lombar", "Ombro", "Braço", "Cotovelo", "Antebraço", "Punho/Mão", "Quadril", "Joelho", "Perna", "Tornozelo/Pé", "Cabeça", "Abdome"]}
                      value={pain.localDor} onChange={(v) => setPain(p => ({ ...p, localDor: v }))} colors={colors} />
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: colors.textSub, marginBottom: 4, display: "block" }}>Caráter</span>
                    <TagSelect options={["Latejante", "Queimação", "Pontada", "Pressão", "Facada", "Formigamento", "Peso", "Cãibra", "Choques"]}
                      value={pain.caraterDor} onChange={(v) => setPain(p => ({ ...p, caraterDor: v }))} colors={colors} />
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Procedimentos realizados</span>
            <ProcedimentosCategorizados
              value={f.procedimentos}
              onChange={handleProcedimentosChange}
              colors={colors}
              categories={proceduresCategories}
              highlightedCategories={guidedCategories}
              structuredDetails={f.structuredDetails || {}}
              onChangeCategoryDetails={(catName, k, val) => setF((p) => {
                const prevSd = p.structuredDetails || {};
                const prevByCat = prevSd.byCategory || {};
                const nextCat = { ...(prevByCat[catName] || {}), [k]: val };
                const topSync = {};
                if (k === "manualTecnicaGrauDose") topSync.manualTecnicaGrauDose = val;
                if (k === "eletroTermoParametros") topSync.eletroTermoParametros = val;
                if (catName === "Cinesioterapia e Exercícios" && ["exercicio", "series", "repeticoes", "carga", "dorDurante"].includes(k)) {
                  topSync[k] = val;
                }
                return { ...p, structuredDetails: { ...prevSd, ...topSync, byCategory: { ...prevByCat, [catName]: nextCat } } };
              })}
            />
          </div>
          <div>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Evolução / Observação</span>
            <AudioField value={f.evolucao} rows={2} onChange={(v) => setF(p => ({ ...p, evolucao: typeof v === "function" ? v(p.evolucao) : v }))} placeholder="Evolução clínica, resposta ao tratamento..." />
          </div>
          <div>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 5, display: "block" }}>Meta para próxima {sessionLabel.toLowerCase()}</span>
            <AudioField value={f.metas} rows={2} onChange={(v) => setF(p => ({ ...p, metas: typeof v === "function" ? v(p.metas) : v }))} placeholder="Critérios de progressão, nova carga..." />
          </div>

          <div style={{ display: "flex", gap: 14, marginTop: 4, marginBottom: 6 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", userSelect: "none" }}
              onClick={() => setF(p => ({ ...p, _showAdm: !p._showAdm }))}> ADM {f._showAdm ? "▲" : "▼"}
            </span>
            <span style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", userSelect: "none" }}
              onClick={() => setF(p => ({ ...p, _showMrc: !p._showMrc }))}> MRC {f._showMrc ? "▲" : "▼"}
            </span> {hasNeuroFields && (
              <span style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", userSelect: "none" }}
                onClick={() => setF(p => ({ ...p, _showMas: !p._showMas }))}> MAS {f._showMas ? "▲" : "▼"}
              </span>
            )}
          </div> {f._showAdm && (
            <div style={{ background: colors.card, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>Registrar ADM desta sessão</div> {f.adms.map((row, i) => (
                <GonioRow key={row._id || i} row={row} onUpdate={(u) => setF(p => {
                  const next = [...p.adms]; next[i] = u; return { ...p, adms: next };
                })} onRemove={() => setF(p => ({ ...p, adms: p.adms.filter((_, j) => j !== i) }))} />
              ))}
              <button onClick={() => setF(p => ({ ...p, adms: [...p.adms, { _id: Date.now() + Math.random(), joint: JOINTS[0], movement: Object.keys(MVMT)[0], value: "" }] }))}
                style={{ background: "transparent", border: `1px dashed ${colors.border}`, borderRadius: 8, padding: "6px 12px", fontSize: 11, color: colors.textMuted, cursor: "pointer", width: "100%", fontFamily: colors.font || "'Inter',sans-serif", marginTop: 4 }}> + ADM
              </button>
            </div>
          )}
          {f._showMrc && (
            <div style={{ background: colors.card, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>Registrar Força MRC desta sessão</div> {f.mrcs.map((row, i) => (
                <MRCRow key={row._id || i} row={row} onUpdate={(u) => setF(p => {
                  const next = [...p.mrcs]; next[i] = u; return { ...p, mrcs: next };
                })} onRemove={() => setF(p => ({ ...p, mrcs: p.mrcs.filter((_, j) => j !== i) }))} />
              ))}
              <button onClick={() => setF(p => ({ ...p, mrcs: [...p.mrcs, { _id: Date.now() + Math.random(), muscle: "", value: "" }] }))}
                style={{ background: "transparent", border: `1px dashed ${colors.border}`, borderRadius: 8, padding: "6px 12px", fontSize: 11, color: colors.textMuted, cursor: "pointer", width: "100%", fontFamily: colors.font || "'Inter',sans-serif", marginTop: 4 }}> + MRC
              </button>
            </div>
          )}
          {f._showMas && (
            <div style={{ background: colors.card, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: colors.textMuted, marginBottom: 6 }}>MAS — Espasticidade (0-4) — Abreviado</div> {[
                { id: "flexoresCotoveloD", label: "Flexores cotovelo D" },
                { id: "flexoresCotoveloE", label: "Flexores cotovelo E" },
                { id: "extensoresJoelhoD", label: "Extensores joelho D" },
                { id: "extensoresJoelhoE", label: "Extensores joelho E" },
                { id: "flexoresPlantaresD", label: "Flexores plantares D" },
                { id: "flexoresPlantaresE", label: "Flexores plantares E" },
              ].map(q => (
                <div key={q.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 10, color: colors.textSub, flex: 1 }}>{q.label}</span>
                  <select value={(f.masSession || {})[q.id] || ""} onChange={e => setF(p => ({ ...p, masSession: { ...(p.masSession || {}), [q.id]: e.target.value } }))}
                    style={{ background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontSize: 11, padding: "4px 8px", outline: "none", cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif", width: 60 }}>
                    <option value="">—</option> {[0,1,2,3,4].map(g =><option key={g} value={String(g)}>{g}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
          <EvolutionStructuredFields
            moduleId={specialty || "ortopedica"}
            value={f.structuredDetails}
            onChange={(sd) => setF((p) => ({ ...p, structuredDetails: sd }))}
            baselineAssessment={baselineAssessment}
            previousLog={logs?.[0] || null}
            currentLogSnapshot={f}
          />
          <BeforeAfterPhotosSection
            value={f.photos}
            onChange={(ph) => setF((p) => ({ ...p, photos: ph }))}
            patientName={patientName}
            title="Fotos da Evolução (Antes / Depois) — Opcional"
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={handleSave} disabled={isTrialReadOnly()}
              title={isTrialReadOnly() ? "Modo somente leitura — consulta e exportação liberadas" : undefined}
              style={{
                background: colors.accent || colors.green, color: "#fff", border: "none",
                borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 700,
                cursor: isTrialReadOnly() ? "not-allowed" : "pointer", opacity: isTrialReadOnly() ? 0.5 : 1, fontFamily: colors.font || "'Inter',sans-serif",
              }}>{isTrialReadOnly() ? "Somente leitura" : (editLogId ? "Salvar edição" : `Salvar ${sessionLabel.toLowerCase()}`)}</button>
            <button type="button" onClick={editLogId ? cancelEditLog : () => setShowForm(false)}
              style={{
                background: "transparent", border: `1px solid ${colors.border}`,
                borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 500,
                color: colors.textMuted, cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif",
              }}>Cancelar</button>
          </div>
        </div>
      )}

      {/* EVA Evolution Chart */}
      {logs.length >= 2 && (
        <div style={{ marginTop: 20 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 8, display: "block" }}>Evolução da Dor (EVA)</span>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 60, padding: "0 4px" }}> {[...logs].reverse().map((l, i) => {
              const h = (l.eva / 10) * 52;
              const c = STYLE.evaColor(l.eva);
              return (
                <div key={l.id} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                  <span style={{ fontSize: 8, color: c, fontWeight: 700 }}>{l.eva}</span>
                  <div style={{ width: "100%", height: h, background: c, borderRadius: "4px 4px 0 0", opacity: 0.7 }} />
                  <span style={{ fontSize: 7, color: colors.textDim }}>S{i + 1}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Logs History */}
      {logs.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: colors.textSub, marginBottom: 8, display: "block" }}> Histórico — {logs.length} {logs.length === 1 ? sessionLabel.toLowerCase() : sessionLabel.toLowerCase().replace(/ão$/, "ões")}
          </span>
          <EvolutionCharts logs={logs} language={i18n.language || "pt-BR"} />
          {logs.map((log) => (
            <div key={log.id} style={{
              background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10,
              padding: "12px 14px", marginBottom: 8,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: colors.accent || colors.green, background: `${colors.accent || colors.green}0C`, padding: "2px 8px", borderRadius: 6 }}>{sessionLabel}</span>
                  <span style={{ fontSize: 11, color: colors.textMuted }}>{formatDateBR(log.data || log.date)}</span>
                  {log.recordedAt && !Number.isNaN(new Date(log.recordedAt).getTime()) && (
                    <span style={{ fontSize: 10, color: colors.textDim }}>
                      · Reg. {new Date(log.recordedAt).toLocaleString("pt-BR")}
                      {log.recordedBy?.crefito && sanitizeCrefitoDisplay(log.recordedBy.crefito) ? ` · ${sanitizeCrefitoDisplay(log.recordedBy.crefito)}` : ""}
                    </span>
                  )}
                  {log.contentHash && (
                    <span title={`SHA-256: ${log.contentHash}`} style={{ fontSize: 9, fontWeight: 700, color: "#0F766E", background: "#CCFBF1", borderRadius: 4, padding: "1px 6px" }}>
                      Imutável · {formatShortHash(log.contentHash, 8)}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 18, fontWeight: 900, color: STYLE.evaColor(log.eva), lineHeight: 1 }}>{log.eva}<span style={{ fontSize: 9, fontWeight: 400, color: colors.textMuted }}>/10</span></span>
                  {(typeof updateLog === "function" || typeof setLogs === "function") && (
                    <button
                      type="button"
                      onClick={() => startEditLog(log)}
                      title="Editar evolução"
                      style={{
                        background: colors.card,
                        color: colors.text,
                        border: `1px solid ${colors.border}`,
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontSize: 10.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: colors.font || "'Inter',sans-serif",
                      }}
                    >
                      Editar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!canExport && typeof onPaywallExport === "function") {
                        onPaywallExport();
                        return;
                      }
                      setWaSessionModal({
                        open: true,
                        title: `Enviar ${sessionLabel} via WhatsApp`,
                        text: buildEvolutionWhatsAppText({
                          patientName: patientName || "Paciente",
                          moduleLabel: moduleLabel || sessionLabel,
                          log,
                          professional: clinicianMeta,
                        }),
                      });
                    }}
                    title="Enviar evolução para paciente ou médico via WhatsApp"
                    style={{
                      background: "#DCFCE7",
                      color: "#15803D",
                      border: "1px solid #16A34A40",
                      borderRadius: 6,
                      padding: "3px 8px",
                      fontSize: 10.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      fontFamily: colors.font || "'Inter',sans-serif",
                    }}
                  >
                    {canExport ? "WhatsApp" : "WhatsApp (Planos)"}
                  </button>
                </div>
              </div> {log.procedimentos?.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 4 }}> {log.procedimentos.map((p) => (
                    <span key={p} style={{ fontSize: 9, color: colors.textMuted, background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 6, padding: "2px 7px" }}>{p}</span>
                  ))}
                </div>
              )}
              {log.resposta && <p style={{ margin: "4px 0", fontSize: 11, color: colors.amber }}> {sanitizeGlasgowInText(log.resposta)}</p>}
              {log.evolucao && <p style={{ margin: "4px 0", fontSize: 12, color: colors.text, lineHeight: 1.5 }}>{sanitizeGlasgowInText(log.evolucao)}</p>}
              {log.metas && <p style={{ margin: "4px 0 0", fontSize: 10, color: colors.textMuted }}>→ {sanitizeGlasgowInText(log.metas)}</p>}
              {(log.adms?.length > 0 || log.mrcs?.length > 0) && (
                <div style={{ marginTop: 6, display: "flex", gap: 8, fontSize: 10, color: colors.textMuted }}> {log.adms?.length > 0 && <span> {log.adms.filter(a => a.value).map(a => `${a.joint} ${a.movement}: ${a.value}°`).join(", ")}</span>}
                  {log.mrcs?.length > 0 && <span> {log.mrcs.filter(m => m.value).map(m => `${m.muscle}: ${m.value}`).join(", ")}</span>}
                </div>
              )}
              {/* ── Neuro chips ── */}
              {(log.fadiga || log.tonusHoje || log.pa || log.heartRate || log.spo2 || (log.masSession && Object.values(log.masSession).some(v=>v))) && (
                <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4, fontSize: 9 }}> {log.fadiga > 0 && <span style={{ color: log.fadiga <= 3 ? "#4ADE80" : log.fadiga <= 6 ? "#FBBF24" : "#F87171", background: `${log.fadiga <= 3 ? "#4ADE80" : log.fadiga <= 6 ? "#FBBF24" : "#F87171"}15`, borderRadius: 4, padding: "2px 6px", fontWeight: 700 }}> Fadiga {log.fadiga}/10</span>}
                  {log.tonusHoje && <span style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 4, padding: "2px 6px", color: colors.textMuted }}> {log.tonusHoje}</span>}
                  {log.toleranciaOrtostatica && <span style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 4, padding: "2px 6px", color: colors.textMuted }}>↕ {log.toleranciaOrtostatica}</span>}
                  {log.pa && <span style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 4, padding: "2px 6px", color: colors.textMuted }}> {log.pa}</span>}
                  {log.heartRate && <span style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 4, padding: "2px 6px", color: colors.textMuted }}>{log.heartRate} bpm</span>}
                  {log.spo2 && <span style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 4, padding: "2px 6px", color: colors.textMuted }}>SpO₂ {log.spo2}%</span>}
                  {log.masSession && Object.values(log.masSession).filter(v=>v).length > 0 && (
                    <span style={{ background: `${colors.accent || "#4ADE80"}15`, border: `1px solid ${(colors.accent || "#4ADE80")}40`, borderRadius: 4, padding: "2px 6px", color: colors.accent || "#4ADE80", fontWeight: 700 }}> MAS {Object.values(log.masSession).filter(v=>v).reduce((a,b)=>a+Number(b),0)}
                    </span>
                  )}
                  {log.fadigaCentral?.length > 0 && log.fadigaCentral.filter(f=>f!=="Nenhum").length > 0 && (
                    <span style={{ background: "#FBBF2415", border: "1px solid #FBBF2440", borderRadius: 4, padding: "2px 6px", color: "#FBBF24", fontWeight: 700 }}> {log.fadigaCentral.filter(f=>f!=="Nenhum").length} fadiga(s)</span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <WhatsAppShareModal
        isOpen={waSessionModal.open}
        onClose={() => setWaSessionModal({ open: false, text: "", title: "" })}
        title={waSessionModal.title}
        initialText={waSessionModal.text}
        patientName={patientName}
        patientPhone={patientPhone}
        defaultRecipient="patient"
        canExportFullReport={canExport}
      />
    </div>
  );
}

export function AIAnalysisSection({ aiRes, runAI, summaryText, patientName, moduleLabel, colors, recovering = false, progressStage = null, error: errorProp = null, fallback = false }) {
  const { i18n } = useTranslation();
  const language = i18n?.language || "pt-BR";
  const en = isEnglishLang(language);
  const locale = en ? "en-US" : "pt-BR";
  const disclaimer = en ? AI_CLINICAL_DISCLAIMER_EN : AI_CLINICAL_DISCLAIMER_PT;
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const isGenerating = loading || aiRes === "Carregando...";

  useEffect(() => {
    if (!isGenerating) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 60000);
    return () => clearTimeout(t);
  }, [isGenerating]);

  const handleRun = async () => {
    setLoading(true);
    setLocalError(null);
    const res = await runAI({ summaryText, language });
    setLoading(false);
    if (res == null) {
      setLocalError(
        en
          ? "Temporary instability on the clinical analysis server. Please try again in a few seconds — no credit was deducted."
          : "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado."
      );
    }
  };

  const displayError = errorProp || localError;
  const isFallback = fallback || /MODO DE CONTINGÊNCIA|LOCAL CLINICAL CONTINGENCY|Síntese padrão-ouro local|sasyra-clinical-contingency/i.test(aiRes || "");

  const handleCopy = () => {
    const cleanText = sanitizeAiForReport(aiRes || "");
    navigator.clipboard.writeText(cleanText || aiRes || "").then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handlePrintAi = () => {
    const editorialHtml = renderClinicalAiToHtml(aiRes || "");
    const w = window.open("", "_blank");
    w.document.write(`
      <html lang="${en ? "en" : "pt-BR"}"><head><title>${en ? "AI Analysis" : "Análise IA"} — SASYRA</title>
      <style>body{font-family:'Inter','Segoe UI',sans-serif;padding:40px;color:#1a202c;line-height:1.7;font-size:13.5px;max-width:800px;margin:0 auto}
      h1{color:#0e141b;font-size:20px;border-bottom:2px solid #0f6e56;padding-bottom:8px}
      h3{color:#0f6e56;font-size:13px;text-transform:uppercase;margin:14px 0 6px}
      h4{color:#0f172a;font-size:13px;margin:10px 0 4px}
      ul{margin:4px 0 8px 18px}p{margin:4px 0}
      .header{color:#7c8fa6;font-size:12px;margin:8px 0 24px}
      .footer{text-align:center;color:#7c8fa6;font-size:11px;margin-top:40px;padding-top:16px;border-top:1px solid #e2e8f0}
      @media print{body{padding:20px}}</style></head><body>
      <h1> ${en ? "Clinical Analysis — SASYRA AI" : "Análise Clínica — SASYRA IA"}</h1>
      <div class="header">${en ? "Patient" : "Paciente"}: ${escapeHtml(patientName || "—")} | ${escapeHtml(moduleLabel || (en ? "Clinical" : "Clínico"))} | ${new Date().toLocaleDateString(locale)}</div>
      ${editorialHtml || `<p>${en ? "No analysis available." : "Nenhuma análise disponível."}</p>`}
      <div style="margin-top:16px;padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:11px;color:#92400e">${escapeHtml(disclaimer)}</div>
      <div class="footer">${en ? "SASYRA — Health Assistance and Analysis System" : "SASYRA — Sistema de Assistência e Análise em Saúde"}<br/>${en ? "Generated on" : "Documento gerado em"} ${new Date().toLocaleString(locale)}</div>
      </body></html>
    `);
    w.document.close();
    setTimeout(() => w.print(), 500);
  };

  const handleDownloadAi = () => {
    const editorialHtml = renderClinicalAiToHtml(aiRes || "");
    const html = `<!DOCTYPE html>
<html lang="${en ? "en" : "pt-BR"}">
<head><meta charset="UTF-8"><title>${en ? "AI Analysis" : "Análise IA"} — SASYRA</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Inter','Segoe UI',sans-serif;color:#1a202c;line-height:1.7;font-size:13.5px}
  .page{max-width:800px;margin:0 auto;padding:40px}
  .letterhead{border-bottom:3px solid #0f6e56;padding-bottom:20px;margin-bottom:30px;display:flex;justify-content:space-between;align-items:flex-end}
  .letterhead .logo{font-size:24px;font-weight:900;color:#0f6e56;letter-spacing:-0.5px}
  .letterhead .logo span{color:#7c8fa6;font-size:11px;display:block;letter-spacing:3px;font-weight:700;text-transform:uppercase;margin-top:2px}
  .letterhead .doc-info{text-align:right;font-size:11px;color:#7c8fa6}
  .patient-bar{background:#f0fdf4;border-radius:8px;padding:12px 16px;margin-bottom:24px;display:flex;gap:24px;flex-wrap:wrap;font-size:12px}
  .patient-bar strong{color:#0f6e56}
  .content{font-size:13px;line-height:1.75}
  .content h3{color:#0f6e56;font-size:13px;text-transform:uppercase;margin:16px 0 6px}
  .content h4{color:#0e141b;font-size:13px;margin:10px 0 4px}
  .content ul{margin:4px 0 8px 18px}
  .content p{margin:4px 0}
  .content strong{color:#0e141b}
  .footer{text-align:center;color:#7c8fa6;font-size:10px;margin-top:40px;padding-top:16px;border-top:1px solid #e2e8f0}
  @media print{.page{padding:20px}}
</style></head>
<body>
<div class="page">
  <div class="letterhead">
    <div>${getSasyraLogoPrintSvg(language)}</div>
    <div class="doc-info"> ${en ? "AI CLINICAL ANALYSIS" : "ANÁLISE CLÍNICA POR IA"}<br/>
      ${escapeHtml(moduleLabel || (en ? "Clinical" : "Clínico"))}<br/>
      ${new Date().toLocaleDateString(locale, {day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})}
    </div>
  </div>

  <div class="patient-bar">
    <div><strong>${en ? "Patient" : "Paciente"}:</strong> ${escapeHtml(patientName || "—")}</div>
    <div><strong>${en ? "Module" : "Módulo"}:</strong> ${escapeHtml(moduleLabel || (en ? "Clinical" : "Clínico"))}</div>
    <div><strong>${en ? "Date" : "Data"}:</strong> ${new Date().toLocaleDateString(locale)}</div>
  </div>

  <div class="content">
    ${editorialHtml || `<p>${en ? "No analysis available." : "Nenhuma análise disponível."}</p>`}
    <div style="margin-top:16px;padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:11px;color:#92400e">${escapeHtml(disclaimer)}</div>
  </div>

  <div class="footer">
    <strong>SASYRA</strong> — ${en ? "Health Assistance and Analysis System" : "Sistema de Assistência e Análise em Saúde"}<br/> ${en ? "Document generated with AI support based on scientific evidence (PEDro, Cochrane, CPGs)." : "Documento gerado com apoio de inteligência artificial baseada em evidências científicas (PEDro, Cochrane, CPGs)."}<br/> ${escapeHtml(disclaimer)}<br/> ${en ? "Generated on" : "Gerado em"} ${new Date().toLocaleString(locale)}
  </div>
</div>
</body></html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SASYRA_${en ? "AI_Analysis" : "Analise_IA"}_${patientName || (en ? "patient" : "paciente")}_${new Date().toISOString().slice(0,10)}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  };

  const handleShare = async () => {
    const cleanText = sanitizeAiForReport(aiRes || "") || aiRes || "";
    const text = `SASYRA — Análise IA (${moduleLabel || "Clínico"})\nPaciente: ${patientName || "—"}\n\n${cleanText}`;
    if (navigator.share) {
      await navigator.share({ title: `Análise IA — ${moduleLabel}`, text });
    } else {
      handleCopy();
    }
  };

  return (
    <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "20px 22px", marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 16px", fontSize: 14, fontWeight: 700, color: colors.text, display: "flex", alignItems: "center", gap: 8 }}>
        <span></span> Análise por IA — Baseada em Evidências
      </h3>
      <p style={{ fontSize: 11, color: colors.textMuted, margin: "0 0 12px", lineHeight: 1.6 }}> A IA cruzará os dados preenchidos com evidências científicas e gerará hipótese diagnóstica, plano de tratamento e prognóstico.
      </p>
      <button type="button" onClick={() => { if (!isTrialReadOnly()) handleRun(); }} disabled={isGenerating || isTrialReadOnly()}
        title={isTrialReadOnly() ? "Análise nova bloqueada no modo somente leitura (sem cobrança)" : undefined}
        style={{
          background: colors.accent || colors.green, color: "#fff", border: "none",
          borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 700,
          cursor: isGenerating ? "wait" : (isTrialReadOnly() ? "not-allowed" : "pointer"), fontFamily: colors.font || "'Inter',sans-serif",
          opacity: isGenerating || isTrialReadOnly() ? 0.5 : 1,
        }}> {isGenerating ? (<><Loader2 size={14} strokeWidth={2} style={{ animation: "sasyra-spin 1s linear infinite" }} /> Gerando análise…</>) : (isTrialReadOnly() ? "Análise bloqueada (Somente leitura)" : " Gerar análise")}
      </button>
      {isTrialReadOnly() && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: "#DC2626", fontWeight: 600 }}>
          Modo somente leitura — nova análise bloqueada (sem cobrança). Consulta e exportação seguem liberadas.
        </div>
      )} {isGenerating && (
        <div style={{ marginTop: 14, background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
          <Loader2 size={20} strokeWidth={2} style={{ color: colors.accent || colors.green, animation: "sasyra-spin 1s linear infinite", flexShrink: 0 }} />
          <div>
            {recovering ? (
              <>
                <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>Verificando análise no servidor…</div>
                <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 1.5 }}>A análise já pode ter sido gerada. Aguarde alguns segundos — não feche esta tela.</div>
              </>
            ) : slow ? (
              <>
                <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>Ainda processando…</div>
                <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 1.5 }}>Análises completas podem levar até 5 minutos. Não feche esta tela — a análise aparece aqui assim que concluída.</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>{progressStage?.label || "Lendo avaliação e consultando biblioteca aprovada…"}</div>
                <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 1.5 }}>
                  {progressStage?.bases?.length > 0
                    ? `Bases verificadas nesta etapa: ${progressStage.bases.join(" · ")}.`
                    : "Pipeline auditado: leitura clínica, busca em evidências aprovadas e validação de citações."}
                </div>
              </>
            )}
          </div>
        </div>
      )} {displayError && !aiRes && (
        <div style={{ marginTop: 14, background: "#fef2f2", border: "1px solid rgba(239,68,68,0.35)", borderRadius: 10, padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <AlertTriangle size={15} strokeWidth={1.75} style={{ color: "#ef4444", flexShrink: 0 }} />
            <span style={{ fontSize: 12, color: colors.text, lineHeight: 1.5 }}>{displayError}</span>
          </div>
          <button type="button" onClick={handleRun} style={{ background: colors.accent || colors.green, color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif", display: "inline-flex", alignItems: "center", gap: 6 }}>
            <RotateCcw size={13} strokeWidth={1.75} /> Tentar novamente
          </button>
        </div>
      )} {aiRes && aiRes !== "Carregando..." && (
        <div style={{ marginTop: 16, background: "#fff", border: `1px solid ${(colors.accent || colors.green)}40`, borderRadius: 12, overflow: "hidden" }}>
          <div style={{ background: `linear-gradient(135deg, ${colors.accent || "#0f6e56"}15, ${colors.accent || "#0f6e56"}08)`, borderBottom: `1px solid ${(colors.accent || colors.green)}30`, padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap:"wrap", gap:8 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: colors.accent || "#0f6e56", letterSpacing: "-0.3px" }}>SASYRA</div>
              <div style={{ fontSize: 8, fontWeight: 700, color: isFallback ? "#d97706" : colors.textMuted, letterSpacing: "2px", textTransform: "uppercase" }}>
                {isFallback ? "Contingência Clínica Local (sem IA)" : "Análise Clínica Baseada em Evidências"}
              </div>
            </div>
            <div style={{ textAlign: "right", fontSize: 10, color: colors.textMuted }}> {patientName || "—"}<br/>{new Date().toLocaleDateString("pt-BR")}
            </div>
          </div>
          <div style={{ padding: 18 }}> {aiRes === "Carregando..." ? (
              <div style={{ fontSize: 12, color: colors.textMuted }}>Carregando...</div>
            ) : (
              <ClinicalAiFormattedText text={aiRes} fontSize={12.5} lineHeight={1.7} textColor={colors.text} headingColor={colors.accent || colors.green} />
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap", borderTop: `1px solid ${colors.borderLight || "#e2e8f0"}`, paddingTop: 12 }}>
              <button type="button" onClick={handleDownloadAi}
                style={{ background: colors.accent || colors.green, color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif" }}> {downloaded ? "Baixado!" : " Baixar Análise"}
              </button>
              <button type="button" onClick={handlePrintAi}
                style={{ background: colors.text, color: colors.card, border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif" }}> Imprimir
              </button>
              <button type="button" onClick={handleCopy}
                style={{ background: "transparent", color: colors.accent || colors.green, border: `1px solid ${(colors.accent || colors.green)}50`, borderRadius: 8, padding: "8px 16px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif" }}> {copied ? "Copiado!" : " Copiar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function readStoredClinician() {
  try {
    const raw = localStorage.getItem("sasyra_auth_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function ReportSection({
  pain = {},
  logs = [],
  redFlags = [],
  aiRes = "",
  patientName = "—",
  patient = null,
  professional = null,
  clinicalData = null,
  scales = [],
  cifList = [],
  moduleLabel = "Clínico",
  colors,
  canExportFullReport = true,
  onPaywallExport,
  gcsScore = null,
}) {
  const { i18n } = useTranslation();
  const language = i18n?.language || "pt-BR";
  const en = isEnglishLang(language);
  const locale = en ? "en-US" : "pt-BR";
  const evaColor = (v) => {
    const n = Number(v);
    if (Number.isNaN(n)) return "#64748b";
    return n <= 3 ? "#22c55e" : n <= 6 ? "#eab308" : "#ef4444";
  };
  const [copiedReport, setCopiedReport] = useState(false);
  const [waReportModal, setWaReportModal] = useState({ open: false, text: "" });
  const safePain = pain || {};
  const safeLogs = Array.isArray(logs) ? logs : [];
  const safeFlags = Array.isArray(redFlags) ? redFlags.filter(Boolean) : [];
  const safeScales = Array.isArray(scales) ? scales.filter(Boolean) : [];
  const safeCif = Array.isArray(cifList) ? cifList.filter(Boolean) : [];
  const resolvedProfessional = professional || readStoredClinician() || {};
  const cd = clinicalData || {};
  const pt = patient || {};
  const resolvedGcs = gcsScore != null
    ? gcsScore
    : (() => {
        const gcsEntry = safeScales.find(s => s?.scale === "gcs" || s?.shortName === "GCS" || /glasgow/i.test(s?.name || s?.scaleName || ""));
        return gcsEntry ? (gcsEntry.score ?? gcsEntry.raw ?? null) : null;
      })();
  const sanitizedAiDisplay = sanitizeGlasgowInText(aiRes, resolvedGcs);
  const cleanAi = sanitizeGlasgowInText(sanitizeAiForReport(aiRes), resolvedGcs);
  const specialTestRows = extractSpecialTestsRows(cd.tests, language);

  const handlePrint = () => {
    if (!canExportFullReport && typeof onPaywallExport === "function") {
      onPaywallExport();
      return;
    }
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(buildModuleReportHTML({
      moduleLabel,
      patientName: pt.nome || patientName,
      patient: pt,
      professional: resolvedProfessional,
      clinicalData: cd,
      scales: safeScales,
      cifList: safeCif,
      pain: safePain,
      logs: safeLogs,
      redFlags: safeFlags,
      aiRes: cleanAi,
      language,
      gcsScore: resolvedGcs,
    }));
    w.document.close();
    setTimeout(() => w.print(), 500);
  };

  return (
    <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "20px 22px", marginBottom: 14 }}>
      <h3 className="no-print" style={{ margin: "0 0 16px", fontSize: 14, fontWeight: 700, color: colors.text, display: "flex", alignItems: "center", gap: 8 }}>
        <span></span> {en ? "Report" : "Relatório"}
      </h3>
      <div className="report-sheet" style={{ background: "#fff", borderRadius: 12, padding: 22, color: "#1a202c", fontSize: 12, lineHeight: 1.6, marginBottom: 12 }}>
        <div className="report-block" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, borderBottom: "2px solid #0F766E", paddingBottom: 10, marginBottom: 14 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16, color: "#0e141b" }}>{safeText(moduleLabel)} — SASYRA</div>
            <div style={{ color: "#475569", fontSize: 12 }}>
              {en ? "Patient" : "Paciente"}: <strong>{safeText(pt.nome || patientName)}</strong> | {new Date().toLocaleDateString(locale)}
            </div>
          </div>
          <div style={{ textAlign: "right", fontSize: 11, color: "#475569" }}>
            <div><strong>{en ? "Physical Therapist" : "Fisioterapeuta"}:</strong> {safeText(resolvedProfessional.nome, en ? "Responsible Physical Therapist" : "Fisioterapeuta Responsável")}</div>
            <div>{en ? "License" : "CREFITO"}: {sanitizeCrefitoDisplay(resolvedProfessional.crefito) || (en ? "Pending (fill in profile)" : "Pendente (preencher no perfil)")}</div>
          </div>
        </div>
        {(() => {
          const { summaryItems } = buildExecutiveSummaryAndNextSteps({
            queixa: cd.queixa || "",
            objTrat: cd.objTrat || [],
            logs: safeLogs,
            evaMov: safePain.evaMov,
            language,
            gcsScore: resolvedGcs,
          });
          if (summaryItems.length === 0) return null;
          return (
            <div className="report-block" style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "10px 14px", marginBottom: 12 }}>
              <div style={{ fontWeight: 800, color: "#0f6e56", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{en ? "Executive Summary" : "Resumo Executivo"}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "4px 14px", fontSize: 11.5 }}>
                {summaryItems.map(([k, v]) => (
                  <div key={k}><strong style={{ color: "#0f6e56" }}>{k}:</strong> {v}</div>
                ))}
              </div>
            </div>
          );
        })()}

        {(pt.dataNasc || pt.sexo || pt.profissao || pt.convenio || pt.peso || pt.altura) && (
          <div className="report-block" style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: 11, color: "#334155" }}>
            {pt.dataNasc && <span><strong>{en ? "DOB" : "Nasc."}:</strong> {formatDateBR(pt.dataNasc, language)}</span>}
            {pt.sexo && <span><strong>{en ? "Sex" : "Sexo"}:</strong> {translateClinicalTerm(pt.sexo, language)}</span>}
            {pt.profissao && <span><strong>{en ? "Occupation" : "Profissão"}:</strong> {translateClinicalTerm(pt.profissao, language)}</span>}
            {pt.convenio && <span><strong>{en ? "Insurance" : "Convênio"}:</strong> {pt.convenio}</span>}
            {pt.peso && <span><strong>{en ? "Weight" : "Peso"}:</strong> {formatDecimalBR(pt.peso, 1, language)} kg</span>}
            {pt.altura && <span><strong>{en ? "Height" : "Altura"}:</strong> {formatEnNumericText(pt.altura, language)} cm</span>}
          </div>
        )}

        {(cd.queixa || cd.hda || cd.diagnosticoMedico || cd.diagnosticoCinesio) && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Anamnesis & HPI" : "Anamnese e HDA"}</div>
            {cd.queixa && <div><strong>{en ? "Chief Complaint" : "Queixa"}:</strong> {sanitizeGlasgowInText(cd.queixa, resolvedGcs)}</div>}
            {cd.hda && <div><strong>{en ? "HPI" : "HDA"}:</strong> {sanitizeGlasgowInText(cd.hda, resolvedGcs)}</div>}
            {cd.diagnosticoMedico && <div><strong>{en ? "Medical Diagnosis" : "Diagnóstico Médico"}:</strong> {sanitizeGlasgowInText(cd.diagnosticoMedico, resolvedGcs)}</div>}
            {cd.diagnosticoCinesio && <div><strong>{en ? "PT Diagnosis" : "DCT"}:</strong> {sanitizeGlasgowInText(cd.diagnosticoCinesio, resolvedGcs)}</div>}
            {(cd.tempoLesao || cd.ladoAfetado) && (
              <div>
                {cd.tempoLesao && <><strong>{en ? "Injury Duration" : "Tempo de lesão"}:</strong> {cd.tempoLesao} &nbsp;|&nbsp; </>}
                {cd.ladoAfetado && <><strong>{en ? "Affected Side" : "Lado afetado"}:</strong> {translateClinicalTerm(cd.ladoAfetado, language)}</>}
              </div>
            )}
          </div>
        )}

        <div className="report-block" style={{ marginBottom: 12 }}>
          <div><strong style={{ color: "#0f6e56" }}>{en ? "Pain" : "Dor"}:</strong> {en ? "VAS/NPRS Mov" : "EVA Mov"} {formatEva(safePain.evaMov)}, {en ? "VAS/NPRS Rest" : "EVA Rep"} {formatEva(safePain.evaRep)}</div>
          {(safePain.localDor || []).length > 0 && <div><strong style={{ color: "#0f6e56" }}>{en ? "Location" : "Local"}:</strong> {safeList((safePain.localDor || []).map(l => translateClinicalTerm(l, language)))}</div>}
        </div>

        {(Array.isArray(cd.examFindings) && cd.examFindings.length > 0) && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Vital Signs & Measurements" : "Sinais Vitais e Medidas"}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: 11, color: "#334155" }}>
              {cd.examFindings.map(([k, v], i) => (
                <span key={`${k}-${i}`}><strong>{translateClinicalTerm(k, language)}:</strong> {safeText(formatEnNumericText(sanitizeGlasgowInText(translateClinicalTerm(v, language), resolvedGcs), language))}</span>
              ))}
            </div>
          </div>
        )}

        {(Array.isArray(cd.gasometria) && cd.gasometria.length > 0) && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Arterial Blood Gas" : "Gasometria"}</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <tbody>
                {cd.gasometria.map(([k, v], i) => (
                  <tr key={`${k}-${i}`}>
                    <td style={{ padding: "4px 8px", borderBottom: "1px solid #f1f5f9", width: "45%", fontWeight: 600 }}>{translateClinicalTerm(k, language)}</td>
                    <td style={{ padding: "4px 8px", borderBottom: "1px solid #f1f5f9" }}>{safeText(formatEnNumericText(translateClinicalTerm(v, language), language))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(Array.isArray(cd.ventilacao) && cd.ventilacao.length > 0) && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Mechanical Ventilation" : "Ventilação Mecânica"}</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <tbody>
                {cd.ventilacao.map(([k, v], i) => (
                  <tr key={`${k}-${i}`}>
                    <td style={{ padding: "4px 8px", borderBottom: "1px solid #f1f5f9", width: "45%", fontWeight: 600 }}>{translateClinicalTerm(k, language)}</td>
                    <td style={{ padding: "4px 8px", borderBottom: "1px solid #f1f5f9" }}>{safeText(formatEnNumericText(translateClinicalTerm(v, language), language))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(cd.tono || cd.marchaIndependente || (cd.tipoMarcha || []).length > 0 || (cd.orteses || []).length > 0 || (cd.coordenacao || []).length > 0 || cd.obs || specialTestRows.length > 0) && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Physical Exam & Special Tests" : "Exame Físico e Testes Especiais"}</div>
            {cd.tono && <div><strong>{en ? "Muscle Tone" : "Tônus"}:</strong> {translateClinicalTerm(cd.tono, language)}</div>}
            {cd.marchaIndependente && <div><strong>{en ? "Gait Independence" : "Marcha independente"}:</strong> {translateClinicalTerm(cd.marchaIndependente, language)}</div>}
            {(cd.tipoMarcha || []).length > 0 && <div><strong>{en ? "Gait Pattern" : "Padrão de marcha"}:</strong> {safeList(cd.tipoMarcha)}</div>}
            {(cd.orteses || []).length > 0 && <div><strong>{en ? "Orthoses/Devices" : "Órteses/Dispositivos"}:</strong> {safeList(cd.orteses)}</div>}
            {(cd.coordenacao || []).length > 0 && <div><strong>{en ? "Coordination" : "Coordenação"}:</strong> {safeList(cd.coordenacao)}</div>}
            {cd.obs && <div><strong>{en ? "Notes" : "Observações"}:</strong> {sanitizeGlasgowInText(cd.obs, resolvedGcs)}</div>}
            {specialTestRows.length > 0 && (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginTop: 6 }}>
                <thead>
                  <tr style={{ background: "#f8fafc", color: "#475569" }}>
                    <th style={{ textAlign: "left", padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}>{en ? "Special Test" : "Teste Especial"}</th>
                    <th style={{ textAlign: "left", padding: "5px 8px", borderBottom: "1px solid #e2e8f0", width: "32%" }}>{en ? "Result" : "Resultado"}</th>
                  </tr>
                </thead>
                <tbody>
                  {specialTestRows.map((t, idx) => {
                    const color = /positivo|positive/i.test(t.result) ? "#dc2626" : (/negativo|negative/i.test(t.result) ? "#16a34a" : "#64748b");
                    return (
                      <tr key={`${t.name}-${idx}`}>
                        <td style={{ padding: "5px 8px", borderBottom: "1px solid #e2e8f0", fontWeight: 600 }}>{t.name}</td>
                        <td style={{ padding: "5px 8px", borderBottom: "1px solid #e2e8f0", fontWeight: 700, color }}>{t.result}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {safeScales.length > 0 && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Applied Clinical Scales" : "Escalas Clínicas Aplicadas"}</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ background: "#f8fafc", color: "#475569" }}>
                  <th style={{ textAlign: "left", padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}>{en ? "Scale" : "Escala"}</th>
                  <th style={{ textAlign: "left", padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}>{en ? "Score" : "Pontuação"}</th>
                  <th style={{ textAlign: "left", padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}>{en ? "Classification" : "Classificação"}</th>
                </tr>
              </thead>
              <tbody>
                {safeScales.map((s, idx) => {
                  const scoreText = formatScaleScore(s);
                  const cls = translateClinicalTerm(s.classification || s.interpretation || s.level, language);
                  return (
                    <tr key={`${s.name || s.scaleName || idx}-${idx}`}>
                      <td style={{ padding: "5px 8px", borderBottom: "1px solid #e2e8f0", fontWeight: 600 }}>{safeText(s.name || s.scaleName || s.shortName)}</td>
                      <td style={{ padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}>{scoreText}</td>
                      <td style={{ padding: "5px 8px", borderBottom: "1px solid #e2e8f0" }}>{safeText(cls)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {safeCif.length > 0 && (
          <div className="report-block" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 6 }}>{en ? "ICF Classification (WHO)" : "Classificação CIF (OMS / COFFITO)"}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
              {groupCifByDomain(safeCif, { maxTotal: 10 }).map((group) => (
                <div key={group.domain} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 6, padding: "6px 9px" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0f6e56", marginBottom: 3 }}>{translateCifHeading(group.heading, language)}</div>
                  {group.items.map((c, idx) => (
                    <div key={`${c.code}-${idx}`} style={{ fontSize: 11 }}>
                      <strong>{c.formatted || `${c.code}.${c.qualifier}`}</strong> — {safeText(c.label || c.desc)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {safeFlags.length > 0 && <div className="report-block" style={{ marginTop: 6 }}><strong style={{ color: "#dc2626" }}>Red Flags:</strong> {safeFlags.join(" • ")}</div>}
        {safeLogs.length > 0 && (() => {
          const orderedLogs = sortLogsChronological(safeLogs);
          const { nextStepsItems } = buildExecutiveSummaryAndNextSteps({ logs: orderedLogs, language, gcsScore: resolvedGcs });
          return (
            <>
              <div className="report-block" style={{ marginTop: 10 }}>
                <strong style={{ color: "#0f6e56" }}>{en ? "Session Progress" : "Evolução por Sessão"} — {sessaoLabel(orderedLogs.length, language)}</strong>
                {orderedLogs.map((l, idx) => {
                  const sessaoNum = idx + 1;
                  const prevLog = idx > 0 ? orderedLogs[idx - 1] : null;
                  const rows = buildSessionFieldRows(l, language, resolvedGcs, null, null, prevLog);
                  return (
                    <div key={l.id || `${l.data || l.date}-${idx}`} style={{ borderLeft: `3px solid ${evaColor(l.eva)}`, paddingLeft: 10, marginTop: 6 }}>
                      <div style={{ fontSize: 11, color: "#7c8fa6", fontWeight: 700 }}>{en ? "Session" : "Sessão"} {sessaoNum} · {formatDateBR(l.data || l.date, language)} — {en ? "VAS/NPRS" : "EVA"} {formatEva(l.eva)}</div>
                      {rows.map(([k, v]) => (
                        <div key={k} style={{ fontSize: 12, margin: "2px 0" }}><strong style={{ color: "#0f6e56" }}>{k}:</strong> {safeText(v)}</div>
                      ))}
                    </div>
                  );
                })}
                <div style={{ marginTop: 10 }}>
                  <EvolutionCharts logs={orderedLogs} language={language} />
                </div>
              </div>
              {nextStepsItems.length > 0 && (
                <div className="report-block" style={{ marginTop: 10 }}>
                  <div style={{ fontWeight: 700, color: "#0f6e56", marginBottom: 4 }}>{en ? "Next Steps & Criteria" : "Próximos Passos e Critérios"}</div>
                  {nextStepsItems.map(([k, v]) => (
                    <div key={k} style={{ fontSize: 12, margin: "2px 0" }}><strong>{k}:</strong> {v}</div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
        <div className="report-block" style={{ borderTop: "1px solid #e2e8f0", marginTop: 16, paddingTop: 10, fontSize: 11, color: "#64748b", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span><strong>{en ? "Responsible Physical Therapist" : "Fisioterapeuta Responsável"}:</strong> {safeText(resolvedProfessional.nome, en ? "Professional" : "Profissional")} · {sanitizeCrefitoDisplay(resolvedProfessional.crefito) || (en ? "License pending" : "CREFITO pendente")}</span>
          <span>SASYRA · {new Date().toLocaleDateString(locale)}</span>
        </div>
      </div>
      <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={handlePrint}
          style={{
            background: colors.accent || colors.green, color: "#fff", border: "none",
            borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 700,
            cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif",
          }}> {canExportFullReport ? (en ? "Print / PDF" : " Imprimir / PDF") : (en ? "[Pro] Print / PDF (Paid Plans)" : "[Pro] Imprimir / PDF (Planos Pagos)")}
        </button>
        <button type="button" onClick={() => {
          const lines = [];
          lines.push(`SASYRA — ${en ? "PHYSICAL THERAPY REPORT" : "RELATÓRIO FISIOTERAPÊUTICO"} (${safeText(moduleLabel, en ? "Clinical" : "Clínico").toUpperCase()})`);
          lines.push(`${en ? "Patient" : "Paciente"}: ${safeText(patientName)}`);
          lines.push(`${en ? "Physical Therapist" : "Fisioterapeuta"}: ${safeText(resolvedProfessional.nome, en ? "Professional" : "Profissional")}${sanitizeCrefitoDisplay(resolvedProfessional.crefito) ? ` (${sanitizeCrefitoDisplay(resolvedProfessional.crefito)})` : ""}`);
          lines.push(`${en ? "Date" : "Data"}: ${new Date().toLocaleDateString(locale)}`);
          lines.push("=".repeat(60));
          const { orderedLogs, summaryItems, nextStepsItems } = buildExecutiveSummaryAndNextSteps({
            queixa: cd.queixa || "",
            objTrat: cd.objTrat || [],
            logs: safeLogs,
            evaMov: safePain.evaMov,
            language,
            gcsScore: resolvedGcs,
          });
          if (summaryItems.length > 0) {
            lines.push(en ? "EXECUTIVE SUMMARY" : "RESUMO EXECUTIVO");
            summaryItems.forEach(([k, v]) => lines.push(`  ${k}: ${v}`));
            lines.push("");
          }
          if (cd.queixa) lines.push(`${en ? "Chief Complaint" : "Queixa Principal"}: ${sanitizeGlasgowInText(cd.queixa, resolvedGcs)}`);
          if (cd.hda) lines.push(`${en ? "HPI" : "HDA"}: ${sanitizeGlasgowInText(cd.hda, resolvedGcs)}`);
          if (cd.diagnosticoCinesio) lines.push(`${en ? "Physical Therapy Diagnosis" : "Diagnóstico Cinesiofuncional"}: ${sanitizeGlasgowInText(cd.diagnosticoCinesio, resolvedGcs)}`);
          lines.push(`${en ? "Pain (VAS/NPRS)" : "Dor (EVA)"}: ${en ? "Movement" : "Movimento"} ${formatEva(safePain.evaMov)} | ${en ? "Rest" : "Repouso"} ${formatEva(safePain.evaRep)}`);
          if ((safePain.localDor || []).length > 0) lines.push(`${en ? "Location" : "Localização"}: ${safePain.localDor.map(l => translateClinicalTerm(l, language)).join(", ")}`);
          if (safeScales.length > 0) {
            lines.push(`${en ? "Applied Scales" : "Escalas Aplicadas"}:`);
            safeScales.forEach((s) => {
              lines.push(`  - ${safeText(s.name || s.scaleName || s.shortName)}: ${formatScaleScore(s)} — ${safeText(resolveScaleInterpretation(s, language))}`);
            });
          }
          if (orderedLogs.length > 0) {
            lines.push(`${en ? "Progress" : "Evoluções"} (${sessaoLabel(orderedLogs.length, language)}):`);
            orderedLogs.forEach((l, idx) => {
              const num = idx + 1;
              const prevLog = idx > 0 ? orderedLogs[idx - 1] : null;
              lines.push(`  ${en ? "Session" : "Sessão"} ${num} — ${formatDateBR(l.data || l.date, language)} — ${en ? "VAS/NPRS" : "EVA"} ${formatEva(l.eva)}`);
              buildSessionFieldRows(l, language, resolvedGcs, null, null, prevLog).forEach(([k, v]) => {
                lines.push(`    ${k}: ${v}`);
              });
            });
          }
          if (nextStepsItems.length > 0) {
            lines.push("");
            lines.push(en ? "NEXT STEPS AND CRITERIA" : "PRÓXIMOS PASSOS E CRITÉRIOS");
            nextStepsItems.forEach(([k, v]) => lines.push(`  ${k}: ${v}`));
          }
          lines.push("");
          lines.push(en ? "Clinical record subject to technical review, clinical validation, and signature by the licensed physical therapist." : "Documento clínico sujeito à revisão técnica, validação clínica e assinatura do fisioterapeuta habilitado (CREFITO).");
          const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `SASYRA_Relatorio_${safeText(patientName, "paciente")}_${new Date().toISOString().slice(0, 10)}.txt`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}
          style={{
            background: "transparent", color: colors.accent || colors.green,
            border: `1px solid ${colors.accent || colors.green}50`,
            borderRadius: 10, padding: "10px 16px", fontSize: 13, fontWeight: 700,
            cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif",
          }}>
          {en ? "Export .txt" : "Exportar .txt"}
        </button>
        <button type="button" onClick={() => {
          const scalesTxt = safeScales.length > 0
            ? `\n${en ? "Applied Scales" : "Escalas Aplicadas"}:\n${safeScales.map(s => `- ${safeText(s.name || s.scaleName || s.shortName)}: ${formatScaleScore(s)} — ${safeText(resolveScaleInterpretation(s, language))}`).join("\n")}\n`
            : "";
          const sessionsTxt = safeLogs.length > 0
            ? `\n${en ? "Sessions" : "Sessões"} (${safeLogs.length}):\n${[...safeLogs].reverse().map((l, idx) => {
                const sessaoNum = safeLogs.length - idx;
                const rows = buildSessionFieldRows(l, language, resolvedGcs);
                return `• ${en ? "Session" : "Sessão"} ${sessaoNum} — ${formatDateBR(l.data || l.date, language)} — ${en ? "VAS/NPRS" : "EVA"} ${formatEva(l.eva)}\n${rows.map(([k, v]) => `   ${k}: ${safeText(v)}`).join("\n")}`;
              }).join("\n")}\n`
            : `${en ? "Sessions" : "Sessões"}: ${safeLogs.length}\n`;
          const locs = (safePain.localDor || []).map(l => translateClinicalTerm(l, language));
          const txt = en
            ? `SASYRA ${safeText(moduleLabel, "CLINICAL").toUpperCase()} REPORT\nPatient: ${safeText(pt.nome || patientName)}\nPhysical Therapist: ${safeText(resolvedProfessional.nome, "Professional")}${sanitizeCrefitoDisplay(resolvedProfessional.crefito) ? ` (${sanitizeCrefitoDisplay(resolvedProfessional.crefito)})` : ""}\nDate: ${new Date().toLocaleDateString("en-US")}\n\n${cd.queixa ? `Chief Complaint: ${sanitizeGlasgowInText(cd.queixa, resolvedGcs)}\n` : ""}${cd.hda ? `HPI: ${sanitizeGlasgowInText(cd.hda, resolvedGcs)}\n` : ""}VAS/NPRS Mov: ${formatEva(safePain.evaMov)} | VAS/NPRS Rest: ${formatEva(safePain.evaRep)}\nLocation: ${safeList(locs)}\n${scalesTxt}Red Flags: ${safeFlags.length > 0 ? safeFlags.join(", ") : "None"}\n${sessionsTxt}\n\nSASYRA — Health Assistance and Analysis System`
            : `RELATÓRIO ${safeText(moduleLabel, "CLÍNICO").toUpperCase()} — SASYRA\nPaciente: ${safeText(pt.nome || patientName)}\nFisioterapeuta: ${safeText(resolvedProfessional.nome, "Profissional")}${sanitizeCrefitoDisplay(resolvedProfessional.crefito) ? ` (${sanitizeCrefitoDisplay(resolvedProfessional.crefito)})` : ""}\nData: ${new Date().toLocaleDateString("pt-BR")}\n\n${cd.queixa ? `Queixa: ${sanitizeGlasgowInText(cd.queixa, resolvedGcs)}\n` : ""}${cd.hda ? `HDA: ${sanitizeGlasgowInText(cd.hda, resolvedGcs)}\n` : ""}EVA Mov: ${formatEva(safePain.evaMov)} | EVA Rep: ${formatEva(safePain.evaRep)}\nLocal: ${safeList(safePain.localDor)}\n${scalesTxt}Red Flags: ${safeFlags.length > 0 ? safeFlags.join(", ") : "Nenhum"}\n${sessionsTxt}\n\nSASYRA — Sistema de Assistência e Análise em ${safeText(moduleLabel, "Saúde")}`;
          navigator.clipboard?.writeText(txt).then(() => {
            setCopiedReport(true);
            setTimeout(() => setCopiedReport(false), 2000);
          });
        }}
          style={{
            background: "transparent", color: colors.accent || colors.green,
            border: `1px solid ${(colors.accent || colors.green)}50`,
            borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 600,
            cursor: "pointer", fontFamily: colors.font || "'Inter',sans-serif",
          }}> {copiedReport ? (en ? "Copied!" : "Copiado!") : (en ? "Copy" : " Copiar")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!canExportFullReport && typeof onPaywallExport === "function") {
              onPaywallExport();
              return;
            }
            setWaReportModal({
              open: true,
              text: buildReportWhatsAppText({
                patientName: pt.nome || patientName,
                moduleLabel,
                clinicalData: cd,
                pain: safePain,
                scales: safeScales,
                cifList: safeCif,
                logs: safeLogs,
                aiRes,
                professional: resolvedProfessional,
                language,
                gcsScore: resolvedGcs,
              }),
            });
          }}
          style={{
            background: "#16A34A",
            color: "#fff",
            border: "none",
            borderRadius: 10,
            padding: "10px 18px",
            fontSize: 13,
            fontWeight: 700,
            cursor: "pointer",
            fontFamily: colors.font || "'Inter',sans-serif",
          }}
        >
          {canExportFullReport ? "Enviar via WhatsApp" : "[Pro] Enviar via WhatsApp (Planos Pagos)"}
        </button>
      </div>
      <WhatsAppShareModal
        isOpen={waReportModal.open}
        onClose={() => setWaReportModal({ open: false, text: "" })}
        title="Enviar Relatório Clínico via WhatsApp"
        initialText={waReportModal.text}
        patientName={pt.nome || patientName}
        patientPhone={pt.telefone || ""}
        defaultRecipient="physician"
        canExportFullReport={canExportFullReport}
      />
    </div>
  );
}
