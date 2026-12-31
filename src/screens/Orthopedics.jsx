import { useState, useEffect, useMemo, useRef, Suspense, lazy } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  FlaskConical,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Printer,
  Settings,
  Star,
  Sun,
  TrendingUp,
  Users,
  Video,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import ClinicalVideoLibraryModal from "../components/ClinicalVideoLibraryModal";
import { isTrialReadOnly, notifyTrialReadOnlyBlocked } from "../core/licensing/trialWriteGuard";
import {
  EvaSlider, TagSelect, SingleSelect, AudioField, useProgress, Section, Row, Field,
  useMediaQuery, GonioRow, MRCRow, MUSCLES, JOINTS, MVMT, getRef, isOutOfRange,
} from "../components";
import ScaleModal from "../ScaleModal";
import SCALES from "../scales";
import ClinicalScalesSection from "../components/ClinicalScalesSection";
import ScalePickerDropdown from "../components/ScalePickerDropdown";
import InstagramLink from "../components/InstagramLink";
import SasyraLogo, { getSasyraLogoPrintSvg } from "../components/SasyraLogo";
import LanguageSwitcher from "../components/LanguageSwitcher";
import HelpTips from "../components/HelpTips";
import { formatDisplayName } from "../components/ClinicalIcon";
import { detectKB, detectMultipleKB, detectLocalDor, resolveKBWithTests } from "../utils/clinicalDetection";
import { computeClinicalRecordHash, formatShortHash } from "../utils/integrityHash";
import { getUnifiedPatientRecord, extractClinicalSnapshot, formatSnapshotForPrompt } from "../core/ehr/centralRecord";
import { analyzeClinicalSnapshot, readSavedAIAnalysis, saveAIAnalysisResult } from "../core/ai/aiService";
import { fetchLatestSavedAnalysis } from "../lib/aiClient";
import { trackActivationEvent } from "../data/activationEvents";
import { evaluateRedFlags } from "../core/clinical/flagsEngine";
import { classifyEvaPain } from "../core/scales/evaStandard";
import { buildExecutiveSummaryAndNextSteps, buildSessionFieldRows, escapeHtml, extractSpecialTestsRows, formatDecimalBR, formatEnNumericText, formatEva, formatEvaWithLabel, formatDateBR, formatScaleScore, isEnglishLang, renderClinicalAiToHtml, resolveScaleInterpretation, safeList, safeText, sanitizeAiForReport, sanitizeCrefitoDisplay, sessaoLabel, sortLogsChronological, stripInternalAiMarkersFromClinicalOutput, todayBR, translateCifHeading, translateClinicalTerm } from "../core/reports/reportSanitizer";
import { StickySaveBar, UnsavedChangesModal, useUnsavedChangesGuard } from "../components/StickySaveBar";
import GuidedEvolutionPanel from "../components/GuidedEvolutionPanel";
import EvolutionStructuredFields from "../components/EvolutionStructuredFields";
import BeforeAfterPhotosSection from "../components/BeforeAfterPhotosSection";
import EvolutionCharts from "../components/EvolutionCharts";
import { readOrExtractStructuredPlan } from "../core/ai/aiService";
import { deduplicateLogsForDisplay } from "../core/evolution/logDedup";
import { buildSessionChecklistFromPlan } from "../core/evolution/structuredPlan";
import {
  mapChecklistToCategories,
  matchProcedureTagsForItem,
  buildDosePatchFromItem,
  buildPreFilledSessionPatch,
} from "../core/evolution/panelMapping";
import ClinicalAiFormattedText from "../components/ClinicalAiFormattedText";
import WhatsAppShareModal from "../components/WhatsAppShareModal";
import { buildEvolutionWhatsAppText, buildEvolutionReportHtml, buildReportWhatsAppText } from "../utils/whatsappShare";
import { downloadCompleteDossierHTML } from "../core/reports/fullBackupExport";
import { AI_CLINICAL_DISCLAIMER_EN, AI_CLINICAL_DISCLAIMER_PT } from "../config/site";
import {
  EVIDENCE, KB, generateCIF, calcIMC,
  PROCEDIMENTOS_CATEGORIES, REGION_TO_JOINT, MRC_LABELS,
} from "../data/orthoKnowledgeBase";
import { dedupeCifCodeStrings, groupCifByDomain, evaToQualifier } from "../data/cifEngine";

import Assessment from "../Assessment";
import ExpressAssessment from "../components/ExpressAssessment";
const EvidencePanel = lazy(() => import("../components/EvidencePanel"));

const LazyFallback = () => (
  <div style={{ padding: 40, textAlign: "center", color: "var(--textSub)", fontSize: 13 }}> Carregando...
  </div>
);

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
const inp = (extra={}) => ({ width:"100%", boxSizing:"border-box", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:13, padding:"9px 12px", outline:"none", fontFamily:F, ...extra });
const primaryBtn = (extra={}) => ({ background:"var(--primary)", color:"var(--primaryText)", border:"none", borderRadius:8, padding:"10px 18px", fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const ghostBtn = (extra={}) => ({ background:C.surface, color:C.textSub, border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 14px", fontSize:12, fontWeight:600, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });

const PROF_LABELS = { fisio: "Fisioterapeuta" };
let _gId = 200;

function SignaturePad({ label, value, onChange }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isTyped, setIsTyped] = useState(false);
  const [typedName, setTypedName] = useState("");

  useEffect(() => {
    if (!value && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [value]);

  const startDraw = (e) => {
    setIsDrawing(true);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX || (e.touches && e.touches[0].clientX)) - rect.left;
    const y = (e.clientY || (e.touches && e.touches[0].clientY)) - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = "#1a202c";
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX || (e.touches && e.touches[0].clientX)) - rect.left;
    const y = (e.clientY || (e.touches && e.touches[0].clientY)) - rect.top;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDraw = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const dataUrl = canvasRef.current?.toDataURL();
    if (dataUrl && dataUrl !== "data:,") onChange(dataUrl);
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setIsTyped(false);
    setTypedName("");
    onChange(null);
  };

  const saveTyped = () => {
    if (!typedName.trim()) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = "italic 18px 'Dancing Script','Brush Script MT',cursive";
    ctx.fillStyle = "#1a202c";
    ctx.textAlign = "center";
    ctx.fillText(typedName.trim(), canvas.width / 2, canvas.height / 2 + 6);
    onChange(canvas.toDataURL());
  };

  if (value) {
    return (
      <div style={{ position:"relative" }}>
        <img src={value} alt={label} style={{ width:"100%", height:"auto", maxHeight:70, border:"1px solid #E2E8F0", borderRadius:6 }} />
        <button onClick={clear} style={{ position:"absolute", top:2, right:2, background:"#EF4444", color:"#fff", border:"none", borderRadius:4, fontSize:9, cursor:"pointer", padding:"1px 5px" }}>×</button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize:10, color:"#7C8FA6", marginBottom:4 }}>{label}</div>
      <div style={{ display:"flex", gap:6, marginBottom:6 }}>
        <button type="button" onClick={() => setIsTyped(t => !t)} style={{
          background: isTyped ? "#0F6E56" : "transparent", color: isTyped ? "#fff" : "#7C8FA6",
          border: `1px solid ${isTyped ? "#0F6E56" : "#E2E8F0"}`, borderRadius:6,
          fontSize:10, padding:"4px 10px", cursor:"pointer", fontFamily:F
        }}>Digitar</button>
        <button type="button" onClick={clear} style={{
          background:"transparent", color:"#94A3B8", border:"1px solid #E2E8F0",
          borderRadius:6, fontSize:10, padding:"4px 10px", cursor:"pointer", fontFamily:F
        }}>Limpar</button>
      </div> {isTyped ? (
        <div style={{ display:"flex", gap:6 }}>
          <input value={typedName} onChange={e => setTypedName(e.target.value)}
            style={{ ...inp({ fontSize:12, flex:1 }) }} placeholder="Nome completo" />
          <button onClick={saveTyped} style={{ ...primaryBtn({ fontSize:10, padding:"5px 10px" }) }}>OK</button>
        </div>
      ) : (
        <canvas ref={canvasRef} width={250} height={70}
          onMouseDown={startDraw} onMouseMove={draw} onMouseUp={stopDraw} onMouseLeave={stopDraw}
          onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={stopDraw}
          style={{ border:"1px dashed #CBD5E1", borderRadius:6, cursor:"crosshair", background:"#fff", width:"100%", maxWidth:250 }} />
      )}
    </div>
  );
}

export default function Orthopedics({
  user,
  pt,
  up,
  regiao,
  setRegiao,
  tab,
  setTab,
  assessmentHistory,
  setAssessmentHistory,
  logs,
  setLogs,
  onPersistAssessment,
  onPersistLog,
  isExpress,
  setIsExpress,
  saveExpressAssessment,
  plan,
  planLabel,
  canUseFeature,
  tryFeature,
  onUpgrade,
  consumeAI,
  buyAndUseAI,
  aiRemaining,
  aiLimit,
  hasExpansion,
  purchaseAIExpansion,
  canExportFullReport = true,
  onPaywallExport,
  onBackToPatients,
  onOpenAgenda,
  onOpenFinanceiro,
  onOpenSubscription,
  theme = "light",
  onToggleTheme,
  onBackToModules,
  onLogout,
  paywallModal,
  expressModal,
}) {
  const { t, i18n } = useTranslation();
  const pid = pt?.id || pt?.nome;
  const matchesPatient = (recordPid) => {
    if (recordPid == null || !pt) return false;
    if (pt.id != null && String(recordPid) === String(pt.id)) return true;
    const isNumericRecordPid = typeof recordPid === "number" || /^\d+$/.test(String(recordPid));
    if (!isNumericRecordPid && pt.nome && String(recordPid) === String(pt.nome)) return true;
    return false;
  };
  const sortAssessmentsDesc = (list) => [...list].sort((a, b) => {
    const nb = Number(b.id);
    const na = Number(a.id);
    if (Number.isFinite(nb) && Number.isFinite(na) && nb !== na) return nb - na;
    const db = Date.parse(b.createdAt || b.data || b.date || 0) || 0;
    const da = Date.parse(a.createdAt || a.data || a.date || 0) || 0;
    return db - da;
  });
  const [focusedSection, setFocusedSection] = useState(null);

  // Anamnese
  const [queixa, setQueixa] = useState("");
  const [queixaKey, setQueixaKey] = useState("");
  const [localDor, setLocalDor] = useState([]);
  const [caraterDor, setCaraterDor] = useState([]);
  const [tempoDor, setTempoDor] = useState("");
  const [melhora, setMelhora] = useState([]);
  const [piora, setPiora] = useState([]);
  const [hda, setHda] = useState("");
  const [comorbid, setComorbid] = useState([]);
  const [antec, setAntec] = useState([]);
  const [meds, setMeds] = useState("");
  const [yellowFlagsState, setYellowFlagsState] = useState([]);
  const [selectedRedFlags, setSelectedRedFlags] = useState([]);

  // Funcional
  const [evaMov, setEvaMov] = useState(null);
  const [evaRep, setEvaRep] = useState(null);
  const [avds, setAvds] = useState([]);
  const [objTrat, setObjTrat] = useState([]);
  const [nivelAti, setNivelAti] = useState("");

  // Físico
  const [postura, setPostura] = useState([]);
  const [marcha, setMarcha] = useState("");
  const [edema, setEdema] = useState("");
  const [palpacao, setPalpacao] = useState("");
  const [sensib, setSensib] = useState("");
  const [reflexos, setReflexos] = useState("");
  const [forca, setForca] = useState([]);
  const addF = () => setForca(f => [...f, { id: _gId++, muscle: "", value: "" }]);
  const updF = (id, row) => setForca(f => f.map(r => r.id === id ? row : r));
  const remF = id => setForca(f => f.filter(r => r.id !== id));

  // Goniometria
  const [gonio, setGonio] = useState([{ id: 1, joint: "", movement: "", value: "" }]);
  const addG = () => setGonio(g => [...g, { id: _gId++, joint: "", movement: "", value: "" }]);
  const updG = (id, row) => setGonio(g => g.map(r => r.id === id ? row : r));
  const remG = id => setGonio(g => g.filter(r => r.id !== id));

  const [tests, setTests] = useState({});
  const [diagnosticoCinesio, setDiagnosticoCinesio] = useState("");
  const [obs, setObs] = useState("");
  const [aiLoad, setAiLoad] = useState(false);
  const [aiRecovering, setAiRecovering] = useState(false);
  const [aiProgress, setAiProgress] = useState(null);
  const [aiRes, setAiRes] = useState("");
  const [aiError, setAiError] = useState(null);
  const [aiFallback, setAiFallback] = useState(false);
  const [impressaoClinica, setImpressaoClinica] = useState("");

  const [signatures, setSignatures] = useState(() => {
    try { const d = localStorage.getItem("sasyra_signatures"); return d ? JSON.parse(d) : {}; } catch { return {}; }
  });
  const saveSignatures = (next) => {
    setSignatures(next);
    try { localStorage.setItem("sasyra_signatures", JSON.stringify(next)); } catch { /* ignore */ }
  };

  const [df, setDf] = useState({ data: todayBR(), eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", escalas: "", escalaData: null, sessionScales: [], pa: "", adms: [], mrcs: [], structuredDetails: {}, photos: {} });
  const [savedAssessmentFp, setSavedAssessmentFp] = useState("");
  const EMPTY_LOG_FP = JSON.stringify({ eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", adms: [], mrcs: [], structuredDetails: {}, guidedItems: [], photos: {} });
  const calcLogFp = (logObj, checklist = []) => JSON.stringify({
    eva: logObj?.eva ?? "",
    procedimentos: Array.isArray(logObj?.procedimentos) ? logObj.procedimentos : [],
    resposta: logObj?.resposta || "",
    evolucao: logObj?.evolucao || "",
    metas: logObj?.metas || "",
    adms: Array.isArray(logObj?.adms) ? logObj.adms : [],
    mrcs: Array.isArray(logObj?.mrcs) ? logObj.mrcs : [],
    structuredDetails: logObj?.structuredDetails || {},
    guidedItems: Array.isArray(checklist) ? checklist : [],
    photos: logObj?.photos || {},
  });
  const [savedLogFp, setSavedLogFp] = useState(EMPTY_LOG_FP);
  const savingLogRef = useRef(false);
  const hydratingUntilRef = useRef(0);
  const [guidedEnabled, setGuidedEnabled] = useState(false);
  const [guidedItems, setGuidedItems] = useState([]);
  const [orthoPhotos, setOrthoPhotos] = useState({});

  const [expandedCats, setExpandedCats] = useState([]);

  const guidedCategories = useMemo(
    () => (guidedEnabled ? mapChecklistToCategories(guidedItems, PROCEDIMENTOS_CATEGORIES) : []),
    [guidedEnabled, guidedItems]
  );

  const handleGuidedItemsChange = (nextItems) => {
    setGuidedItems(nextItems);
    const activeTags = new Set();
    let patchSource = null;
    for (const it of nextItems || []) {
      if (it.status === "feito" || it.status === "adaptado") {
        for (const tag of matchProcedureTagsForItem(it, PROCEDIMENTOS_CATEGORIES)) activeTags.add(tag);
        if (!patchSource) patchSource = it;
      }
    }
    const prevAutoTags = new Set();
    for (const it of guidedItems || []) {
      if (it.status === "feito" || it.status === "adaptado") {
        for (const tag of matchProcedureTagsForItem(it, PROCEDIMENTOS_CATEGORIES)) prevAutoTags.add(tag);
      }
    }
    setDf((prev) => {
      const currentProcs = Array.isArray(prev.procedimentos) ? prev.procedimentos : [];
      const kept = currentProcs.filter((p) => !prevAutoTags.has(p) || activeTags.has(p));
      const mergedProcs = Array.from(new Set([...kept, ...activeTags]));
      const nextSd = patchSource ? buildDosePatchFromItem(patchSource, prev.structuredDetails) : prev.structuredDetails;
      if (patchSource?.load && nextSd) {
        const hasUnit = (v) => /[a-zA-Z%]/.test(String(v || ""));
        const syncedLoad = hasUnit(patchSource.load) || !nextSd.carga ? String(patchSource.load) : nextSd.carga;
        const nextByCat = nextSd.byCategory?.["Cinesioterapia e Exercícios"]
          ? { ...nextSd.byCategory, "Cinesioterapia e Exercícios": { ...nextSd.byCategory["Cinesioterapia e Exercícios"], carga: syncedLoad } }
          : nextSd.byCategory;
        return { ...prev, procedimentos: mergedProcs, structuredDetails: { ...nextSd, carga: syncedLoad, ...(nextByCat ? { byCategory: nextByCat } : {}) } };
      }
      return { ...prev, procedimentos: mergedProcs, structuredDetails: nextSd };
    });
  };

  const handleProcedimentosChange = (nextProcs) => {
    const prevProcs = Array.isArray(df.procedimentos) ? df.procedimentos : [];
    const added = (nextProcs || []).filter((p) => !prevProcs.includes(p));
    setDf((f) => ({ ...f, procedimentos: nextProcs }));
    if (guidedEnabled && added.length > 0 && guidedItems.length > 0) {
      setGuidedItems((prev) =>
        prev.map((it) => {
          const itTags = matchProcedureTagsForItem(it, PROCEDIMENTOS_CATEGORIES);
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
      activePlan = readOrExtractStructuredPlan("ortopedica", pid, editingAssessmentIdRef.current, aiRes);
      if (guidedItems.length === 0 && activePlan) {
        activeItems = buildSessionChecklistFromPlan(activePlan);
        setGuidedItems(activeItems);
      }
    }
    if (next && (activeItems.length > 0 || activePlan)) {
      const matchedCats = mapChecklistToCategories(activeItems, PROCEDIMENTOS_CATEGORIES);
      if (matchedCats.length > 0) {
        setExpandedCats((prev) => Array.from(new Set([...prev, ...matchedCats])));
      }
      setDf((prev) => {
        const patch = buildPreFilledSessionPatch(activeItems, PROCEDIMENTOS_CATEGORIES, prev.procedimentos, prev.structuredDetails, activePlan);
        return { ...prev, procedimentos: patch.procedimentos, structuredDetails: patch.structuredDetails };
      });
    }
  };
  const [scaleModal, setScaleModal] = useState({ open: false, scale: null });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [assessmentScales, setAssessmentScales] = useState([]);
  const scalesSectionRef = useRef(null);
  const evolScalesSectionRef = useRef(null);
  const [videoLibraryOpen, setVideoLibraryOpen] = useState(false);
  const [waShare, setWaShare] = useState({ open: false, title: "", text: "", defaultRecipient: "patient", pdfHtml: "", pdfFileName: "SASYRA_Evolucao.pdf" });
  const [retificarState, setRetificarState] = useState({ open: false, logId: null });
  const [retificarForm, setRetificarForm] = useState({ ciente: false, justificativa: "", texto: "" });
  const [editLogId, setEditLogId] = useState(null);
  const [editingLog, setEditingLog] = useState(null);
  const [aiToast, setAiToast] = useState(null);
  const [selectedCif, setSelectedCif] = useState([]);

  const toggleCif = (formatted) => {
    setSelectedCif(prev => prev.includes(formatted) ? prev.filter(x => x !== formatted) : [...prev, formatted]);
  };

  const calcAssessmentFp = (src) => JSON.stringify({
    queixa: src.queixa || "",
    localDor: src.localDor || [],
    caraterDor: src.caraterDor || [],
    tempoDor: src.tempoDor || "",
    hda: src.hda || "",
    evaMov: src.evaMov ?? null,
    evaRep: src.evaRep ?? null,
    marcha: src.marcha || "",
    edema: src.edema || "",
    palpacao: src.palpacao || "",
    diagnosticoCinesio: src.diagnosticoCinesio || "",
    obs: src.obs || "",
    scales: src.scales || [],
  });
  const currentAssessmentFp = useMemo(() => calcAssessmentFp({
    queixa, localDor, caraterDor, tempoDor, hda, evaMov, evaRep,
    marcha, edema, palpacao, diagnosticoCinesio, obs, scales: assessmentScales,
  }), [queixa, localDor, caraterDor, tempoDor, hda, evaMov, evaRep, marcha, edema, palpacao, diagnosticoCinesio, obs, assessmentScales]);
  const currentLogFp = useMemo(() => JSON.stringify({
    eva: df.eva, procedimentos: df.procedimentos, resposta: df.resposta,
    evolucao: df.evolucao, metas: df.metas, adms: df.adms, mrcs: df.mrcs,
    structuredDetails: df.structuredDetails, guidedItems, photos: df.photos || {},
  }), [df.eva, df.procedimentos, df.resposta, df.evolucao, df.metas, df.adms, df.mrcs, df.structuredDetails, guidedItems, df.photos]);

  useEffect(() => {
    if (!pid) return;
    if (Date.now() < hydratingUntilRef.current || !savedAssessmentFp) {
      setSavedAssessmentFp(currentAssessmentFp);
    }
  }, [pid, currentAssessmentFp, savedAssessmentFp]);

  const isAssessmentDirty = Boolean(pid && savedAssessmentFp && currentAssessmentFp !== savedAssessmentFp);
  const isLogDirty = Boolean(pid && tab === "diario" && currentLogFp !== savedLogFp);
  const isDirty = isAssessmentDirty || isLogDirty;
  const {
    modalOpen: unsavedModalOpen,
    guardNavigation,
    confirmDiscard: confirmDiscardUnsaved,
    confirmSaveAndLeave: confirmSaveAndLeaveUnsaved,
    cancelNavigation: cancelUnsavedNavigation,
  } = useUnsavedChangesGuard({ isDirty, readOnly: isTrialReadOnly() });

  const loadAssessment = (a) => {
    hydratingUntilRef.current = Date.now() + 250;
    editingAssessmentIdRef.current = a.id != null ? a.id : null;
    setQueixa(a.queixa || ""); setQueixaKey(a.queixaKey || "");
    setLocalDor(a.localDor || []); setCaraterDor(a.caraterDor || []);
    setTempoDor(a.tempoDor || ""); setMelhora(a.melhora || []); setPiora(a.piora || []);
    setHda(a.hda || ""); setComorbid(a.comorbid || []); setAntec(a.antec || []);
    setMeds(a.meds || ""); setYellowFlagsState(a.yellowFlagsState || []); setSelectedRedFlags(a.selectedRedFlags || []);
    setEvaMov(a.evaMov ?? null); setEvaRep(a.evaRep ?? null);
    setAvds(a.avds || []); setObjTrat(a.objTrat || []); setNivelAti(a.nivelAti || "");
    setPostura(a.postura || []); setMarcha(a.marcha || ""); setEdema(a.edema || "");
    setPalpacao(a.palpacao || ""); setSensib(a.sensib || ""); setReflexos(a.reflexos || "");
    setForca(Array.isArray(a.forca) ? a.forca : (a.forca && typeof a.forca === "object" ? Object.entries(a.forca).filter(([, v]) => v).map(([k, v]) => ({ id: _gId++, muscle: k, value: v })) : []));
    setGonio(a.gonio || [{ id: 1, joint: "", movement: "", value: "" }]);
    setTests(a.tests || {}); setObs(a.obs || ""); setRegiao(a.regiao || "Centro-Oeste");
    setDiagnosticoCinesio(a.diagnosticoCinesio || "");
    setAssessmentScales(Array.isArray(a.scales) ? a.scales : []);
    setSelectedCif(Array.isArray(a.selectedCif) ? a.selectedCif : []);
    setImpressaoClinica(a.impressaoClinica || "");
    const cachedAi = a.aiRes || readSavedAIAnalysis("ortopedica", pid, null, a.id) || "";
    setAiRes(cachedAi);
    setSavedAssessmentFp(calcAssessmentFp(a));
  };

  const resetAssessment = () => {
    hydratingUntilRef.current = Date.now() + 250;
    editingAssessmentIdRef.current = null;
    setQueixa(""); setQueixaKey(""); setLocalDor([]); setCaraterDor([]);
    setTempoDor(""); setMelhora([]); setPiora([]); setHda("");
    setComorbid([]); setAntec([]); setMeds(""); setYellowFlagsState([]); setSelectedRedFlags([]);
    setEvaMov(null); setEvaRep(null); setAvds([]); setObjTrat([]); setNivelAti("");
    setPostura([]); setMarcha(""); setEdema(""); setPalpacao(""); setSensib("");
    setReflexos(""); setForca([]);
    setGonio([{ id: 1, joint: "", movement: "", value: "" }]);
    setTests({}); setObs(""); setRegiao("Centro-Oeste");
    setDiagnosticoCinesio(""); setAiRes(""); setImpressaoClinica("");
    setAiError(null); setAiFallback(false); setAiLoad(false); setAiRecovering(false); setAiProgress(null);
    setAssessmentScales([]); setSelectedCif([]);
    setDf({ data: todayBR(), eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", escalas: "", escalaData: null, sessionScales: [], pa: "", adms: [], mrcs: [] });
    setSavedAssessmentFp(calcAssessmentFp({}));
  };

  const confirmResetAssessment = () => {
    const hasFilled = Boolean(
      String(queixa || "").trim() ||
      (Array.isArray(localDor) && localDor.length > 0) ||
      isEvaValid ||
      (Array.isArray(gonio) && gonio.some(g => g?.value !== "" && g?.value !== null && g?.value !== undefined)) ||
      hasFilledTests ||
      (Array.isArray(assessmentScales) && assessmentScales.length > 0) ||
      String(impressaoClinica || "").trim()
    );
    if (hasFilled && typeof window !== "undefined" && typeof window.confirm === "function") {
      if (!window.confirm("Existem dados preenchidos na avaliação atual. Deseja descartá-los e iniciar uma nova avaliação?")) {
        return false;
      }
    }
    resetAssessment();
    return true;
  };

  const lastPidRef = useRef(null);
  const hydratedPidsRef = useRef(new Set());
  const saveGuardRef = useRef(false);
  const editingAssessmentIdRef = useRef(null);
  const expressSnapshotRef = useRef(null);

  const captureExpressSnapshot = () => {
    expressSnapshotRef.current = {
      queixa,
      queixaKey,
      localDor: Array.isArray(localDor) ? [...localDor] : [],
      regiao,
      impressaoClinica,
      evaMov,
      evaRep,
    };
  };

  const restoreExpressSnapshot = () => {
    const snap = expressSnapshotRef.current;
    if (snap) {
      setQueixa(snap.queixa);
      setQueixaKey(snap.queixaKey);
      setLocalDor(snap.localDor);
      if (snap.regiao !== undefined) setRegiao?.(snap.regiao);
      setImpressaoClinica(snap.impressaoClinica);
      setEvaMov(snap.evaMov);
      setEvaRep(snap.evaRep);
      expressSnapshotRef.current = null;
    } else if (pid) {
      const patientAssessments = assessmentHistory.filter(a => matchesPatient(a.patientId));
      if (patientAssessments.length > 0) {
        const sorted = sortAssessmentsDesc(patientAssessments);
        loadAssessment(sorted[0]);
      }
    }
    setIsExpress(false);
  };
  useEffect(() => {
    if (!pid) {
      resetAssessment();
      lastPidRef.current = null;
      return;
    }
    const patientAssessments = assessmentHistory.filter(a => matchesPatient(a.patientId));
    const pidChanged = lastPidRef.current !== pid;
    if (pidChanged) {
      lastPidRef.current = pid;
      if (patientAssessments.length > 0) {
        const sorted = sortAssessmentsDesc(patientAssessments);
        loadAssessment(sorted[0]);
        hydratedPidsRef.current.add(pid);
      } else {
        resetAssessment();
      }
      return;
    }
    if (!hydratedPidsRef.current.has(pid) && patientAssessments.length > 0) {
      const sorted = sortAssessmentsDesc(patientAssessments);
      loadAssessment(sorted[0]);
      hydratedPidsRef.current.add(pid);
    }
  }, [pid, assessmentHistory]);

  // Ao abrir a avaliação/relatório, carrega a última análise já gravada no servidor
  // (ai_analyses) para o paciente/avaliação/módulo — exibe formatada SEM gerar e SEM consumir.
  useEffect(() => {
    if (!pid) return;
    let active = true;
    const targetAssessmentId = editingAssessmentIdRef.current;
    const patientAssessments = assessmentHistory.filter(a => matchesPatient(a.patientId));
    const activeAssessment = targetAssessmentId != null
      ? patientAssessments.find(a => String(a.id) === String(targetAssessmentId))
      : (patientAssessments.length > 0
          ? sortAssessmentsDesc(patientAssessments)[0]
          : null);
    fetchLatestSavedAnalysis({
      moduleId: "ortopedica",
      patientId: pid,
      assessmentId: activeAssessment?.id ?? targetAssessmentId,
    })
      .then((saved) => {
        if (!active || !saved?.text) return;
        if (saved.patientId != null && String(saved.patientId) !== String(pid)) return;
        if (
          activeAssessment?.id != null &&
          saved.assessmentId != null &&
          String(saved.assessmentId) !== String(activeAssessment.id)
        ) {
          return;
        }
        if (saved.assessmentId != null) {
          const assessCreatedMs = activeAssessment?.createdAt
            ? new Date(activeAssessment.createdAt).getTime()
            : NaN;
          const savedCreatedMs = saved.createdAt ? new Date(saved.createdAt).getTime() : NaN;
          if (
            Number.isFinite(assessCreatedMs) &&
            Number.isFinite(savedCreatedMs) &&
            savedCreatedMs < assessCreatedMs - 60000
          ) {
            return;
          }
        }
        setAiRes((prev) => (prev ? prev : saved.text));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [pid, assessmentHistory]);

  useEffect(() => {
    // Propaga para goniometria SOMENTE regiões confirmadas manualmente no mapa (localDor),
    // evitando vazamento automático de regiões inferidas por texto (ex.: Torácica / Quadril E).
    const confirmedRegions = Array.isArray(localDor) ? localDor : [];
    const suggested = [...new Set(confirmedRegions.map(r => REGION_TO_JOINT[r]).filter(Boolean))];
    setGonio(g => {
      const manual = g.filter(r => (r.movement && r.movement !== "") || (r.value && r.value !== ""));
      const next = [...manual];
      suggested.forEach(j => {
        if (!next.some(r => r.joint === j)) next.push({ id: _gId++, joint: j, movement: "", value: "" });
      });
      if (next.length === 0) next.push({ id: _gId++, joint: "", movement: "", value: "" });
      return next;
    });
  }, [localDor]);

  const currentPatientAssessments = useMemo(
    () => (Array.isArray(assessmentHistory) ? assessmentHistory.filter(a => a && matchesPatient(a.patientId)) : []),
    [assessmentHistory, pt?.id, pt?.nome]
  );

  const currentLogs = useMemo(() => {
    const list = logs.filter(l => matchesPatient(l.patientId));
    // Deduplicação apenas de exibição (legado e versões editadas append-only): nunca apaga o registro original.
    const deduped = deduplicateLogsForDisplay(list);
    // Ordena cronologicamente (mais antiga primeiro) para numeração sequencial 1, 2, 3...
    return deduped.sort((a, b) => {
      const ta = a.recordedAt || a.data || a.date || "";
      const tb = b.recordedAt || b.data || b.date || "";
      const cmp = String(ta).localeCompare(String(tb));
      if (cmp !== 0) return cmp;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
  }, [logs, pid]);
  const kb = useMemo(() => resolveKBWithTests(queixaKey, KB), [queixaKey]);
  const queixaKeys = useMemo(() => detectMultipleKB(queixa), [queixa]);
  const kbList = useMemo(() => queixaKeys.map(k => resolveKBWithTests(k, KB)).filter(Boolean), [queixaKeys]);
  const evidence = EVIDENCE[queixaKey];
  const cifSuggestions = useMemo(
    () => dedupeCifCodeStrings([...new Set(queixaKeys.flatMap(k => EVIDENCE[k]?.cif || []))], { maxTotal: 10 }),
    [queixaKeys]
  );
  const mergedRedFlags = useMemo(() => [...new Set(kbList.flatMap(k => k?.redFlags || []))], [kbList]);
  const mergedEscalas = useMemo(() => [...new Set(kbList.flatMap(k => k?.escalas || []))], [kbList]);
  const autoCIF = useMemo(
    () => {
      const gonioWithRef = (gonio || []).map(g => ({
        ...g,
        ref: g?.joint && g?.movement ? getRef(g.movement, g.joint) : null,
      }));
      const dataCif = generateCIF({
        evaMov,
        evaRep,
        avds,
        localDor,
        gonio: gonioWithRef,
        forca,
        tests,
        yellowFlags: yellowFlagsState,
        tempoDor,
        queixaKeys,
      });
      // Mescla os CIF sugeridos pela condição (4 domínios b/s/d/e) com os qualificadores
      // calculados pelos dados, para que funções (b) e atividades (d) também apareçam
      // clicáveis mesmo quando nem todos os campos foram preenchidos.
      const dataMap = new Map();
      for (const item of dataCif) {
        if (item?.code) dataMap.set(item.code, item);
      }
      const defaultQ = (evaMov !== null && evaMov !== undefined && evaMov !== "")
        ? evaToQualifier(evaMov)
        : 2;
      const merged = [];
      const seen = new Set();
      for (const code of cifSuggestions) {
        const enriched = dataMap.get(code);
        if (enriched) {
          merged.push(enriched);
          seen.add(code);
        } else {
          merged.push({ code, qualifier: defaultQ });
        }
      }
      for (const item of dataCif) {
        if (item?.code && !seen.has(item.code)) merged.push(item);
      }
      return merged;
    },
    [evaMov, evaRep, avds, localDor, gonio, forca, tests, yellowFlagsState, tempoDor, queixaKeys, cifSuggestions]
  );
  const imc = useMemo(() => calcIMC(pt?.peso, pt?.altura), [pt?.peso, pt?.altura]);

  const cifForReport = useMemo(() => {
    // Somente códigos CIF confirmados explicitamente pelo fisioterapeuta entram no relatório.
    // Sugestões automáticas (ex.: clique no BodyMap) ficam apenas como rascunho/sugestão.
    if (!Array.isArray(selectedCif) || selectedCif.length === 0) return [];
    const normalized = (Array.isArray(autoCIF) ? autoCIF : []).map(item => {
      if (typeof item === "string") return { code: item, formatted: item };
      return { ...item, formatted: item?.formatted || `${item?.code}.${item?.qualifier}` || item?.code };
    });
    const matched = normalized.filter(item => selectedCif.includes(item.formatted) || selectedCif.includes(item.code));
    const seen = new Set(matched.map(m => m.formatted || m.code));
    for (const selCode of selectedCif) {
      if (!seen.has(selCode)) {
        const base = String(selCode).split(".")[0];
        matched.push({ code: base, formatted: selCode });
      }
    }
    return matched;
  }, [autoCIF, selectedCif]);

  const isEvaValid = evaMov !== null && evaMov !== undefined && evaMov !== "";
  const hasFilledTests = kbList.length > 0 && Object.values(tests || {}).some(v => v !== "" && v !== undefined && v !== null && v !== "Não realizado");
  const fisicoDone = Boolean(marcha || edema || palpacao || (postura?.length > 0) || (forca?.some(f => f?.value)));
  const { steps: progSteps, pct: progPct } = useProgress(pt, queixa, isEvaValid ? evaMov : null, gonio, hasFilledTests ? tests : {}, kb, fisicoDone);

  const saveAssessment = async (opts = {}) => {
    if (!pid) return false;
    if (isTrialReadOnly()) {
      if (!opts?.silent) notifyTrialReadOnlyBlocked();
      return false;
    }
    const hasMinClinicalContent = Boolean(
      String(queixa || "").trim() ||
      (Array.isArray(localDor) && localDor.length > 0) ||
      isEvaValid ||
      (Array.isArray(gonio) && gonio.some(g => g?.value !== "" && g?.value !== null && g?.value !== undefined)) ||
      hasFilledTests ||
      (Array.isArray(assessmentScales) && assessmentScales.length > 0) ||
      String(impressaoClinica || "").trim()
    );
    if (!hasMinClinicalContent) {
      if (!opts?.silent) {
        setAiToast("Preencha ao menos a queixa, dor, mapa corporal ou exame antes de salvar.");
        setTimeout(() => setAiToast(null), 5000);
      }
      return false;
    }
    if (saveGuardRef.current) return false;
    saveGuardRef.current = true;
    try {
    const nowIso = new Date().toISOString();
    const prevEntries = assessmentHistory.filter(a => matchesPatient(a.patientId));
    const firstAssessmentForPatient = prevEntries.length === 0;
    if (firstAssessmentForPatient) {
      trackActivationEvent("first_assessment_completed", { moduleId: "ortopedica" });
    }
    const prevEntry = prevEntries.length > 0 ? prevEntries[prevEntries.length - 1] : null;
    const prevTrail = Array.isArray(prevEntry?.auditTrail) ? prevEntry.auditTrail : [];
    const recordedBy = {
      nome: user?.nome || "Fisioterapeuta",
      crefito: user?.crefito || "",
    };
    const coreFields = {
      patientId: pid,
      queixa, queixaKey, localDor, caraterDor, tempoDor, melhora, piora, hda,
      comorbid, antec, meds, yellowFlagsState, selectedRedFlags, evaMov, evaRep, avds, objTrat, nivelAti,
      postura, marcha, edema, palpacao, sensib, reflexos, forca, gonio, tests, obs, regiao,
      diagnosticoCinesio, aiRes, scales: assessmentScales, selectedCif,
    };
    const contentHash = computeClinicalRecordHash({ ...coreFields, data: nowIso.slice(0, 10), recordedBy });

    const editingId = editingAssessmentIdRef.current;
    const editingEntry = editingId != null ? assessmentHistory.find(a => String(a.id) === String(editingId)) : null;
    if (editingEntry) {
      const updatedEntry = {
        ...editingEntry,
        ...coreFields,
        date: nowIso.slice(0, 10),
        data: nowIso.slice(0, 10),
        updatedAt: nowIso,
        contentHash,
        recordedBy,
        auditTrail: [
          ...(Array.isArray(editingEntry.auditTrail) ? editingEntry.auditTrail : []).slice(-19),
          { at: nowIso, action: "edited", by: recordedBy.nome, crefito: recordedBy.crefito, contentHash },
        ],
      };
      let finalUpdated = updatedEntry;
      if (onPersistAssessment) {
        const saved = await onPersistAssessment({ ...updatedEntry, patientHint: pt });
        if (saved === null) return false;
        if (saved?.id != null) {
          editingAssessmentIdRef.current = saved.id;
          finalUpdated = { ...updatedEntry, ...saved };
        }
      }
      setAssessmentHistory(prev => prev.map(a => (String(a.id) === String(editingId) ? finalUpdated : a)));
      hydratedPidsRef.current.add(pid);
      setSavedAssessmentFp(currentAssessmentFp);
      return true;
    }

    const todayStr = nowIso.slice(0, 10);
    const duplicateToday = prevEntries.some(a =>
      a.contentHash === contentHash && ((a.date || a.data) === todayStr)
    );
    if (duplicateToday) {
      window.alert("Avaliação idêntica já foi salva hoje para este paciente. Nenhuma duplicata foi criada.");
      return;
    }
    const entry = {
      id: Date.now(),
      date: nowIso.slice(0, 10),
      data: nowIso.slice(0, 10),
      createdAt: nowIso,
      updatedAt: nowIso,
      supersedesId: prevEntry?.id || null,
      recordedBy,
      contentHash,
      isLocked: true,
      auditTrail: [
        ...prevTrail.slice(-19),
        {
          at: nowIso,
          action: prevEntry ? "new_version" : "created",
          by: recordedBy.nome,
          crefito: recordedBy.crefito,
          contentHash,
        },
      ],
      ...coreFields,
    };
    let finalEntry = entry;
    if (onPersistAssessment) {
      const saved = await onPersistAssessment({ ...entry, patientHint: pt });
      if (saved === null) return false;
      if (saved?.id != null) {
        editingAssessmentIdRef.current = saved.id;
        finalEntry = { ...entry, ...saved };
      }
    }
    setAssessmentHistory(prev => [...prev, finalEntry]);
    hydratedPidsRef.current.add(pid);
    setSavedAssessmentFp(currentAssessmentFp);
    return true;
    } finally {
      saveGuardRef.current = false;
    }
  };

  const runAI = async (payPerUse = false) => {
    setAiLoad(true); setAiRes(""); setAiError(null); setAiFallback(false);
    try {
      const unified = pid ? getUnifiedPatientRecord(pt) : null;
      const snapshot = unified ? extractClinicalSnapshot(unified, "ortopedica") : null;
      const crossContext = snapshot && snapshot.specialties?.length > 1
        ? `\n\nHISTÓRICO INTEGRADO MULTIESPECIALIDADE:\n${formatSnapshotForPrompt(snapshot)}`
        : "";

      const summary = [
        `Paciente: [ANONIMIZADO], Idade: ${calcIdade}, Sexo: ${safeText(pt.sexo)}, Lateralidade: ${safeText(pt.lateralidade)}, Ocupação: ${safeText(pt.profissao)}`,
        `IMC: ${imc?.value || "—"} (${imc?.l || "—"}), Peso: ${safeText(pt.peso)}kg, Altura: ${safeText(pt.altura)}cm`,
        `Queixa: ${queixa}`,
        `Local: ${localDor.join(", ")} | Caráter: ${caraterDor.join(", ")} | Tempo: ${tempoDor}`,
        `Melhora: ${melhora.join(", ")} | Piora: ${piora.join(", ")}`,
        `HDA: ${hda}`,
        `EVA mov: ${evaMov ?? "—"}/10 | EVA rep: ${evaRep ?? "—"}/10`,
        `Nível atividade: ${nivelAti} | AVDs comprometidas: ${avds.join(", ")}`,
        `Postura: ${postura.join(", ")} | Marcha: ${marcha}`,
        `Edema: ${edema} | Sensibilidade: ${sensib} | Reflexos: ${reflexos}`,
        `Força: ${forca.filter(r => r.value).map(r => `${r.muscle}:${r.value}`).join(", ")}`,
        `Goniometria: ${gonio.filter(g => g.value).map(g => `${g.joint} ${g.movement}:${g.value}°`).join("; ")}`,
        `Testes: ${Object.entries(tests).filter(([, v]) => v && v !== "Não realizado").map(([k, v]) => { const s = k.indexOf("|"); return s > 0 ? `${k.slice(0, s)} — ${k.slice(s + 1)}: ${v}` : `${k}: ${v}`; }).join("; ")}`,
        `Comorbidades: ${comorbid.join(", ")} | Antecedentes: ${antec.join(", ")} | Medicamentos: ${meds}`,
        `Red Flags: ${selectedRedFlags.join(", ") || "Nenhuma"} | Yellow flags: ${yellowFlagsState.join(", ")}`,
        `CIF auto (por domínio): ${groupCifByDomain(autoCIF, { maxTotal: 10 }).map(g => `${g.heading}: ${g.items.map(c => c.formatted || `${c.code}.${c.qualifier}`).join(", ")}`).join(" | ")}`,
        `Observações: ${obs}`,
        crossContext,
      ].filter(Boolean).join("\n");

      const appliedOrthoScales = [];
      if (evaMov !== null && evaMov !== undefined && evaMov !== "") {
        appliedOrthoScales.push({
          name: "Escala Visual Analógica (EVA — Movimento)",
          score: Number(evaMov),
          max: 10,
          classification: classifyEvaPain(evaMov, i18n.language || "pt-BR")?.level || "Sem dor",
        });
      }
      const pushScale = (s) => {
        if (!s) return;
        const hasPctScore = s.pct != null && s.pct !== "" && s.max == null;
        const isAses = s.scale === "ases" || s.shortName === "ASES" || /\bases\b/i.test(s.scaleName || "");
        appliedOrthoScales.push({
          name: s.scaleName || s.shortName || s.scale,
          score: hasPctScore ? s.pct : (s.raw ?? s.score ?? null),
          max: hasPctScore ? 100 : (s.max ?? null),
          rawScore: s.raw ?? null,
          rawMax: s.maxRaw ?? (isAses ? 58 : null),
          pct: s.pct ?? null,
          classification: s.interpretation || "",
        });
      };
      for (const s of assessmentScales || []) pushScale(s);
      for (const s of df?.sessionScales || []) pushScale(s);
      if (!(df?.sessionScales?.length) && df?.escalaData) pushScale(df.escalaData);
      for (const l of currentLogs || []) {
        if (l?.sessionScales?.length) for (const s of l.sessionScales) pushScale(s);
        else if (l?.escalaData) pushScale(l.escalaData);
      }

      const result = await analyzeClinicalSnapshot({
        moduleId: "ortopedica",
        specialty: "ortopedica",
        language: i18n.language || "pt-BR",
        patientId: pid,
        assessmentId: editingAssessmentIdRef.current,
        patientName: pt.nome,
        queixa,
        snapshot,
        appliedScales: appliedOrthoScales,
        summaryText: summary,
        quotaHandler: ({ phase, result: aiResult }) => {
          if (phase === "check") {
            if (!payPerUse && aiRemaining <= 0 && !canUseFeature?.("ai")) {
              return { allowed: false, reason: "Limite de avaliações/análises do plano atingido." };
            }
            return { allowed: true, deferredCommit: true };
          }
          if (phase === "commit") {
            if (aiResult?.fallback) {
              return { allowed: true, skipped: true };
            }
            if (aiResult?.quota && typeof aiResult.quota.used === "number") {
              return { allowed: true, synced: true };
            }
            const ok = payPerUse ? buyAndUseAI() : consumeAI();
            return { allowed: ok };
          }
          return { allowed: true };
        },
        onRecovering: (v) => setAiRecovering(v),
        onProgress: (info) => setAiProgress(info),
      });
      const text = result && typeof result.text === "string" ? result.text : "";
      setAiRes(text);
      setAiFallback(Boolean(result?.fallback));
      if (text && pid) {
        const activeAssessId = editingAssessmentIdRef.current;
        saveAIAnalysisResult("ortopedica", pid, text, { model: result?.model, assessmentId: activeAssessId });
        if (activeAssessId != null && !isTrialReadOnly()) {
          const existingEntry = assessmentHistory.find(a => String(a.id) === String(activeAssessId));
          if (existingEntry) {
            const updated = { ...existingEntry, aiRes: text, updatedAt: new Date().toISOString() };
            setAssessmentHistory(prev => prev.map(a => (String(a.id) === String(activeAssessId) ? updated : a)));
            onPersistAssessment?.(updated);
          }
        }
      }
      if (text) {
        setAiToast(result?.fallback ? "Análise de contingência local gerada (sem IA) — nenhum crédito descontado." : "Análise por IA concluída!");
        setTimeout(() => setAiToast(null), 5000);
      }
    } catch (err) {
      const rawMsg = String(err?.message || err || "");
      const isAuthError = /autentica|token|jwt|bearer|authorization|inv[aá]lido|expirad|401|403|sess[aã]o/i.test(rawMsg);
      const isRuntimeError = /is not a function|undefined|null\b|TypeError|ReferenceError|Cannot read|Cannot call/i.test(rawMsg);
      const isTechnical = /\/api\/anthropic|chave de api|proxy|instabilidade|servidor/i.test(rawMsg);
      let safeMsg;
      if (isAuthError) {
        safeMsg = "Sua sessão expirou. Saia e entre novamente para continuar usando a análise por IA — nenhum crédito foi descontado.";
      } else if (isRuntimeError || isTechnical || !rawMsg) {
        safeMsg = "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";
      } else {
        safeMsg = rawMsg;
      }
      setAiError(safeMsg);
      setAiRes("");
    } finally {
      setAiLoad(false);
      setAiRecovering(false);
      setAiProgress(null);
    }
  };

  const addLog = async () => {
    if (isTrialReadOnly()) {
      notifyTrialReadOnlyBlocked();
      return false;
    }
    if (savingLogRef.current) return false;
    if (!editLogId && !isLogDirty) return false;
    savingLogRef.current = true;
    try {
      const nowIso = new Date().toISOString();
      const recordedBy = {
        nome: user?.nome || "Fisioterapeuta",
        crefito: user?.crefito || "",
      };
      if (editLogId && editingLog) {
        const prevSnapshot = {
          eva: editingLog.eva, procedimentos: editingLog.procedimentos || [],
          resposta: editingLog.resposta || "", evolucao: editingLog.evolucao || "",
          metas: editingLog.metas || "", pa: editingLog.pa || "",
          adms: editingLog.adms || [], mrcs: editingLog.mrcs || [],
          sessionScales: editingLog.sessionScales || [], escalaData: editingLog.escalaData || null,
        };
        const updated = {
          ...editingLog,
          ...df,
          guidedChecklist: guidedItems,
          phaseWorked: df.structuredDetails?.faseAtual || df.structuredDetails?.phaseWorked || "",
          editedAt: nowIso,
          auditTrail: [
            ...(Array.isArray(editingLog.auditTrail) ? editingLog.auditTrail : []).slice(-19),
            { at: nowIso, action: "edited_within_window", by: recordedBy.nome, crefito: recordedBy.crefito, previous: prevSnapshot },
          ],
        };
        const contentHash = computeClinicalRecordHash({ ...updated, structuredDetails: df.structuredDetails, guidedChecklist: guidedItems, editedAt: nowIso });
        const updatedWithHash = { ...updated, contentHash };
        let persisted = updatedWithHash;
        if (onPersistLog) {
          const savedLog = await onPersistLog(updatedWithHash);
          if (savedLog === null) return false;
          if (savedLog?.id != null) {
            persisted = {
              ...updatedWithHash,
              ...savedLog,
              procedimentos: savedLog.procedimentos?.length ? savedLog.procedimentos : updatedWithHash.procedimentos,
              structuredDetails: Object.keys(savedLog.structuredDetails || {}).length ? savedLog.structuredDetails : updatedWithHash.structuredDetails,
              guidedChecklist: savedLog.guidedChecklist?.length ? savedLog.guidedChecklist : updatedWithHash.guidedChecklist,
              photos: Object.keys(savedLog.photos || {}).length ? savedLog.photos : updatedWithHash.photos,
            };
          }
        }
        setLogs(prev => prev.map(l => (l.id === editLogId ? persisted : l)));
        setEditLogId(null);
        setEditingLog(null);
        setGuidedItems([]);
        setGuidedEnabled(false);
        setExpandedCats([]);
        setDf({ data: todayBR(), eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", escalas: "", escalaData: null, sessionScales: [], pa: "", adms: [], mrcs: [], structuredDetails: {}, guidedChecklist: [], photos: {} });
        setSavedLogFp(EMPTY_LOG_FP);
        return true;
      }
      const nextLogBase = {
        ...df,
        guidedChecklist: guidedItems,
        phaseWorked: df.structuredDetails?.faseAtual || df.structuredDetails?.phaseWorked || "",
        id: Date.now(),
        patientId: pid,
        moduleId: "ortopedica",
        sessaoNum: currentLogs.length + 1,
        recordedAt: nowIso,
        recordedBy,
        immutableNotice: true,
        isLocked: true,
      };
      const contentHash = computeClinicalRecordHash(nextLogBase);
      const newLog = { ...nextLogBase, contentHash };
      let persistedNew = newLog;
      if (onPersistLog) {
        const savedLog = await onPersistLog(newLog);
        if (savedLog === null) return false;
        if (savedLog?.id != null) {
          persistedNew = {
            ...newLog,
            ...savedLog,
            procedimentos: savedLog.procedimentos?.length ? savedLog.procedimentos : newLog.procedimentos,
            structuredDetails: Object.keys(savedLog.structuredDetails || {}).length ? savedLog.structuredDetails : newLog.structuredDetails,
            guidedChecklist: savedLog.guidedChecklist?.length ? savedLog.guidedChecklist : newLog.guidedChecklist,
            photos: Object.keys(savedLog.photos || {}).length ? savedLog.photos : newLog.photos,
          };
        }
      }
      setLogs(l => [persistedNew, ...l]);
      const clearedDf = { data: todayBR(), eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", escalas: "", escalaData: null, sessionScales: [], pa: "", adms: [], mrcs: [], structuredDetails: {}, guidedChecklist: [], photos: {} };
      setDf(clearedDf);
      setGuidedItems([]);
      setGuidedEnabled(false);
      setExpandedCats([]);
      setSavedLogFp(EMPTY_LOG_FP);
      return true;
    } catch {
      return false;
    } finally {
      savingLogRef.current = false;
    }
  };

  const logAgeMinutes = (log) => {
    const ts = log?.recordedAt || log?.createdAt || log?.data;
    if (!ts) return Infinity;
    const t = new Date(ts).getTime();
    if (Number.isNaN(t)) return Infinity;
    return Math.floor((Date.now() - t) / 60000);
  };

  const openRetificar = (log) => {
    setRetificarForm({ ciente: false, justificativa: "", texto: "" });
    setRetificarState({ open: true, logId: log.id });
  };

  const submitRetificar = () => {
    if (isTrialReadOnly()) {
      notifyTrialReadOnlyBlocked();
      return false;
    }
    if (!retificarForm.ciente || !retificarForm.texto.trim()) return;
    const retEntry = {
      at: new Date().toISOString(),
      by: user?.nome || "Fisioterapeuta",
      crefito: user?.crefito || "",
      justificativa: retificarForm.justificativa.trim(),
      texto: retificarForm.texto.trim(),
    };
    setLogs(prev => prev.map(l => (l.id === retificarState.logId ? { ...l, retificacoes: [...(l.retificacoes || []), retEntry] } : l)));
    setRetificarState({ open: false, logId: null });
    setRetificarForm({ ciente: false, justificativa: "", texto: "" });
  };

  const startEditLog = (log) => {
    setEditingLog(log);
    setEditLogId(log.id);
    const rawSd = log.structuredDetails && typeof log.structuredDetails === "object" ? log.structuredDetails : {};
    const nextChecklist = Array.isArray(log.guidedChecklist) ? log.guidedChecklist : [];
    const cinesioCat = rawSd.byCategory?.["Cinesioterapia e Exercícios"] || {};
    const checklistLoad = nextChecklist.find((it) => it?.load)?.load || "";
    const pickBestCarga = (...vals) => {
      const nonEmpty = vals.map((v) => String(v || "").trim()).filter(Boolean);
      return nonEmpty.find((v) => /[a-zA-Z%]/.test(v)) || nonEmpty[0] || "";
    };
    const bestCarga = pickBestCarga(rawSd.carga, cinesioCat.carga, checklistLoad);
    const nextSd = bestCarga
      ? {
          ...rawSd,
          carga: bestCarga,
          ...(rawSd.byCategory?.["Cinesioterapia e Exercícios"]
            ? { byCategory: { ...rawSd.byCategory, "Cinesioterapia e Exercícios": { ...cinesioCat, carga: bestCarga } } }
            : {}),
        }
      : rawSd;
    const nextPhotos = log.photos && typeof log.photos === "object" ? log.photos : {};
    setGuidedItems(nextChecklist);
    setGuidedEnabled(nextChecklist.length > 0);
    const catsFromSd = nextSd.byCategory && typeof nextSd.byCategory === "object" ? Object.keys(nextSd.byCategory) : [];
    const catsFromChecklist = nextChecklist.length > 0 ? mapChecklistToCategories(nextChecklist, PROCEDIMENTOS_CATEGORIES) : [];
    setExpandedCats(Array.from(new Set([...catsFromSd, ...catsFromChecklist])));
    const loadedDf = {
      data: log.data || log.date || todayBR(),
      eva: log.eva ?? "",
      procedimentos: Array.isArray(log.procedimentos) ? log.procedimentos : [],
      resposta: log.resposta || "",
      evolucao: log.evolucao || "",
      metas: log.metas || "",
      escalas: log.escalas || "",
      escalaData: log.escalaData || null,
      sessionScales: Array.isArray(log.sessionScales) ? log.sessionScales : [],
      pa: log.pa || "",
      adms: Array.isArray(log.adms) ? log.adms : [],
      mrcs: Array.isArray(log.mrcs) ? log.mrcs : [],
      structuredDetails: nextSd,
      guidedChecklist: nextChecklist,
      photos: nextPhotos,
    };
    setDf(loadedDf);
    setSavedLogFp(calcLogFp(loadedDf, nextChecklist));
  };

  const cancelEditLog = () => {
    setEditLogId(null);
    setEditingLog(null);
    setGuidedItems([]);
    setGuidedEnabled(false);
    setExpandedCats([]);
    setDf({ data: todayBR(), eva: "", procedimentos: [], resposta: "", evolucao: "", metas: "", escalas: "", escalaData: null, sessionScales: [], pa: "", adms: [], mrcs: [], structuredDetails: {}, guidedChecklist: [], photos: {} });
    setSavedLogFp(EMPTY_LOG_FP);
  };

  const handleScaleSave = (result) => {
    const str = `${result.shortName}: ${formatScaleScore(result)} — ${result.interpretation}`;
    setDf(f => {
      const sessionScales = [...(f.sessionScales || [])];
      const idx = sessionScales.findIndex(s => (s.scale || s.shortName) === (result.scale || result.shortName) || s.shortName === result.shortName);
      if (idx >= 0) sessionScales[idx] = result;
      else sessionScales.push(result);
      return { ...f, escalas: str, escalaData: result, sessionScales };
    });
    setScaleModal({ open: false, scale: null });
  };

  const setSessionScales = (next) => {
    setDf(f => ({ ...f, sessionScales: next, escalaData: next?.length ? next[next.length - 1] : null, escalas: next?.length ? `${next[next.length - 1].shortName}: ${formatScaleScore(next[next.length - 1])} — ${next[next.length - 1].interpretation}` : "" }));
  };

  const handlePrintFullReport = () => {
    if (!canExportFullReport && typeof onPaywallExport === "function") {
      onPaywallExport();
      return;
    }
    trackActivationEvent("report_generated", { moduleId: "ortopedica" });
    window.print();
  };

  // Exportação em texto puro (.txt) — liberada mesmo no Trial (portabilidade).
  const handleExportReportTxt = () => {
    const lang = i18n.language || "pt-BR";
    const en = isEnglishLang(lang);
    const locale = en ? "en-US" : "pt-BR";
    const lines = [];
    lines.push(en ? "SASYRA — PHYSICAL THERAPY EVALUATION REPORT (ORTHOPEDICS)" : "SASYRA — RELATÓRIO DE AVALIAÇÃO FISIOTERAPÊUTICA (ORTOPEDIA)");
    lines.push(`${en ? "Patient" : "Paciente"}: ${safeText(pt?.nome)}`);
    lines.push(`${en ? "Physical Therapist" : "Fisioterapeuta"}: ${safeText(user?.nome)}${sanitizeCrefitoDisplay(user?.crefito) ? ` (${sanitizeCrefitoDisplay(user?.crefito)})` : ""}`);
    lines.push(`${en ? "Date" : "Data"}: ${new Date().toLocaleDateString(locale)}`);
    lines.push("=".repeat(60));
    const { orderedLogs, summaryItems, nextStepsItems } = buildExecutiveSummaryAndNextSteps({
      queixa,
      objTrat,
      logs: currentLogs,
      evaMov,
      language: lang,
    });
    if (summaryItems.length) {
      lines.push(en ? "EXECUTIVE SUMMARY" : "RESUMO EXECUTIVO");
      summaryItems.forEach(([k, v]) => lines.push(`  ${k}: ${v}`));
      lines.push("");
    }
    if (queixa) lines.push(`${en ? "Chief Complaint" : "Queixa principal"}: ${queixa}`);
    if (hda) lines.push(`${en ? "HPI" : "HDA"}: ${hda}`);
    if (diagnosticoCinesio) lines.push(`${en ? "Physical Therapy Diagnosis" : "Diagnóstico cinesioterapêutico"}: ${diagnosticoCinesio}`);
    if (evaMov != null || evaRep != null) {
      const movTxt = evaMov != null ? `${en ? "Movement" : "Movimento"} ${formatEvaWithLabel(evaMov, lang)}` : null;
      const repTxt = evaRep != null ? `${en ? "Rest" : "Repouso"} ${formatEvaWithLabel(evaRep, lang)}` : null;
      lines.push(`${en ? "Pain (VAS/NPRS)" : "Dor (EVA)"}: ${[movTxt, repTxt].filter(Boolean).join(" · ")}`);
    }
    if ((localDor || []).length) lines.push(`${en ? "Location" : "Localização"}: ${safeList((localDor || []).map(l => translateClinicalTerm(l, lang)))}`);
    if ((caraterDor || []).length) lines.push(`${en ? "Pain Quality" : "Caráter"}: ${safeList(caraterDor)}`);
    if (tempoDor) lines.push(`${en ? "Pain Duration" : "Tempo de dor"}: ${tempoDor}`);
    if ((postura || []).length) lines.push(`${en ? "Posture" : "Postura"}: ${safeList(postura)}`);
    if (marcha) lines.push(`${en ? "Gait" : "Marcha"}: ${marcha}`);
    if (edema) lines.push(`${en ? "Edema" : "Edema"}: ${edema}`);
    if (palpacao) lines.push(`${en ? "Palpation" : "Palpação"}: ${palpacao}`);
    if (sensib) lines.push(`${en ? "Sensibility" : "Sensibilidade"}: ${sensib}`);
    if (reflexos) lines.push(`${en ? "Reflexes" : "Reflexos"}: ${reflexos}`);
    if (obs) lines.push(`${en ? "Notes" : "Observações"}: ${obs}`);
    const validForca = Array.isArray(forca) ? forca.filter(f => f?.muscle && f?.value !== "" && f?.value != null) : [];
    if (validForca.length) lines.push(`${en ? "Strength (MRC)" : "Força (MRC)"}: ${validForca.map(f => `${f.muscle}: ${f.value}/5`).join(" · ")}`);
    const validGonio = Array.isArray(gonio) ? gonio.filter(g => g?.joint && g?.movement && g?.value !== "" && g?.value != null) : [];
    if (validGonio.length) lines.push(`${en ? "Goniometry" : "Goniometria"}: ${validGonio.map(g => `${g.joint} ${g.movement}: ${g.value}°`).join(" · ")}`);
    const testRows = extractSpecialTestsRows(tests || {}, lang);
    if (testRows.length) lines.push(`${en ? "Special Tests" : "Testes especiais"}: ${testRows.map(t => `${t.name}: ${t.result}`).join("; ")}`);
    if (Array.isArray(assessmentScales) && assessmentScales.length) {
      lines.push(`${en ? "Applied Scales" : "Escalas aplicadas"}:`);
      assessmentScales.forEach(s => {
        const name = safeText(s.scaleName || s.shortName || s.scale);
        const score = formatScaleScore(s);
        const cls = resolveScaleInterpretation(s, lang);
        lines.push(`  - ${name}: ${score}${cls ? ` (${cls})` : ""}`);
      });
    }
    if (orderedLogs.length) {
      lines.push(`${en ? "Progress" : "Evoluções"} (${sessaoLabel(orderedLogs.length, lang)}):`);
      orderedLogs.forEach((l, i) => {
        const num = i + 1;
        const prevLog = i > 0 ? orderedLogs[i - 1] : null;
        lines.push(`  ${en ? "Session" : "Sessão"} ${num} — ${formatDateBR(l.data || l.date, lang)} — ${en ? "VAS/NPRS" : "EVA"} ${formatEva(l.eva)}`);
        buildSessionFieldRows(l, lang, null, "ortopedica", { evaMov, scales: assessmentScales }, prevLog).forEach(([k, v]) => {
          lines.push(`    ${k}: ${v}`);
        });
      });
    }
    if (nextStepsItems.length) {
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
    a.download = `SASYRA_Relatorio_${safeText(pt?.nome, "paciente")}_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const isMobile = useMediaQuery("(max-width:767px)");
  const isCompactNav = useMediaQuery("(max-width:960px)");
  const [now] = useState(() => Date.now());
  const calcIdade = useMemo(() => pt?.dataNasc ? `${Math.floor((now - new Date(pt.dataNasc).getTime()) / 31557600000)} anos` : "—", [pt?.dataNasc, now]);
  const rfEval = evaluateRedFlags(selectedRedFlags, "ortopedica");

  const navItems = [
    { k: "patients", IconComp: Users, lb: t("nav.patients"), onClick: () => guardNavigation(() => onBackToPatients?.()), active: false },
    { k: "agenda", IconComp: Calendar, lb: t("nav.agenda"), onClick: () => guardNavigation(() => onOpenAgenda?.()), active: false },
    { k: "financeiro", IconComp: Wallet, lb: t("nav.financial"), onClick: () => guardNavigation(() => onOpenFinanceiro?.()), active: false },
    { k: "avaliacao", IconComp: ClipboardList, lb: t("nav.assessment"), onClick: () => guardNavigation(() => setTab("avaliacao")), active: tab === "avaliacao" },
    { k: "diario", IconComp: TrendingUp, lb: t("nav.evolution"), onClick: () => guardNavigation(() => setTab("diario")), active: tab === "diario" },
    { k: "relatorio", IconComp: BarChart3, lb: t("nav.report"), onClick: () => guardNavigation(() => setTab("relatorio")), active: tab === "relatorio" },
    { k: "evidencias", IconComp: FlaskConical, lb: t("nav.evidence"), onClick: () => guardNavigation(() => setTab("evidencias")), active: tab === "evidencias" },
  ];
  const currentSectionLabel = (navItems.find((n) => n.active) || {}).lb || t("nav.assessment");

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text }}>
      {/* Wrapper sticky unificado para os 2 níveis de navegação */}
      <div className="no-print" style={{ position: "sticky", top: 0, zIndex: 50 }}>
        {/* Nível 1: Barra Global Limpa (sem quebrar linha no desktop) */}
        <header style={{
          background: C.surface,
          borderBottom: `1px solid ${C.border}`,
          padding: isMobile ? "8px 12px" : "0 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: isMobile ? 56 : (isCompactNav ? "auto" : 56),
          gap: 8,
          maxWidth: "100%",
          boxSizing: "border-box",
          overflowX: "clip",
        }}>
          <div style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
            <SasyraLogo size="sm" showSubtitle={false} />
          </div>

          {isMobile ? (
            <>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  borderRadius: 999,
                  padding: "7px 14px",
                  fontSize: 13,
                  fontWeight: 600,
                  color: C.text,
                  cursor: "pointer",
                  fontFamily: F,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  maxWidth: "calc(100vw - 190px)",
                  overflow: "hidden",
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentSectionLabel}</span>
                <span style={{ color: C.textMuted, fontSize: 12 }}>▾</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menu"
                style={{
                  width: 40, height: 40, borderRadius: 9,
                  background: C.surface, border: `1px solid ${C.border}`,
                  color: C.text, cursor: "pointer",
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Menu size={18} strokeWidth={1.75} />
              </button>
            </>
          ) : (
            <>
              <nav
                aria-label="Clinical navigation"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  flexWrap: isCompactNav ? "wrap" : "nowrap",
                  maxWidth: "100%",
                }}
              >
                {navItems.map(({ k, IconComp, lb, onClick, active }) => (
                  <button
                    key={k}
                    type="button"
                    onClick={onClick}
                    style={{
                      background: active ? C.greenBg : "transparent",
                      border: `1px solid ${active ? "var(--primary)" : "transparent"}`,
                      borderRadius: 7,
                      padding: "5px 7px",
                      fontSize: 11.5,
                      fontWeight: active ? 600 : 500,
                      color: active ? C.green : C.textSub,
                      cursor: "pointer",
                      fontFamily: F,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                    }}
                  >
                    <IconComp size={13} strokeWidth={1.75} /> {lb}
                  </button>
                ))}
              </nav>

              <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  style={{
                    background: plan === "trial" ? C.amberBg : C.greenBg,
                    border: `1px solid ${plan === "trial" ? C.amber : C.border}`,
                    borderRadius: 7,
                    padding: "4px 8px",
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: plan === "trial" ? C.amber : C.green,
                    cursor: "pointer",
                    fontFamily: F,
                    whiteSpace: "nowrap",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Star size={11} strokeWidth={1.75} /> {planLabel}
                </button>
                <LanguageSwitcher compact />
                <HelpTips moduleId="ortopedica" colors={C} />
                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    style={{
                      width: 28, height: 28, borderRadius: 7,
                      background: C.surface, border: `1px solid ${C.border}`,
                      color: C.textSub, cursor: "pointer",
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      flexShrink: 0,
                    }}
                    title={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
                    aria-label={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
                  >
                    {theme === "dark" ? <Sun size={13} strokeWidth={1.75} /> : <Moon size={13} strokeWidth={1.75} />}
                  </button>
                )}
                {onBackToModules && (
                  <button
                    type="button"
                    onClick={() => guardNavigation(() => onBackToModules())}
                    style={ghostBtn({ padding: "5px 8px", fontSize: 11, whiteSpace: "nowrap", gap: 4 })}
                    title={t("nav.modulesTooltip")}
                  >
                    <LayoutGrid size={12} strokeWidth={1.75} /> {t("nav.backToModules")}
                  </button>
                )}
              </div>
            </>
          )}
        </header>

        {/* Nível 2: Contexto do Paciente Ativo & Progresso Clicável */}
        <div style={{ background: C.cardAlt, borderBottom: `1px solid ${C.border}`, padding: isMobile ? "7px 12px" : "7px 16px" }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: isMobile ? 8 : 16,
            maxWidth: 1180,
            margin: "0 auto",
            flexWrap: isMobile ? "wrap" : "nowrap",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: isMobile ? "wrap" : "nowrap", maxWidth: "100%" }}>
              {pt?.nome && (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 999, padding: "3px 10px 3px 4px" }}>
                  <div style={{ width: 22, height: 22, background: C.greenBg, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: C.green, flexShrink: 0 }}>
                    {pt.nome[0]?.toUpperCase()}
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: C.text, whiteSpace: "normal", wordBreak: "break-word" }}>
                    {formatDisplayName({ nome: pt.nome })}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setTab("avaliacao");
                  if (isExpress) {
                    restoreExpressSnapshot();
                  } else {
                    captureExpressSnapshot();
                    setIsExpress(true);
                  }
                }}
                style={{
                  background: isExpress ? C.amberBg : C.surface,
                  border: `1px solid ${isExpress ? C.amber : C.border}`,
                  borderRadius: 999,
                  padding: "4px 10px",
                  fontSize: 11,
                  fontWeight: isExpress ? 700 : 500,
                  color: isExpress ? C.amber : C.textSub,
                  cursor: "pointer",
                  fontFamily: F,
                  whiteSpace: "nowrap",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Zap size={12} strokeWidth={1.75} />
                {isExpress ? t("moduleData.ortopedica.expressOnLabel") : t("moduleData.ortopedica.expressLabel")}
              </button>
              <button
                type="button"
                onClick={() => setVideoLibraryOpen(true)}
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  borderRadius: 999,
                  padding: "4px 10px",
                  fontSize: 11,
                  fontWeight: 600,
                  color: C.green,
                  cursor: "pointer",
                  fontFamily: F,
                  whiteSpace: "nowrap",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Video size={12} strokeWidth={1.75} />
                Biblioteca de Manobras
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: isMobile ? "100%" : 280 }}>
              <div style={{ display: "flex", gap: 4, flex: 1 }}>
                {progSteps.map(s => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => {
                      if (isExpress) restoreExpressSnapshot();
                      setTab("avaliacao");
                      setFocusedSection({ key: s.key, ts: Date.now() });
                    }}
                    style={{
                      flex: 1,
                      background: "transparent",
                      border: "none",
                      padding: "2px 0",
                      cursor: "pointer",
                      fontFamily: F,
                      textAlign: "center",
                    }}
                  >
                    <div style={{ height: 3, background: s.done ? C.green : C.borderLight, borderRadius: 99, transition: "background 0.2s" }} />
                    <div style={{ fontSize: 10, fontWeight: s.done ? 600 : 500, color: s.done ? C.green : C.textMuted, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {s.label}
                    </div>
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: progPct === 100 ? C.emerald : C.textSub, minWidth: 34, textAlign: "right" }}>
                {progPct}%
              </div>
            </div>
          </div>
        </div>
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
              {navItems.map(({ k, IconComp, lb, onClick, active }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onClick(); }}
                  style={{
                    width: "100%", minHeight: 46,
                    background: active ? C.greenBg : "transparent",
                    border: `1px solid ${active ? "var(--primary)" : "transparent"}`,
                    borderRadius: 10, padding: "12px 14px",
                    cursor: "pointer", fontFamily: F,
                    display: "flex", alignItems: "center", gap: 12,
                    fontSize: 14, fontWeight: active ? 700 : 500,
                    color: active ? C.green : C.text,
                    marginBottom: 4, textAlign: "left",
                  }}
                >
                  <IconComp size={17} strokeWidth={1.75} style={{ color: active ? C.green : C.textSub, flexShrink: 0 }} />
                  {lb}
                </button>
              ))}

              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, margin: "18px 4px 8px", display: "flex", alignItems: "center", gap: 6 }}>
                <Settings size={13} strokeWidth={1.75} /> Configurações / Preferências
              </div>

              {onBackToModules && (
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); if (pid) saveAssessment({ silent: true }); onBackToModules(); }}
                  style={{ width: "100%", minHeight: 44, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "11px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6, textAlign: "left" }}
                >
                  <LayoutGrid size={16} strokeWidth={1.75} style={{ color: C.textSub }} /> Especialidade / Módulos
                </button>
              )}
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onOpenSubscription?.(); }}
                style={{ width: "100%", minHeight: 44, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "11px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6, textAlign: "left" }}
              >
                <Star size={16} strokeWidth={1.75} style={{ color: C.textSub }} /> Plano: {planLabel}
              </button>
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
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onLogout(); }}
                    style={{ width: "100%", minHeight: 46, background: C.redBg, border: `1px solid ${C.red}50`, borderRadius: 10, padding: "12px 14px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: 700, color: C.red, marginTop: 12, textAlign: "left" }}
                  >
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

      <div style={{ maxWidth: 900, margin: "0 auto", padding: isMobile ? "12px 8px" : "20px 16px" }}> {rfEval.urgentReferral && (
          <div style={{ background: C.redBg, border: `1.5px solid ${C.red}`, borderRadius: 10, padding: "12px 16px", marginBottom: 14, color: C.red, fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={16} strokeWidth={2} style={{ flexShrink: 0 }} />
            <span>{rfEval.bannerMessage}</span>
          </div>
        )}

        {isExpress ? (
          <ExpressAssessment
            pt={pt} up={up}
            queixa={queixa} setQueixa={setQueixa} setQueixaKey={setQueixaKey}
            localDor={localDor} setLocalDor={setLocalDor}
            setRegiao={setRegiao}
            impressaoClinica={impressaoClinica} setImpressaoClinica={setImpressaoClinica}
            evaMov={evaMov} setEvaMov={setEvaMov} evaRep={evaRep} setEvaRep={setEvaRep}
            onSave={(data) => {
              expressSnapshotRef.current = null;
              saveExpressAssessment(data);
            }}
            onCancel={restoreExpressSnapshot}
          />
        ) : (tab === "avaliacao" && (
          <Suspense fallback={<LazyFallback />}>
            <Assessment
              pt={pt} up={up} regiao={regiao} setRegiao={setRegiao}
              queixa={queixa} setQueixa={setQueixa} setQueixaKey={setQueixaKey}
              localDor={localDor} setLocalDor={setLocalDor}
              caraterDor={caraterDor} setCaraterDor={setCaraterDor}
              tempoDor={tempoDor} setTempoDor={setTempoDor}
              melhora={melhora} setMelhora={setMelhora}
              piora={piora} setPiora={setPiora}
              hda={hda} setHda={setHda}
              comorbid={comorbid} setComorbid={setComorbid}
              antec={antec} setAntec={setAntec}
              meds={meds} setMeds={setMeds}
              yellowFlagsState={yellowFlagsState} setYellowFlagsState={setYellowFlagsState}
              selectedRedFlags={selectedRedFlags} setSelectedRedFlags={setSelectedRedFlags}
              evaMov={evaMov} setEvaMov={setEvaMov}
              evaRep={evaRep} setEvaRep={setEvaRep}
              avds={avds} setAvds={setAvds}
              objTrat={objTrat} setObjTrat={setObjTrat}
              nivelAti={nivelAti} setNivelAti={setNivelAti}
              postura={postura} setPostura={setPostura}
              marcha={marcha} setMarcha={setMarcha}
              edema={edema} setEdema={setEdema}
              palpacao={palpacao} setPalpacao={setPalpacao}
              sensib={sensib} setSensib={setSensib}
              reflexos={reflexos} setReflexos={setReflexos}
              forca={forca} addF={addF} updF={updF} remF={remF}
              gonio={gonio} addG={addG} updG={updG} remG={remG}
              tests={tests} setTests={setTests}
              obs={obs} setObs={setObs}
              aiLoad={aiLoad} aiRecovering={aiRecovering} aiProgress={aiProgress} runAI={runAI} aiRes={aiRes} aiError={aiError} aiFallback={aiFallback}
              kb={kb} kbList={kbList} queixaKeys={queixaKeys}
              evidence={evidence} cifSuggestions={cifSuggestions} autoCIF={autoCIF} imc={imc}
              selectedCif={selectedCif} toggleCif={toggleCif}
              mergedRedFlags={mergedRedFlags} mergedEscalas={mergedEscalas}
              appliedScales={assessmentScales}
              onRecommendScale={(name) => scalesSectionRef.current?.openScale(name)}
              progSteps={progSteps} detectKB={detectKB}
              diagnosticoCinesio={diagnosticoCinesio} setDiagnosticoCinesio={setDiagnosticoCinesio}
              assessmentHistory={assessmentHistory} saveAssessment={saveAssessment}
              loadAssessment={loadAssessment} resetAssessment={confirmResetAssessment}
              patientId={pid}
              focusedSection={focusedSection}
              tryFeature={tryFeature} plan={plan} canUseFeature={canUseFeature}
              onUpgrade={onUpgrade}
              aiRemaining={aiRemaining} aiLimit={aiLimit}
              hasExpansion={hasExpansion} purchaseAIExpansion={purchaseAIExpansion}
              onOpenVideoLibrary={() => setVideoLibraryOpen(true)}
              hasUnsavedChanges={isAssessmentDirty}
            />
          </Suspense>
        ))}

        {tab === "avaliacao" && (
          <ClinicalScalesSection
            ref={scalesSectionRef}
            value={assessmentScales}
            onChange={setAssessmentScales}
            recommended={mergedEscalas}
            accent={C.green}
            mode="avaliacao"
            moduleId="ortopedica"
            clinicalContext={`${queixa} ${diagnosticoCinesio}`}
          />
        )}

        {tab === "evidencias" && (
          <Suspense fallback={<LazyFallback />}>
            <EvidencePanel evidence={EVIDENCE} kb={KB} />
          </Suspense>
        )}

        {tab === "diario" && <> <ClinicalScalesSection
            ref={evolScalesSectionRef}
            value={df.sessionScales || []}
            onChange={setSessionScales}
            recommended={mergedEscalas}
            compareTo={assessmentScales}
            accent={C.green}
            mode="evolucao"
            moduleId="ortopedica"
            clinicalContext={`${queixa} ${diagnosticoCinesio}`}
          />
          {pt.sessoesAuth && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}> {[
                ["Realizadas", currentLogs.length, C.green],
                ["Autorizadas", pt.sessoesAuth, C.amber],
                ["Restantes", Math.max(0, Number(pt.sessoesAuth) - currentLogs.length), currentLogs.length >= Number(pt.sessoesAuth) ? C.red : C.blue],
              ].map(([l2, v, c]) => (
                <div key={l2} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 8px", textAlign: "center" }}>
                  <div style={{ fontSize: 9, color: C.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>{l2}</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: c, lineHeight: 1 }}>{v}</div>
                </div>
              ))}
            </div>
          )}

          <Section title="Registrar Nova Sessão" icon={<Calendar size={15} strokeWidth={1.75} />}>
            <GuidedEvolutionPanel
              plan={guidedEnabled ? readOrExtractStructuredPlan("ortopedica", pid, editingAssessmentIdRef.current, aiRes) : null}
              enabled={guidedEnabled}
              onToggle={handleToggleGuided}
              items={guidedItems}
              onChangeItems={handleGuidedItemsChange}
              accent={C.green}
            />
            <Row cols="1fr 120px 1fr" mobileCols="1fr">
              <Field l="Data"><input type="date" value={df.data} onChange={e => setDf(f => ({ ...f, data: e.target.value }))} style={inp()} /></Field>
              <Field l="P.A. (mmHg)">
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <input type="number" min="0" max="300" placeholder="120" value={df.pa?.split("/")[0] || ""} onChange={e => setDf(f => ({ ...f, pa: (e.target.value || "") + (df.pa?.includes("/") ? "/" + df.pa.split("/")[1] : "/") }))} style={{ ...inp({ textAlign: "center", padding: "9px 4px" }), flex: 1 }} />
                  <span style={{ color: C.textMuted, fontWeight: 700, fontSize: 13 }}>/</span>
                  <input type="number" min="0" max="200" placeholder="80" value={df.pa?.split("/")[1] || ""} onChange={e => setDf(f => ({ ...f, pa: (df.pa?.split("/")[0] || "") + "/" + (e.target.value || "") }))} style={{ ...inp({ textAlign: "center", padding: "9px 4px" }), flex: 1 }} />
                </div>
              </Field>
              <EvaSlider label="EVA da sessão" value={df.eva} onChange={v => setDf(f => ({ ...f, eva: v }))} />
            </Row>
            <Field l="Procedimentos realizados"> {PROCEDIMENTOS_CATEGORIES.map(cat => {
                const open = expandedCats.includes(cat.category);
                const isSuggestedCat = guidedEnabled && guidedCategories.includes(cat.category);
                const sd = df.structuredDetails || {};
                const catSd = (sd.byCategory && sd.byCategory[cat.category]) || {};
                const updateCatSd = (k, val) => {
                  setDf(f => {
                  const prevSd = f.structuredDetails || {};
                  const prevByCat = prevSd.byCategory || {};
                  const nextCat = { ...(prevByCat[cat.category] || {}), [k]: val };
                  const topSync = {};
                  if (k === "manualTecnicaGrauDose") topSync.manualTecnicaGrauDose = val;
                  if (k === "eletroTermoParametros") topSync.eletroTermoParametros = val;
                  if (cat.category === "Cinesioterapia e Exercícios" && ["exercicio", "series", "repeticoes", "carga", "dorDurante"].includes(k)) {
                    topSync[k] = val;
                  }
                  return { ...f, structuredDetails: { ...prevSd, ...topSync, byCategory: { ...prevByCat, [cat.category]: nextCat } } };
                });
                if (cat.category === "Cinesioterapia e Exercícios" && k === "carga") {
                  setGuidedItems((prev) => {
                    const idx = prev.findIndex((it) => it.status === "feito" || it.status === "adaptado");
                    if (idx < 0) return prev;
                    return prev.map((it, i) => (i === idx ? { ...it, load: val } : it));
                  });
                }
              };
                return (
                  <div key={cat.category} style={{ marginBottom: 6 }}>
                    <div onClick={() => setExpandedCats(p => open ? p.filter(x => x !== cat.category) : [...p, cat.category])}
                      style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", padding: "8px 10px", background: C.surface, border: isSuggestedCat ? "1.5px solid rgba(34, 197, 94, 0.55)" : `1px solid ${C.border}`, borderRadius: 8, userSelect: "none" }}>
                      <span style={{ fontSize: 10, color: C.textMuted, transition: "transform 0.15s", transform: open ? "rotate(90deg)" : "rotate(0deg)" }}>▶</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: C.green, flex: 1 }}>{cat.category}</span>
                      {isSuggestedCat && (
                        <span style={{ fontSize: 9, fontWeight: 800, padding: "2px 6px", borderRadius: 999, background: "rgba(34, 197, 94, 0.14)", color: "#15803d" }}>Roteiro</span>
                      )}
                      <span style={{ fontSize: 10, color: C.textDim }}>{cat.items.length} procedimento{cat.items.length > 1 ? "s" : ""}</span>
                    </div> {open && (
                      <div style={{ padding: "8px 4px 4px 10px" }}>
                        <TagSelect options={cat.items} value={df.procedimentos} onChange={handleProcedimentosChange} />
                        {isSuggestedCat && (
                          <div style={{ marginTop: 8, padding: "8px 10px", background: "var(--cardAlt)", border: "1px solid var(--border)", borderRadius: 8, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 6 }}>
                            <input type="text" placeholder="Exercício / intervenção" value={catSd.exercicio || ""} onChange={e => updateCatSd("exercicio", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px" })} />
                            <input type="text" placeholder="Séries" value={catSd.series || ""} onChange={e => updateCatSd("series", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px" })} />
                            <input type="text" placeholder="Reps" value={catSd.repeticoes || ""} onChange={e => updateCatSd("repeticoes", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px" })} />
                            <input type="text" placeholder="Carga" value={catSd.carga || ""} onChange={e => updateCatSd("carga", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px" })} />
                            <input type="text" placeholder="Dor (0-10)" value={catSd.dorDurante ?? ""} onChange={e => updateCatSd("dorDurante", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px" })} />
                            {cat.category === "Terapia Manual" && (
                              <input type="text" placeholder="Grau / técnica / dose manual" value={catSd.manualTecnicaGrauDose || ""} onChange={e => updateCatSd("manualTecnicaGrauDose", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px", gridColumn: "1 / -1" })} />
                            )}
                            {(cat.category === "Eletroterapia" || cat.category === "Termoterapia") && (
                              <input type="text" placeholder="Parâmetros (Hz / µs / min / temp.)" value={catSd.eletroTermoParametros || ""} onChange={e => updateCatSd("eletroTermoParametros", e.target.value)} style={inp({ fontSize: 11, padding: "6px 8px", gridColumn: "1 / -1" })} />
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </Field>
            <Row cols="1fr 1fr" mobileCols="1fr">
              <Field l="Resposta ao tratamento">
                <SingleSelect options={["Excelente melhora", "Boa melhora", "Melhora parcial", "Sem melhora", "Piora", "Intercorrência"]}
                  value={df.resposta} onChange={v => setDf(f => ({ ...f, resposta: v }))} activeColor={C.green} />
              </Field>
              <Field l="Escala aplicada nesta sessão">
                <ScalePickerDropdown
                  value=""
                  accent={C.green}
                  placeholder="Selecionar escala…"
                  onSelect={(key) => {
                    if (!key) return;
                    let s = SCALES[key];
                    if (!s) s = Object.values(SCALES).find(sc => sc.aliases?.includes(key));
                    if (s) setScaleModal({ open: true, scale: s, key });
                  }}
                />
                {df.sessionScales?.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {df.sessionScales.map((s, i) => (
                      <span key={`${s.shortName}-${i}`} style={{ fontSize: 11, color: "var(--green)", fontWeight: 700, background: "var(--card)", borderRadius: 6, padding: "4px 10px", border: "1px solid var(--border)" }}>
                        {s.shortName || s.scaleName}: {formatScaleScore(s)} — {s.interpretation}
                      </span>
                    ))}
                  </div>
                )}
                {df.sessionScales?.length === 0 && df.escalaData && (
                  <div style={{ fontSize: 11, color: "var(--green)", marginTop: 6, fontWeight: 700, background: "var(--card)", borderRadius: 6, padding: "6px 10px", border: "1px solid var(--border)" }}> {df.escalaData.shortName || df.escalaData.scaleName}: {formatScaleScore(df.escalaData)} — {df.escalaData.interpretation}
                  </div>
                )}
              </Field>
            </Row>
            <Field l="Meta para próxima sessão">
              <AudioField value={df.metas} onChange={v => setDf(f => ({ ...f, metas: typeof v === "function" ? v(f.metas) : v }))} rows={2} placeholder="Progressão de carga, novo exercício…" />
            </Field>
            <Field l="Evolução clínica / prontuário">
              <AudioField value={df.evolucao} onChange={v => setDf(f => ({ ...f, evolucao: typeof v === "function" ? v(f.evolucao) : v }))} rows={3}
                placeholder="Paciente refere melhora de… Apresenta… Realizado… Tolerou bem…" />
            </Field>
            <EvolutionStructuredFields
              moduleId="ortopedica"
              value={df.structuredDetails}
              onChange={(sd) => {
                setDf((f) => {
                  const prevCarga = f.structuredDetails?.carga;
                  const nextCarga = sd?.carga;
                  if (nextCarga !== prevCarga && sd?.byCategory?.["Cinesioterapia e Exercícios"]) {
                    return {
                      ...f,
                      structuredDetails: {
                        ...sd,
                        byCategory: {
                          ...sd.byCategory,
                          "Cinesioterapia e Exercícios": { ...sd.byCategory["Cinesioterapia e Exercícios"], carga: nextCarga || "" },
                        },
                      },
                    };
                  }
                  return { ...f, structuredDetails: sd };
                });
                if (sd?.carga !== df.structuredDetails?.carga) {
                  setGuidedItems((prev) => {
                    const idx = prev.findIndex((it) => it.status === "feito" || it.status === "adaptado");
                    if (idx < 0) return prev;
                    return prev.map((it, i) => (i === idx ? { ...it, load: sd?.carga || "" } : it));
                  });
                }
              }}
              baselineAssessment={{ evaMov, scales: assessmentScales }}
              previousLog={currentLogs?.[currentLogs.length - 1] || null}
              currentLogSnapshot={df}
            />
            <BeforeAfterPhotosSection
              value={df.photos?.consentSigned ? df.photos : orthoPhotos}
              onChange={(ph) => { setOrthoPhotos(ph); setDf(f => ({ ...f, photos: ph })); }}
              patientName={pt.nome}
              title="Fotos Clínicas (Antes / Depois) — Opcional"
            />

            <div style={{ display: "flex", gap: 14, marginTop: 4, marginBottom: 6 }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", userSelect: "none" }}
                onClick={() => setDf(f => ({ ...f, _showAdm: !f._showAdm }))}> ADM {df._showAdm ? "▲" : "▼"}
              </span>
              <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", userSelect: "none" }}
                onClick={() => setDf(f => ({ ...f, _showMrc: !f._showMrc }))}> MRC {df._showMrc ? "▲" : "▼"}
              </span>
            </div> {df._showAdm && (
              <div style={{ background: C.cardAlt, borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}> {df.adms.map((row, i) => (
                  <GonioRow key={row._id || i} row={row} onUpdate={u => setDf(f => { const next = [...f.adms]; next[i] = u; return { ...f, adms: next }; })} onRemove={() => setDf(f => ({ ...f, adms: f.adms.filter((_, j) => j !== i) }))} />
                ))}
                <button onClick={() => setDf(f => ({ ...f, adms: [...f.adms, { _id: Date.now() + Math.random(), joint: JOINTS[0], movement: Object.keys(MVMT)[0], value: "" }] }))}
                  style={{ background: "transparent", border: `1px dashed ${C.border}`, borderRadius: 8, padding: "6px 12px", fontSize: 11, color: C.textMuted, cursor: "pointer", width: "100%", fontFamily: F, marginTop: 4 }}> + ADM
                </button>
              </div>
            )}

            {df._showMrc && (
              <div style={{ background: C.cardAlt, borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}> {df.mrcs.map((row, i) => (
                  <MRCRow key={row._id || i} row={row} onUpdate={u => setDf(f => { const next = [...f.mrcs]; next[i] = u; return { ...f, mrcs: next }; })} onRemove={() => setDf(f => ({ ...f, mrcs: f.mrcs.filter((_, j) => j !== i) }))} />
                ))}
                <button onClick={() => { const first = MUSCLES[0]; setDf(f => ({ ...f, mrcs: [...f.mrcs, { _id: Date.now() + Math.random(), muscle: first.id || first, value: "" }] })); }}
                  style={{ background: "transparent", border: `1px dashed ${C.border}`, borderRadius: 8, padding: "6px 12px", fontSize: 11, color: C.textMuted, cursor: "pointer", width: "100%", fontFamily: F, marginTop: 4 }}> + MRC
                </button>
              </div>
            )}

            <StickySaveBar
              onSave={addLog}
              onCancel={editLogId ? cancelEditLog : null}
              readOnly={isTrialReadOnly()}
              hasUnsavedChanges={isLogDirty}
              saveLabel={editLogId ? "Salvar edição" : "Salvar sessão"}
            />
          </Section> {currentLogs.length > 0 && (
            <Section title={`Histórico — ${sessaoLabel(currentLogs.length)}`} icon={<ClipboardList size={15} strokeWidth={1.75} />}>
              <EvolutionCharts
                logs={currentLogs}
                assessments={currentPatientAssessments}
                language={i18n.language || "pt-BR"}
              />
              {currentLogs.map((log, idx) => {
                const sessaoNum = idx + 1;
                const ec = (log.eva ?? 0) <= 3 ? C.green : (log.eva ?? 0) <= 6 ? C.amber : C.red;
                const ageMin = logAgeMinutes(log);
                const isEditable = ageMin <= 60;
                const remainingMin = Math.max(0, 60 - ageMin);
                const recordedLabel = log.recordedAt && !Number.isNaN(new Date(log.recordedAt).getTime())
                  ? new Date(log.recordedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
                  : null;
                const retifs = Array.isArray(log.retificacoes) ? log.retificacoes : [];
                return (
                  <div key={log.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "14px 16px", marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: 11, background: C.greenBg, color: C.green, border: `1px solid ${C.green}30`, borderRadius: 6, padding: "2px 8px", fontWeight: 700, whiteSpace: "nowrap" }}>Sessão {sessaoNum}</span>
                        <span style={{ fontSize: 12, color: C.textMuted, whiteSpace: "nowrap" }}>{formatDateBR(log.data || log.date)}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <span style={{ fontSize: 20, fontWeight: 900, color: ec, lineHeight: 1 }}>{formatEva(log.eva)}</span>
                        <button
                          type="button"
                          onClick={() => setWaShare({
                            open: true,
                            title: `Enviar Evolução (Sessão ${sessaoNum}) via WhatsApp`,
                            defaultRecipient: "patient",
                            text: buildEvolutionWhatsAppText({
                              patientName: pt.nome,
                              moduleLabel: "Fisioterapia Ortopédica",
                              log,
                              professional: user,
                            }),
                            pdfHtml: canExportFullReport ? buildEvolutionReportHtml({
                              patientName: pt.nome,
                              patient: pt,
                              moduleLabel: "Fisioterapia Ortopédica",
                              log,
                              professional: user,
                            }) : undefined,
                            pdfFileName: `SASYRA_Evolucao_Sessao${sessaoNum}.pdf`,
                          })}
                          title="Enviar evolução para paciente ou médico via WhatsApp"
                          style={{
                            background: "#DCFCE7",
                            color: "#15803D",
                            border: "1px solid #16A34A40",
                            borderRadius: 7,
                            padding: "4px 9px",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontFamily: F,
                          }}
                        >
                          {canExportFullReport ? <><MessageCircle size={12} strokeWidth={2} /> WhatsApp</> : <><Lock size={12} strokeWidth={2} /> WhatsApp (Planos)</>}
                        </button>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                      {recordedLabel && <span style={{ fontSize: 10, color: C.textDim }}>Registrado em {recordedLabel}{sanitizeCrefitoDisplay(log.recordedBy?.crefito) ? ` · ${sanitizeCrefitoDisplay(log.recordedBy.crefito)}` : ""}</span>}
                      {log.contentHash && (
                        <span title={`SHA-256: ${log.contentHash}`} style={{ fontSize: 9.5, fontWeight: 700, color: "#0F766E", background: "#CCFBF1", borderRadius: 5, padding: "1px 6px" }}>
                          Imutável · {formatShortHash(log.contentHash, 8)}
                        </span>
                      )}
                      {log.resposta && <span style={{ fontSize: 11, color: C.textSub, background: C.cardAlt, borderRadius: 6, padding: "2px 8px" }}>{log.resposta}</span>}
                      {log.pa && <span style={{ fontSize: 11, color: C.red, fontWeight: 700 }}>PA: {log.pa}</span>}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      {isEditable ? (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditLog(log)}
                            style={{ fontSize: 11, fontWeight: 700, color: C.blue, background: C.blueBg, border: `1px solid ${C.blue}40`, borderRadius: 6, padding: "3px 10px", cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 4 }}
                          >
                            Editar
                          </button>
                          <span style={{ fontSize: 10, color: C.textDim }}>Editável por {remainingMin} min</span>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openRetificar(log)}
                          style={{ fontSize: 11, fontWeight: 700, color: C.amber, background: C.amberBg, border: `1px solid ${C.amber}40`, borderRadius: 6, padding: "3px 10px", cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 4 }}
                        >
                          + Retificar
                        </button>
                      )}
                    </div> {(log.procedimentos || []).length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}> {log.procedimentos.map(p =><span key={p} style={{ fontSize: 10, color: C.textMuted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, padding: "2px 7px" }}>{p}</span>)}
                      </div>
                    )}
                    {log.evolucao && <p style={{ margin: "4px 0", fontSize: 13, color: C.text, lineHeight: 1.6 }}>{log.evolucao}</p>}
                    {log.metas && <p style={{ margin: "6px 0 0", fontSize: 11, color: C.textMuted }}>→ Próxima: {log.metas}</p>}
                    {retifs.map((r, ri) => (
                      <div key={ri} style={{ marginTop: 8, background: C.amberBg, border: `1px solid ${C.amber}40`, borderRadius: 8, padding: "10px 12px" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: C.amber, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Retificado · {formatDateBR(r.at)} {r.at && !Number.isNaN(new Date(r.at).getTime()) ? `às ${new Date(r.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}{r.crefito && sanitizeCrefitoDisplay(r.crefito) ? ` · ${sanitizeCrefitoDisplay(r.crefito)}` : ""}</div>
                        {r.justificativa && <div style={{ fontSize: 11, color: C.textSub, marginBottom: 4 }}><strong>Justificativa:</strong> {r.justificativa}</div>}
                        <div style={{ fontSize: 12, color: C.text, lineHeight: 1.6 }}>{r.texto}</div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </Section>
          )}
        </>}

        {tab === "relatorio" && (() => {
          const lang = i18n.language || "pt-BR";
          const en = isEnglishLang(lang);
          const locale = en ? "en-US" : "pt-BR";
          const cleanOrthoAi = sanitizeAiForReport(aiRes);
          const orthoExamRows = [
            Array.isArray(postura) && postura.length > 0 ? [en ? "Posture" : "Postura", safeList(postura)] : null,
            marcha ? [en ? "Gait Pattern" : "Padrão de Marcha", marcha] : null,
            edema ? ["Edema", edema] : null,
            palpacao ? [en ? "Palpation" : "Palpação", palpacao] : null,
            sensib ? [en ? "Sensibility" : "Sensibilidade", sensib] : null,
            reflexos ? [en ? "Reflexes" : "Reflexos", reflexos] : null,
          ].filter(Boolean);
          const orthoSpecialTests = extractSpecialTestsRows(tests, lang);
          const orthoScalesForReport = [];
          const mapReportScale = (s, source) => ({
            name: s.scaleName || s.shortName || s.scale,
            scaleName: s.scaleName || null,
            shortName: s.shortName || null,
            scale: s.scale || null,
            score: s.raw ?? s.score ?? null,
            max: s.max ?? null,
            pct: s.pct ?? null,
            formulaVersion: s.formulaVersion ?? null,
            classification: resolveScaleInterpretation(s, lang),
            ...(source ? { source } : {}),
          });
          for (const s of assessmentScales || []) {
            orthoScalesForReport.push(mapReportScale(s, en ? "Evaluation" : "Avaliação"));
          }
          for (const s of df?.sessionScales || []) {
            orthoScalesForReport.push(mapReportScale(s, en ? "Progress" : "Evolução"));
          }
          if (!(df?.sessionScales?.length) && df?.escalaData) {
            orthoScalesForReport.push(mapReportScale(df.escalaData));
          }
          (currentLogs || []).forEach((l, idx) => {
            const sessaoNum = idx + 1;
            for (const s of l?.sessionScales || []) {
              orthoScalesForReport.push(mapReportScale(s, `${en ? "Session" : "Sessão"} ${sessaoNum}`));
            }
            if (!(l?.sessionScales?.length) && l?.escalaData) {
              orthoScalesForReport.push(mapReportScale(l.escalaData));
            } else if (!(l?.sessionScales?.length) && l?.escalas) {
              orthoScalesForReport.push({ name: en ? "Session Scale" : "Escala da Sessão", scoreDisplay: l.escalas, classification: l.data || l.date || "" });
            }
          });
          const profRole = en
            ? (user?.prof === "fisio" ? "Physical Therapist" : translateClinicalTerm(user?.prof || "Physical Therapist", lang))
            : (PROF_LABELS[user?.prof] || user?.prof || "Fisioterapeuta");
          const { orderedLogs: chronoLogs, summaryItems, nextStepsItems } = buildExecutiveSummaryAndNextSteps({
            queixa,
            objTrat,
            logs: currentLogs,
            evaMov,
            language: lang,
          });
          return (
          <Section title={en ? "Orthopedic Clinical Report" : "Relatório Clínico Ortopédico"} icon={<BarChart3 size={15} strokeWidth={1.75} />}>
            {!sanitizeCrefitoDisplay(user?.crefito) && (
              <div className="no-print" style={{ background: C.amberBg, border: `1px solid ${C.amber}40`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: C.amber, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                {en ? (
                  <span><strong>Professional License:</strong> Fill in your license/CREFITO number in Signature / Profile so it appears on report headers and footers.</span>
                ) : (
                  <span><strong>Resolução COFFITO nº 414/2012:</strong> Preencha seu número de registro no CREFITO em Assinatura / Perfil para que conste obrigatoriamente no cabeçalho e rodapé dos laudos.</span>
                )}
              </div>
            )}
            <div className="report-sheet" style={{ background: "#fff", borderRadius: 12, padding: 28, color: "#0F172A", fontFamily: F, fontSize: 13, lineHeight: 1.6, border: "1px solid #E2E8F0" }}>
              <div className="report-block" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16, borderBottom: "2px solid #0F766E", paddingBottom: 14, marginBottom: 22 }}>
                <SasyraLogo size="sm" variant="print" />
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#0F766E", letterSpacing: "0.04em", textTransform: "uppercase" }}>{en ? "Physical Therapy Evaluation Report" : "Relatório de Avaliação Fisioterapêutica"}</div>
                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{new Date().toLocaleDateString(locale)} · {en ? "Orthopedic Physical Therapy" : "Fisioterapia Ortopédica"}</div>
                  <div style={{ fontSize: 11, color: "#475569", marginTop: 1 }}>
                    <strong>{safeText(user?.nome)}</strong> — {profRole} · {sanitizeCrefitoDisplay(user?.crefito) || (en ? "License pending (fill in profile)" : "CREFITO pendente (preencher no perfil)")}
                  </div>
                </div>
              </div>
              {summaryItems.length > 0 && (
                <div className="report-block" style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: "12px 16px", marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>{en ? "Executive Summary" : "Resumo Executivo"}</div>
                  <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "6px 16px", fontSize: 12.5 }}>
                    {summaryItems.map(([k, v]) => (
                      <div key={k}><strong style={{ color: "#0F6E56" }}>{k}:</strong> {v}</div>
                    ))}
                  </div>
                </div>
              )}

              <div className="report-block" style={{ marginBottom: 20 }}>
                <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Patient Identification" : "Identificação do Paciente"}</div>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill,minmax(180px,1fr))", gap: 8 }}> {[
                    [en ? "Name" : "Nome", safeText(pt.nome)],
                    [en ? "Date of birth" : "Data de nascimento", formatDateBR(pt.dataNasc, lang)],
                    [en ? "Sex" : "Sexo", safeText(translateClinicalTerm(pt.sexo, lang))],
                    [en ? "Laterality" : "Lateralidade", safeText(translateClinicalTerm(pt.lateralidade, lang))],
                    [en ? "Occupation" : "Profissão", safeText(translateClinicalTerm(pt.profissao, lang))],
                    [en ? "Insurance" : "Convênio", safeText(pt.convenio)],
                    [en ? "Age" : "Idade", translateClinicalTerm(calcIdade, lang)],
                  ].map(([k, v]) => (
                    <div key={k} style={{ display: "flex", gap: 4 }}>
                      <span style={{ fontWeight: 700, color: "#7C8FA6", fontSize: 11 }}>{k}:</span>
                      <span style={{ color: "#1a202c", fontSize: 12 }}>{v}</span>
                    </div>
                  ))}
                </div> {(pt.peso || pt.altura) && (
                  <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 12 }}> {pt.peso && <span><strong style={{ color: "#7C8FA6" }}>{en ? "Weight" : "Peso"}:</strong> {formatDecimalBR(pt.peso, 1, lang)} kg</span>}
                    {pt.altura && <span><strong style={{ color: "#7C8FA6" }}>{en ? "Height" : "Altura"}:</strong> {formatEnNumericText(pt.altura, lang)} cm</span>}
                    {imc && <span><strong style={{ color: "#7C8FA6" }}>{en ? "BMI" : "IMC"}:</strong> {formatDecimalBR(imc.value, 1, lang)} ({translateClinicalTerm(imc.l, lang)})</span>}
                  </div>
                )}
              </div> {queixa && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Anamnesis" : "Anamnese"}</div>
                  <p style={{ margin: 0, fontSize: 13 }}>{queixa}</p> {hda && <p style={{ margin: "6px 0 0", fontSize: 13, color: "#374151" }}>{hda}</p>}
                </div>
              )}

              {(evaMov != null || evaRep != null || (localDor || []).length > 0) && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Pain Assessment" : "Avaliação da Dor"}</div>
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                    {evaMov != null && <div><strong>{en ? "Movement Pain (VAS/NPRS)" : "EVA Movimento"}:</strong> {formatEvaWithLabel(evaMov, lang)}</div>}
                    {evaRep != null && <div><strong>{en ? "Rest Pain (VAS/NPRS)" : "EVA Repouso"}:</strong> {formatEvaWithLabel(evaRep, lang)}</div>}
                  </div>
                  {(localDor || []).length > 0 && (
                    <div style={{ marginTop: 8 }}><strong>{en ? "Location (body map)" : "Localização (mapa de dor)"}:</strong> {safeList((localDor || []).map(l => translateClinicalTerm(l, lang)))}</div>
                  )}
                </div>
              )}

              <div className="report-block" style={{ marginBottom: 18 }}>
                <div style={{ fontWeight: 800, color: (selectedRedFlags || []).length > 0 ? "#DC2626" : "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Warning Signs (Red Flags)" : "Sinais de Alerta (Red Flags)"}</div>
                {(selectedRedFlags || []).length > 0 ? (
                  <div style={{ color: "#DC2626" }}>{safeList(selectedRedFlags)}</div>
                ) : (
                  <div style={{ color: "#374151" }}>{en ? "No red flags identified in this evaluation." : "Nenhuma red flag identificada nesta avaliação."}</div>
                )}
              </div>

              {(orthoExamRows.length > 0 || orthoSpecialTests.length > 0) && (
                <div className="report-block" style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Physical Exam & Special Tests" : "Exame Físico e Testes Especiais"}</div>
                  {orthoExamRows.length > 0 && (
                    <div style={{ overflowX: "auto", maxWidth: "100%", marginBottom: orthoSpecialTests.length > 0 ? 12 : 0 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: "#F8FAFC", color: "#475569" }}>
                          <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0", width: "32%" }}>{en ? "Parameter" : "Parâmetro"}</th>
                          <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{en ? "Clinical Finding" : "Achado Clínico"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orthoExamRows.map(([k, v]) => (
                          <tr key={k}>
                            <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0", fontWeight: 600 }}>{k}</td>
                            <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{safeText(v)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  )}
                  {orthoSpecialTests.length > 0 && (
                    <div style={{ overflowX: "auto", maxWidth: "100%" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: "#F8FAFC", color: "#475569" }}>
                          <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{en ? "Special Test" : "Teste Especial"}</th>
                          <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0", width: "32%" }}>{en ? "Result" : "Resultado"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orthoSpecialTests.map((t, idx) => {
                          const color = /positivo|positive/i.test(t.result) ? "#DC2626" : (/negativo|negative/i.test(t.result) ? "#16A34A" : "#64748B");
                          return (
                            <tr key={`${t.name}-${idx}`}>
                              <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0", fontWeight: 600 }}>{safeText(t.name)}</td>
                              <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0", fontWeight: 700, color }}>{safeText(t.result)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                  )}
                </div>
              )}

              {gonio.filter(g => g.value).length > 0 && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Goniometry (ROM)" : "Goniometria"}</div> {gonio.filter(g => g.value).map(g => {
                    const ref = getRef(g.movement, g.joint);
                    const oor = isOutOfRange(g.value, ref);
                    return <div key={g.id} style={{ fontSize: 12 }}>{g.joint} {g.movement}: <strong>{g.value}°</strong> ({oor ? (en ? "↓ Limited" : "↓ Limitado") : "Normal"})</div>;
                  })}
                </div>
              )}

              {forca.some(r => r.value) && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Muscle Strength (MRC)" : "Força Muscular (MRC)"}</div> {forca.filter(r => r.value).map(r => {
                    const m = MRC_LABELS.find(x => x.id === r.muscle);
                    return <div key={r.id} style={{ fontSize: 12 }}>{m?.l || r.muscle}: <strong>{r.value}/5</strong></div>;
                  })}
                </div>
              )}

              {orthoScalesForReport.length > 0 && (
                <div className="report-block" style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Applied Clinical Scales" : "Escalas Clínicas Aplicadas"}</div>
                  <div style={{ overflowX: "auto", maxWidth: "100%" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "#F8FAFC", color: "#475569" }}>
                        <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{en ? "Scale" : "Escala"}</th>
                        <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{en ? "Score" : "Pontuação"}</th>
                        <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{en ? "Classification" : "Classificação"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orthoScalesForReport.map((s, idx) => (
                        <tr key={`${s.name}-${idx}`}>
                          <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0", fontWeight: 600 }}>
                            {safeText(s.name)}
                            {s.source && <div style={{ fontSize: 9.5, fontWeight: 400, color: "#94A3B8" }}>{safeText(s.source)}</div>}
                          </td>
                          <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{formatScaleScore(s)}</td>
                          <td style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{safeText(resolveScaleInterpretation(s, lang))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}

              {cifForReport.length > 0 && (
                <div className="report-block" style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "ICF Classification (WHO)" : "Classificação CIF (OMS / COFFITO)"}</div>
                  <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
                    {groupCifByDomain(cifForReport, { maxTotal: 100 }).map(group => (
                      <div key={group.domain} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px" }}>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#0F6E56", marginBottom: 4 }}>{translateCifHeading(group.heading, lang)}</div>
                        {group.items.map(c => (
                          <div key={c.code} style={{ fontSize: 12, marginBottom: 2 }}>
                            <strong>{c.formatted || `${c.code}.${c.qualifier}`}</strong> — {c.desc} {c.qualifier !== null && c.qualifier !== undefined ? `(Q: ${c.qualifier})` : ""}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {chronoLogs.length > 0 && (
                <div className="report-block" style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Progress" : "Evolução"} — {sessaoLabel(chronoLogs.length, lang)}</div>
                  {chronoLogs.map((l, idx) => {
                    const sessaoNum = idx + 1;
                    const prevLog = idx > 0 ? chronoLogs[idx - 1] : null;
                    const structuredRows = buildSessionFieldRows(
                      l,
                      lang,
                      null,
                      "ortopedica",
                      { evaMov, scales: assessmentScales },
                      prevLog
                    );
                    const retif = Array.isArray(l?.retificacoes) ? l.retificacoes : [];
                    return (
                    <div key={l.id} style={{ borderLeft: "3px solid #4ADE80", paddingLeft: 12, marginBottom: 12 }}>
                      <div style={{ fontSize: 11, color: "#7C8FA6", marginBottom: 2 }}><strong>{en ? "Session" : "Sessão"} {sessaoNum}</strong> · {formatDateBR(l.data || l.date, lang)} · {en ? "VAS/NPRS" : "EVA"} <strong style={{ color: (Number(l.eva) || 0) <= 3 ? "#16A34A" : (Number(l.eva) || 0) <= 6 ? "#CA8A04" : "#DC2626" }}>{formatEva(l.eva)}</strong>{l.resposta ? ` · ${translateClinicalTerm(l.resposta, lang)}` : ""}</div>
                      {l.recordedAt && !Number.isNaN(new Date(l.recordedAt).getTime()) && (
                        <div style={{ fontSize: 10, color: "#94A3B8", marginBottom: 4 }}>{en ? "Recorded on" : "Registrado em"} {new Date(l.recordedAt).toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}{l.recordedBy?.nome ? ` · ${l.recordedBy.nome}${sanitizeCrefitoDisplay(l.recordedBy.crefito) ? ` (${sanitizeCrefitoDisplay(l.recordedBy.crefito)})` : ""}` : ""}</div>
                      )}
                      {structuredRows.map(([fieldLabel, fieldVal], rIdx) => (
                        <div key={`${fieldLabel}-${rIdx}`} style={{ fontSize: 11.5, color: "#374151", marginBottom: 3, lineHeight: 1.45 }}>
                          <strong>{fieldLabel}:</strong> {fieldVal}
                        </div>
                      ))}
                      {retif.length > 0 && retif.map((r, ri) => (
                        <div key={ri} style={{ marginTop: 6, background: "#FFF7ED", border: "1px solid #FDBA74", borderRadius: 6, padding: "8px 10px", fontSize: 11 }}>
                          <div style={{ fontWeight: 800, color: "#C2410C", marginBottom: 3 }}>{en ? "Amended on" : "Retificado em"} {formatDateBR(r.at, lang)}</div>
                          {r.justificativa && <div style={{ color: "#7C2D12", marginBottom: 2 }}><strong>{en ? "Justification" : "Justificativa"}:</strong> {r.justificativa}</div>}
                          <div style={{ color: "#374151" }}>{r.texto}</div>
                        </div>
                      ))}
                    </div>
                    );
                  })}
                  <div style={{ marginTop: 12 }}>
                    <EvolutionCharts
                      logs={chronoLogs}
                      assessments={currentPatientAssessments}
                      language={lang}
                    />
                  </div>
                </div>
              )}
              {nextStepsItems.length > 0 && (
                <div className="report-block" style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: "#0F6E56", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8, borderBottom: "1px solid #E2E8F0", paddingBottom: 6 }}>{en ? "Next Steps & Criteria" : "Próximos Passos e Critérios"}</div>
                  {nextStepsItems.map(([k, v]) => (
                    <div key={k} style={{ fontSize: 12, color: "#374151", marginBottom: 4 }}><strong>{k}:</strong> {v}</div>
                  ))}
                </div>
              )}

              <div className="report-block" style={{ borderTop: "2px solid #E2E8F0", marginTop: 24, paddingTop: 18 }}>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 20 }}>
                  <div style={{ background: "#F8FAFC", borderRadius: 10, padding: 14, border: "1px solid #E2E8F0" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#374151", marginBottom: 4 }}>{en ? "Responsible Physical Therapist" : "Fisioterapeuta Responsável"}</div>
                    <div style={{ fontSize: 12, marginBottom: 8 }}><strong>{safeText(user?.nome)}</strong> · {sanitizeCrefitoDisplay(user?.crefito) || (en ? "License pending (fill in profile)" : "CREFITO pendente (preencher no perfil)")}</div>
                    <SignaturePad label={en ? "Clinician signature" : "Assinatura do profissional"} value={signatures[`fisio_${pid}`]} onChange={dataUrl => saveSignatures({ ...signatures, [`fisio_${pid}`]: dataUrl })} />
                  </div>
                  <div style={{ background: "#F8FAFC", borderRadius: 10, padding: 14, border: "1px solid #E2E8F0" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#374151", marginBottom: 4 }}>{en ? "Patient" : "Paciente"}</div>
                    <div style={{ fontSize: 12, marginBottom: 8 }}><strong>{safeText(pt.nome)}</strong></div>
                    <SignaturePad label={en ? "Patient signature" : "Assinatura do paciente"} value={signatures[`paciente_${pid}`]} onChange={dataUrl => saveSignatures({ ...signatures, [`paciente_${pid}`]: dataUrl })} />
                  </div>
                </div>
              </div>
            </div>
            <div className="no-print" style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button onClick={handlePrintFullReport} style={primaryBtn()}> {canExportFullReport ? <><Printer size={15} strokeWidth={1.75} /> {en ? "Print / PDF" : "Imprimir / PDF"}</> : <><Lock size={15} strokeWidth={1.75} /> {en ? "Print / PDF (Subscribe to export)" : "Imprimir / PDF (Assine para exportar)"}</>}
              </button>
              <button type="button" onClick={handleExportReportTxt} style={{ background: "transparent", color: "#0F766E", border: "1px solid #0F766E50", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Download size={15} strokeWidth={1.75} /> {en ? "Export .txt" : "Exportar .txt"}
              </button>
              {!canExportFullReport && (
                <button type="button" onClick={() => downloadCompleteDossierHTML(user, { patients: pt?.nome ? [pt] : [], assessments: assessmentHistory, logs })} style={{ background: "transparent", color: "#0F766E", border: "1px solid #0F766E50", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Download size={15} strokeWidth={1.75} /> {en ? "Export Complete Record (HTML/PDF)" : "Baixar Prontuário Completo (PDF/HTML)"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setWaShare({
                  open: true,
                  title: en ? "Send Clinical Report via WhatsApp" : "Enviar Relatório Clínico via WhatsApp",
                  defaultRecipient: "physician",
                  text: buildReportWhatsAppText({
                    patientName: pt.nome,
                    moduleLabel: en ? "Orthopedic Physical Therapy" : "Fisioterapia Ortopédica",
                    clinicalData: { queixa, diagnosticoCinesio, tests },
                    pain: { evaMov, evaRep, localDor },
                    scales: orthoScalesForReport,
                    cifList: cifForReport,
                    logs: currentLogs,
                    aiRes,
                    professional: user,
                    canExportFullReport,
                    language: lang,
                  }),
                })}
                style={{
                  background: "#16A34A",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  padding: "9px 16px",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: F,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {canExportFullReport ? <><MessageCircle size={15} strokeWidth={2} /> {en ? "Send via WhatsApp" : "Enviar via WhatsApp"}</> : <><Lock size={15} strokeWidth={2} /> {en ? "Send via WhatsApp (Plans)" : "Enviar via WhatsApp (Planos)"}</>}
              </button>
            </div>
          </Section>
          );
        })()}
      </div> {paywallModal}
      {expressModal}
      <ScaleModal scale={scaleModal.scale} open={scaleModal.open} onClose={() => setScaleModal({ open: false, scale: null })} onSave={handleScaleSave} initial={{}} />
      <ClinicalVideoLibraryModal open={videoLibraryOpen} onClose={() => setVideoLibraryOpen(false)} initialSpecialty="ortopedica" />
      <WhatsAppShareModal
        isOpen={waShare.open}
        onClose={() => setWaShare((s) => ({ ...s, open: false }))}
        title={waShare.title}
        initialText={waShare.text}
        patientName={pt.nome}
        patientPhone={pt.telefone || ""}
        defaultRecipient={waShare.defaultRecipient}
        pdfHtml={waShare.pdfHtml}
        pdfFileName={waShare.pdfFileName}
        canExportFullReport={canExportFullReport}
      />
      {aiToast && (
        <div style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", zIndex: 1500, background: "var(--green)", color: "#fff", borderRadius: 10, padding: "12px 20px", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, boxShadow: "var(--shadow-hover)", fontFamily: F, maxWidth: "90vw" }}>
          <CheckCircle2 size={16} strokeWidth={2} /> {aiToast}
          <button onClick={() => setTab("avaliacao")} style={{ background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.4)", color: "#fff", borderRadius: 6, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: F }}>Ver Análise</button>
        </div>
      )}
      {retificarState.open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="retificar-title"
          onClick={() => setRetificarState({ open: false, logId: null })}
          style={{
            position: "fixed", inset: 0, zIndex: 1300, background: "rgba(15,23,42,0.6)",
            backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center",
            padding: 16, fontFamily: F,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)",
              borderRadius: 16, maxWidth: 560, width: "100%", maxHeight: "92vh", overflowY: "auto",
              boxShadow: "var(--shadow-hover)", padding: "22px 24px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
              <div>
                <h2 id="retificar-title" style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: "var(--text)" }}>Retificação de Registro Clínico</h2>
                <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--textMuted)", lineHeight: 1.5 }}>
                  Termo de Ciência — COFFITO / LGPD
                </p>
              </div>
              <button type="button" onClick={() => setRetificarState({ open: false, logId: null })} aria-label="Fechar" style={{ background: "var(--cardAlt)", border: "1px solid var(--border)", color: "var(--textSub)", borderRadius: 8, width: 32, height: 32, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <X size={16} />
              </button>
            </div>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 14, cursor: "pointer" }}>
              <input type="checkbox" checked={retificarForm.ciente} onChange={(e) => setRetificarForm(f => ({ ...f, ciente: e.target.checked }))} style={{ marginTop: 3, flexShrink: 0 }} />
              <span style={{ fontSize: 12.5, color: "var(--text)", lineHeight: 1.55 }}>
                Declaro estar ciente de que este registro clínico está encerrado e não será apagado ou sobrescrito. A retificação será anexada ao prontuário com nova data, hora e autoria, mantendo o registro original íntegro (COFFITO/LGPD).
              </span>
            </label>
            <div style={{ marginBottom: 12 }}>
              <label htmlFor="retif-just" style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Justificativa da retificação</label>
              <input id="retif-just" value={retificarForm.justificativa} onChange={(e) => setRetificarForm(f => ({ ...f, justificativa: e.target.value }))} placeholder="Ex: erro de digitação na data / complementação de conduta" style={{ width: "100%", boxSizing: "border-box", background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, padding: "9px 11px", fontSize: 13, color: "var(--text)", fontFamily: F }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label htmlFor="retif-texto" style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Texto da retificação / adendo</label>
              <textarea id="retif-texto" rows={4} value={retificarForm.texto} onChange={(e) => setRetificarForm(f => ({ ...f, texto: e.target.value }))} placeholder="Descreva a correção ou o adendo ao registro..." style={{ width: "100%", boxSizing: "border-box", background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, padding: "10px 12px", fontSize: 13, lineHeight: 1.55, color: "var(--text)", fontFamily: F, resize: "vertical" }} />
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setRetificarState({ open: false, logId: null })} style={{ background: "var(--cardAlt)", color: "var(--textSub)", border: "1px solid var(--border)", borderRadius: 8, padding: "9px 16px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: F }}>Cancelar</button>
              <button type="button" onClick={submitRetificar} disabled={!retificarForm.ciente || !retificarForm.texto.trim()} style={{ background: "var(--primary)", color: "var(--primaryText)", border: "none", borderRadius: 8, padding: "9px 16px", fontSize: 12.5, fontWeight: 700, cursor: retificarForm.ciente && retificarForm.texto.trim() ? "pointer" : "not-allowed", opacity: retificarForm.ciente && retificarForm.texto.trim() ? 1 : 0.5, fontFamily: F }}>Confirmar retificação</button>
            </div>
          </div>
        </div>
      )}
      <UnsavedChangesModal
        open={unsavedModalOpen}
        readOnly={isTrialReadOnly()}
        onContinueEditing={cancelUnsavedNavigation}
        onDiscardAndLeave={() => confirmDiscardUnsaved(() => {
          const patientAssessments = assessmentHistory.filter(a => matchesPatient(a.patientId));
          if (patientAssessments.length > 0) {
            const sorted = sortAssessmentsDesc(patientAssessments);
            loadAssessment(sorted[0]);
          } else {
            resetAssessment();
          }
          cancelEditLog();
        })}
        onSaveAndLeave={() => confirmSaveAndLeaveUnsaved(
          async () => (tab === "diario" ? addLog() : saveAssessment()),
          () => {
            setSavedAssessmentFp(currentAssessmentFp);
            setSavedLogFp(currentLogFp);
          }
        )}
      />
    </div>
  );
}
