import { SASYRA_LOGO_PRINT_SVG, getSasyraLogoPrintSvg } from "../../components/SasyraLogo";
import { groupCifByDomain } from "../../data/cifEngine.js";
import { AI_CLINICAL_DISCLAIMER_EN, AI_CLINICAL_DISCLAIMER_PT } from "../../config/site.js";
import { NEURO_TESTES } from "../../data/clinicalVideos.js";
import SCALES from "../../scales.js";
import { sanitizeChecklistForClinicalDocument } from "../evolution/structuredPlan.js";
import { buildModuleReassessmentSummary } from "../evolution/reassessmentDelta.js";
import { deduplicateLogsForDisplay } from "../evolution/logDedup.js";
import { classifyEvaPain } from "../scales/evaStandard.js";

export function isEnglishLang(language = "pt-BR") {
  return String(language || "pt-BR").toLowerCase().startsWith("en");
}

export function sanitizeCrefitoDisplay(val) {
  const s = String(val || "").trim();
  if (!s || /^(?:crefito[-/\s\d]*)?0{4,}-?[a-z]?$/i.test(s)) return "";
  return s;
}

const NEURO_TEST_NAME_PT = {
  minimental: "Mini Exame do Estado Mental (MEEM)",
  tinel: "Teste de Tinel",
  phalen: "Teste de Phalen",
  gowers: "Sinal de Gowers",
};

const NEURO_TEST_NAME_EN = {
  minimental: "Mini-Mental State Examination (MMSE)",
  tinel: "Tinel's Sign",
  phalen: "Phalen's Test",
  gowers: "Gowers' Sign",
  fingerToNose: "Finger-to-Nose Test",
  romberg: "Romberg Test",
  marchaTandem: "Tandem Gait Test",
  babinski: "Babinski Sign",
  clonus: "Ankle Clonus",
  hoffmann: "Hoffmann's Sign",
  lasègue: "Straight Leg Raise (Lasègue)",
  lasegue: "Straight Leg Raise (Lasègue)",
  neer: "Neer Impingement Test",
  hawkins: "Hawkins-Kennedy Test",
  jobe: "Empty Can (Jobe) Test",
  speed: "Speed's Test",
  yergason: "Yergason's Test",
  lachman: "Lachman Test",
  mcmurray: "McMurray Test",
  phalenInvertido: "Reverse Phalen's Test",
};

const CLINICAL_TERM_EN = {
  // Sex
  "Masculino": "Male",
  "Feminino": "Female",
  "Outro": "Other",
  // Laterality
  "Direito": "Right",
  "Direita": "Right",
  "Esquerdo": "Left",
  "Esquerda": "Left",
  "Destro": "Right-handed",
  "Canhoto": "Left-handed",
  "Ambidestro": "Ambidextrous",
  "Bilateral": "Bilateral",
  // Test results
  "Positivo": "Positive",
  "Negativo": "Negative",
  "Inconclusivo": "Inconclusive",
  "Não testado": "Not tested",
  "Normal": "Normal",
  "Limitado": "Limited",
  "Alterado": "Altered",
  "Presente": "Present",
  "Ausente": "Absent",
  // Pain / interpretations / risk / support / professions / BMI
  "Dor": "Pain",
  "Dor leve": "Mild pain",
  "Dor moderada": "Moderate pain",
  "Dor intensa": "Severe pain",
  "Dor insuportável": "Unbearable pain",
  "Excelente": "Excellent",
  "Moderado": "Moderate",
  "Moderada": "Moderate",
  "Leve": "Mild",
  "Grave": "Severe",
  "Severo": "Severe",
  "Severa": "Severe",
  "Ruim": "Poor",
  "Muito ruim": "Very poor",
  "Incapacidade mínima": "Minimal disability",
  "Incapacidade moderada": "Moderate disability",
  "Incapacidade severa": "Severe disability",
  "Incapacidade grave": "Crippling disability",
  "Sem rebaixamento": "No impairment",
  "Sem rebaixamento do nível de consciência": "No impairment of consciousness",
  "Rebaixamento moderado do nível de consciência": "Moderate impairment of consciousness",
  "Rebaixamento grave do nível de consciência": "Severe impairment of consciousness",
  "Coma": "Coma",
  "Baixo risco": "Low risk",
  "Baixo risco de queda": "Low fall risk",
  "Baixo risco de sarcopenia": "Low sarcopenia risk",
  "Baixo risco de TEA": "Low ASD risk",
  "Médio risco": "Moderate risk",
  "Médio risco de queda": "Moderate fall risk",
  "Risco moderado": "Moderate risk",
  "Alto risco": "High risk",
  "Alto risco de queda": "High fall risk",
  "Alto risco de sarcopenia": "High sarcopenia risk",
  "Risco elevado": "High risk",
  "Risco elevado de lesão": "High injury risk",
  "Sem suporte": "No support",
  "Com suporte": "With support",
  "Fisioterapeuta": "Physical Therapist",
  "Fisioterapeuta Responsável": "Responsible Physical Therapist",
  "Sobrepeso": "Overweight",
  "Obesidade": "Obesity",
  "Obesidade Grau I": "Obesity Class I",
  "Obesidade Grau II": "Obesity Class II",
  "Obesidade Grau III": "Obesity Class III",
  "Abaixo do peso": "Underweight",
  "Independente": "Independent",
  "Dependente": "Dependent",
  "Supervisão": "Supervision",
  "Melhora": "Improvement",
  "Melhora importante": "Significant improvement",
  "Melhora leve": "Mild improvement",
  "Sem mudança": "No change",
  "Piora": "Worsening",
  "Piora leve": "Mild worsening",
  "Piora importante": "Significant worsening",
  "Estável": "Stable",
  "Nenhum": "None",
  "Nenhuma": "None",
  "Não informado": "Not provided",
  "Sim": "Yes",
  "Não": "No",
  "Equilíbrio ácido-base": "Acid-base balance",
  "Pressão de distensão": "Driving pressure",
  "Índice de Tobin": "Tobin index",
  "Complacência": "Compliance",
  "Relação PaO2/FiO2": "PaO2/FiO2 ratio",
  // Body regions
  "Cabeça": "Head",
  "Cervical": "Cervical",
  "Trapézio": "Trapezius",
  "Torácica": "Thoracic",
  "Peitoral": "Pectoral",
  "Abdômen": "Abdomen",
  "Lombar": "Lumbar",
  "Sacroilíaca": "Sacroiliac",
  "Glúteos": "Gluteal",
  "Ombro D": "Right Shoulder",
  "Ombro E": "Left Shoulder",
  "Braço D": "Right Arm",
  "Braço E": "Left Arm",
  "Antebraço D": "Right Forearm",
  "Antebraço E": "Left Forearm",
  "Mão D": "Right Hand",
  "Mão E": "Left Hand",
  "Quadril D": "Right Hip",
  "Quadril E": "Left Hip",
  "Adutores D": "Right Adductors",
  "Adutores E": "Left Adductors",
  "Joelho D": "Right Knee",
  "Joelho E": "Left Knee",
  "Perna D": "Right Leg",
  "Perna E": "Left Leg",
  "Tornozelo D": "Right Ankle",
  "Tornozelo E": "Left Ankle",
  "Pé D": "Right Foot",
  "Pé E": "Left Foot",
};

export function formatEnNumericText(value, language = "pt-BR") {
  if (value === null || value === undefined) return value;
  if (!isEnglishLang(language)) return value;
  return String(value).replace(/(\d),(\d)/g, "$1.$2");
}

export function translateClinicalTerm(value, language = "pt-BR") {
  if (value === null || value === undefined) return value;
  if (!isEnglishLang(language)) return value;
  const s = String(value).trim();
  if (!s) return value;
  if (CLINICAL_TERM_EN[s]) return CLINICAL_TERM_EN[s];
  // Partial / case-insensitive common results & classifications
  if (/^positivo\b/i.test(s)) return s.replace(/^positivo/i, "Positive");
  if (/^negativo\b/i.test(s)) return s.replace(/^negativo/i, "Negative");
  if (/^inconclusivo\b/i.test(s)) return s.replace(/^inconclusivo/i, "Inconclusive");
  if (/^sem rebaixamento\b/i.test(s)) return "No impairment of consciousness";
  if (/^baixo risco\b/i.test(s)) return s.replace(/^baixo risco/i, "Low risk");
  if (/^m[eé]dio risco\b/i.test(s)) return s.replace(/^m[eé]dio risco/i, "Moderate risk");
  if (/^alto risco\b/i.test(s)) return s.replace(/^alto risco/i, "High risk");
  if (/^sem suporte\b/i.test(s)) return s.replace(/^sem suporte/i, "No support");
  if (/^(\d+)\s*anos?$/i.test(s)) return s.replace(/^(\d+)\s*anos?$/i, "$1 years");
  return formatEnNumericText(value, language);
}

export function translateCifHeading(heading = "", language = "pt-BR") {
  if (!isEnglishLang(language)) return heading;
  const h = String(heading || "");
  if (/fun[çc][õo]es do corpo/i.test(h)) return "Body Functions (b)";
  if (/estruturas do corpo/i.test(h)) return "Body Structures (s)";
  if (/atividades e participa/i.test(h)) return "Activities & Participation (d)";
  if (/fatores ambientais/i.test(h)) return "Environmental Factors (e)";
  return h;
}

/**
 * Sanitiza citações legadas de Glasgow/GCS acima de 15 em texto livre apenas
 * para exibição em tela/relatório, sem alterar o registro original salvo.
 */
export function sanitizeGlasgowInText(text, correctGcsScore = null) {
  if (!text || typeof text !== "string") return text;
  const hasValidCorrect =
    correctGcsScore != null &&
    correctGcsScore !== "" &&
    Number.isFinite(Number(correctGcsScore));
  const clampedCorrect = hasValidCorrect
    ? Math.min(15, Math.max(3, Math.round(Number(correctGcsScore))))
    : 15;

  return text.replace(
    /\b(Escala\s+de\s+Coma\s+de\s+Glasgow|Glasgow\s+Coma\s+Scale|Glasgow|GCS)\b(\s*(?:\([A-Za-z]+\))?\s*(?:de\s+|[:=\-]?\s*))(\d{1,3})(\s*\/\s*(\d{1,3}))?(\s*(?:pts?|pontos))?/gi,
    (full, label, sep, rawNum, slashPart, rawDenom, ptsSuffix) => {
      const n = Number(rawNum);
      const denom = rawDenom != null ? Number(rawDenom) : null;
      if (n <= 15 && (denom == null || denom <= 15)) {
        return full;
      }
      const targetScore = hasValidCorrect ? clampedCorrect : Math.min(15, n);
      return `${label}${sep}${targetScore}/15${ptsSuffix || ""}`;
    }
  );
}

/**
 * Motor seguro de geração e sanitização de relatórios clínicos do Sasyra.
 * Garante ausência de `undefined`, `null/10`, arrays nulos e previne XSS em HTML exportado.
 * Cobre os 4 relatórios: avaliação inicial, evolução por sessão, relatório integrado
 * multiespecialidade e resumo estruturado para encaminhamento.
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeText(val, fallback = "—") {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  if (!s || s === "undefined" || s === "null" || s === "NaN") return fallback;
  return s;
}

export function safeList(arr, fallback = "—") {
  if (!Array.isArray(arr) || arr.length === 0) return fallback;
  const cleaned = arr.map(v => (v == null ? "" : String(v).trim())).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(", ") : fallback;
}

export function formatEva(eva) {
  if (eva === null || eva === undefined || eva === "" || Number.isNaN(Number(eva))) return "—";
  return `${Number(eva)}/10`;
}

export function formatEvaWithLabel(eva, language = "pt-BR") {
  if (eva === null || eva === undefined || eva === "" || Number.isNaN(Number(eva))) return "—";
  const info = classifyEvaPain(Number(eva), language);
  return info ? `${info.value}/10 — ${info.level}` : `${Number(eva)}/10`;
}

// Pontuação de escala: exibe unidade do instrumento (m, s, pontos/máx ou %),
// nunca "null%", "undefined" ou "NaN".
const PERCENT_SCALE_IDS = new Set([
  "odi", "ndi", "womac", "faam", "quickdash", "koos", "ikdc", "acl-rsi",
  "worc", "ases", "prtee", "ffi", "visa-a", "visa-p", "akps", "visa-g",
  "ihot12", "hos", "hoos", "prwe", "auscan", "hagos", "fiq", "haq",
  "spadi", "wosi", "aos", "lcadl", "basfi", "lsi", "ybalance", "kps",
  "pedi", "rts", "gmfm", "mabc2", "denver2", "oabq", "udi6", "pisq12",
  "srs22",
]);

function lookupScaleDef(s) {
  if (!s) return null;
  const byName = SCALES[s.scaleName || s.name];
  if (byName) return byName;
  if (s.scale || s.shortName) {
    const targetId = String(s.scale || "").toLowerCase();
    const targetShort = String(s.shortName || "").toLowerCase();
    for (const def of Object.values(SCALES)) {
      if (
        (targetId && String(def.id || "").toLowerCase() === targetId) ||
        (targetShort && String(def.shortName || "").toLowerCase() === targetShort) ||
        (Array.isArray(def.aliases) && def.aliases.some(a => String(a).toLowerCase() === targetShort))
      ) {
        return def;
      }
    }
  }
  return null;
}

const LEGACY_MAX_BY_ID = {
  gcs: 15,
  tis: 23,
  barthel: 100,
  scim: 82,
  edss: 10,
  nihss: 42,
  dasi: 58.2,
  katz: 6,
  tinetti: 29,
  mna: 30,
  sppb: 12,
  sledai: 105,
  bpi: 110,
  akps: 32,
  cait: 37,
  "visa-g": 38,
};

function lookupScaleMax(s) {
  const def = lookupScaleDef(s);
  if (def) {
    if (Array.isArray(def.range)) return def.range[1];
    if (def.maxScore != null) return def.maxScore;
    if (typeof def.sections === "number" && typeof def.maxPerSection === "number") {
      return def.sections * def.maxPerSection;
    }
    if (def.id && LEGACY_MAX_BY_ID[def.id] != null) return LEGACY_MAX_BY_ID[def.id];
  }
  const idKey = String(s?.scale || s?.shortName || "").toLowerCase();
  return LEGACY_MAX_BY_ID[idKey] ?? null;
}

export function formatScaleScore(s) {
  if (!s) return "—";
  if (s.scoreDisplay && !/null|undefined|NaN/i.test(String(s.scoreDisplay))) {
    return sanitizeGlasgowInText(String(s.scoreDisplay));
  }
  const def = lookupScaleDef(s);
  const score = s.score ?? s.raw;
  const hasScore = score !== null && score !== undefined && score !== "" && !Number.isNaN(Number(score));
  const isGcs = def?.id === "gcs" || s.scale === "gcs" || s.shortName === "GCS" || /glasgow/i.test(s.name || s.scaleName || "");
  if (isGcs && hasScore) {
    const clamped = Math.min(15, Math.max(3, Math.round(Number(score))));
    return `${clamped}/15`;
  }

  const pctVal = s.pct !== null && s.pct !== undefined && s.pct !== "" && !Number.isNaN(Number(s.pct)) ? Number(s.pct) : null;
  const isAses = def?.id === "ases" || s.scale === "ases" || s.shortName === "ASES" || /\bases\b/i.test(s.name || s.scaleName || "");
  const isAsesLegacy = isAses && s.formulaVersion == null && s.max == null && hasScore;
  if (isAsesLegacy && pctVal !== null) {
    const maxRaw = s.maxRaw ?? 58;
    return `${pctVal}% (${score}/${maxRaw} pts)`;
  }

  const max = s.max != null ? s.max : lookupScaleMax(s);
  if (def?.id === "mwt6" && hasScore) return `${score} m`;
  if ((def?.id === "tug" || def?.id === "tug_ped") && hasScore) return `${score} s`;

  const isPercent = def ? PERCENT_SCALE_IDS.has(def.id) : false;
  if (isPercent && pctVal !== null) return `${pctVal}%`;
  if (max != null && hasScore) return `${score}/${max}`;
  if (pctVal !== null) return `${pctVal}%`;
  return safeText(score);
}

/**
 * Fonte única de verdade para classificação/interpretação de escalas em modal,
 * avaliação, relatório, PDF, WhatsApp e IA.
 * Em especial, para ASES v2 (0-100), garante a faixa clínica canônica (ex.: 43/100 -> "Ruim").
 */
export function resolveScaleInterpretation(s, language = "pt-BR") {
  if (!s) return "";
  const def = lookupScaleDef(s);
  const rawVal = s.score ?? s.raw;
  const hasRaw = rawVal !== null && rawVal !== undefined && rawVal !== "" && !Number.isNaN(Number(rawVal));
  const pctVal = s.pct !== null && s.pct !== undefined && s.pct !== "" && !Number.isNaN(Number(s.pct))
    ? Number(s.pct)
    : (hasRaw && (s.max === 100 || s.formulaVersion === 2) ? Number(rawVal) : null);

  const isAses = def?.id === "ases" || s.scale === "ases" || s.shortName === "ASES" || /\bases\b/i.test(s.name || s.scaleName || "");
  const isAsesV2 = isAses && (s.formulaVersion === 2 || s.max === 100) && pctVal !== null;
  if (isAsesV2 && def?.interpret) {
    const level = def.interpret(pctVal, hasRaw ? Number(rawVal) : pctVal)?.level || "";
    return level ? translateClinicalTerm(level, language) : "";
  }

  const isEvaOrNprs = def?.id === "nprs" || /^(nprs|eva|vas)$/i.test(String(s.shortName || s.scale || "").trim()) || /\b(nprs|eva|escala visual anal[oó]gica)\b/i.test(String(s.name || s.scaleName || ""));
  if (isEvaOrNprs && hasRaw) {
    const std = classifyEvaPain(Number(rawVal), language);
    if (std?.level) return std.level;
  }

  const saved = s.classification || s.interpretation || s.level || "";
  if (saved) return translateClinicalTerm(saved, language);

  if (def?.interpret) {
    const arg = def.simple && hasRaw ? Number(rawVal) : pctVal;
    if (arg !== null) {
      const res = def.interpret(arg, hasRaw ? Number(rawVal) : undefined);
      const lvl = res?.pct?.level || res?.level || "";
      if (lvl) return translateClinicalTerm(lvl, language);
    }
  }
  return "";
}

export function sessaoLabel(n, language = "pt-BR") {
  const v = Number(n) || 0;
  if (isEnglishLang(language)) {
    return `${v} ${v === 1 ? "session" : "sessions"}`;
  }
  return `${v} ${v === 1 ? "sessão" : "sessões"}`;
}

export function formatDateBR(value, language = "pt-BR") {
  if (value === null || value === undefined || value === "") return "—";
  const s = String(value).trim();
  if (!s || s === "undefined" || s === "NaN") return "—";
  const en = isEnglishLang(language);
  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) return en ? `${isoDateOnly[2]}/${isoDateOnly[3]}/${isoDateOnly[1]}` : `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    try {
      return d.toLocaleDateString(en ? "en-US" : "pt-BR", { timeZone: "America/Sao_Paulo" });
    } catch {
      return d.toLocaleDateString(en ? "en-US" : "pt-BR");
    }
  }
  return s;
}

// Data local (YYYY-MM-DD) no fuso America/Sao_Paulo — evita "sessão futura"
// gerada por `toISOString()` (UTC), que à noite no Brasil adianta para o dia seguinte.
export function todayBR(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    if (map.year && map.month && map.day) return `${map.year}-${map.month}-${map.day}`;
  } catch {
    // fallback local
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatDecimalBR(value, digits = 1, language = "pt-BR") {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(String(value).replace(",", "."));
  if (Number.isNaN(n)) return "—";
  const fixed = n.toFixed(digits);
  return isEnglishLang(language) ? fixed : fixed.replace(".", ",");
}

export function imcFromPatient(pt = {}, language = "pt-BR") {
  const p = parseFloat(String(pt.peso ?? "").replace(",", "."));
  const h = parseFloat(String(pt.altura ?? "").replace(",", ".")) / 100;
  if (!p || !h || h <= 0) return null;
  const fixed = (p / (h * h)).toFixed(1);
  return isEnglishLang(language) ? fixed : fixed.replace(".", ",");
}

export function replaceLatexSymbols(text = "") {
  if (!text) return "";
  let s = String(text);
  const replacements = [
    [/\\leq\b|\\le\b/g, "≤"],
    [/\\geq\b|\\ge\b/g, "≥"],
    [/\\neq\b|\\ne\b/g, "≠"],
    [/\\approx\b/g, "≈"],
    [/\\pm\b/g, "±"],
    [/\\times\b/g, "×"],
    [/\\cdot\b/g, "·"],
    [/\\rightarrow\b|\\to\b/g, "→"],
    [/\\leftarrow\b/g, "←"],
    [/\\leftrightarrow\b/g, "↔"],
    [/\\mu\b/g, "μ"],
    [/\\alpha\b/g, "α"],
    [/\\beta\b/g, "β"],
    [/\\gamma\b/g, "γ"],
    [/\\delta\b/g, "δ"],
    [/\\Delta\b/g, "Δ"],
    [/\\theta\b/g, "θ"],
    [/\\sigma\b/g, "σ"],
    [/\\Omega\b/g, "Ω"],
    [/\^?\\circ\b|\\deg\b/g, "°"],
    [/\\%/g, "%"],
  ];
  for (const [pat, rep] of replacements) {
    s = s.replace(pat, rep);
  }
  // Unwrap inline LaTeX math like $≤ 4/10$ or $200 μs$ without touching currency like R$ 150
  s = s.replace(/(?<![RU])\$([^$\n]{1,120})\$/g, (full, inner) => {
    const trimmed = inner.trim();
    if (!trimmed) return full;
    if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return full;
    return trimmed;
  });
  s = s.replace(/μ\s+s\b/g, "μs");
  return s;
}

export function cleanMarkdownAndLatex(text = "") {
  if (!text) return "";
  const latexCleaned = replaceLatexSymbols(text);
  return latexCleaned
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line))
    .map((line) => {
      // Remove caracteres invisíveis (BOM/zero-width) e negrito ANTES de remover '#'.
      let l = line.replace(/[\u200B-\u200D\uFEFF]/g, "");
      l = l.replace(/\*\*([^*\n]+)\*\*/g, "$1");
      l = l.replace(/^\s*(?:>\s*)+/, "");
      l = l.replace(/^\s*(?:#{1,6}\s*)+/, "");
      l = l.replace(/^\s*([-*•]|\d+[.)])\s+(?:#{1,6}\s*)+/, "$1 ");
      l = l.replace(/^\s*[-*]\s+/, "• ");
      l = l.replace(/__([^_\n]+)__/g, "$1");
      l = l.replace(/`([^`\n]+)`/g, "$1");
      return l;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripContingencyLines(aiRes = "") {
  if (!aiRes || aiRes === "Carregando...") return "";
  const cleanedLines = String(aiRes)
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/^\[?(MODO DE CONTINGÊNCIA CLÍNICA LOCAL|LOCAL CLINICAL CONTINGENCY MODE)/i.test(trimmed)) return false;
      if (/\/api\/anthropic|servidor proxy|chave de api|provedor externo de ia|instabilidade temporária no servidor de análise clínica|external ai provider|configure o servidor/i.test(trimmed)) {
        return false;
      }
      return true;
    });
  return cleanedLines.join("\n").replace(/^\s*\n+/, "").replace(/\n{3,}/g, "\n\n").trim();
}

const SUGGESTION_HEADING_PT = "Sugestão de Conduta e Plano de Tratamento";
const SUGGESTION_HEADING_EN = "Suggested Conduct and Treatment Plan";
const NEUTRAL_HEADING_PT = "Conduta e Plano de Tratamento";
const NEUTRAL_HEADING_EN = "Conduct and Treatment Plan";

function renameConductPlanHeadingText(text = "", { forFinalDocument = false } = {}) {
  const clean = String(text || "").trim();
  if (/^(?:\d+[.)]\s*)?(?:sugest[aã]o\s+de\s+)?conduta\s+e\s+plano\s+de\s+tratamento\s*:?$/i.test(clean)) {
    return forFinalDocument ? NEUTRAL_HEADING_PT : SUGGESTION_HEADING_PT;
  }
  if (/^(?:\d+[.)]\s*)?(?:suggested\s+)?conduct\s+and\s+treatment\s+plan\s*:?$/i.test(clean)) {
    return forFinalDocument ? NEUTRAL_HEADING_EN : SUGGESTION_HEADING_EN;
  }
  return text;
}

export function normalizeConductPlanLabelForDisplay(text = "", { forFinalDocument = false } = {}) {
  if (forFinalDocument) {
    return String(text ?? "")
      .replace(/(?:sugest[aã]o\s+de\s+)?conduta\s+e\s+plano\s+de\s+tratamento/gi, NEUTRAL_HEADING_PT)
      .replace(/(?:suggested\s+)?conduct\s+and\s+treatment\s+plan/gi, NEUTRAL_HEADING_EN);
  }
  return String(text ?? "")
    .replace(/conduta\s+e\s+plano\s+de\s+tratamento/gi, (match, offset, str) => {
      const before = str.slice(Math.max(0, offset - 20), offset);
      if (/sugest[aã]o\s+de\s*$/i.test(before)) return match;
      return SUGGESTION_HEADING_PT;
    })
    .replace(/conduct\s+and\s+treatment\s+plan/gi, (match, offset, str) => {
      const before = str.slice(Math.max(0, offset - 15), offset);
      if (/suggested\s*$/i.test(before)) return match;
      return SUGGESTION_HEADING_EN;
    });
}

function splitInlineMarkdownHeadings(text = "") {
  return String(text ?? "").replace(
    /([^\n])\s+((?:\*{1,2}\s*)?#{1,6}\s+(?=[A-Za-zÀ-ÖØ-öø-ÿ]))/g,
    "$1\n$2"
  );
}

export function sanitizeAiForReport(aiRes = "") {
  const stripped = stripContingencyLines(aiRes);
  if (!stripped) return "";
  const normalized = splitInlineMarkdownHeadings(normalizeConductPlanLabelForDisplay(stripped, { forFinalDocument: true }));
  return stripInternalAiMarkersFromClinicalOutput(
    normalizeConductPlanLabelForDisplay(cleanMarkdownAndLatex(normalized), { forFinalDocument: true })
  );
}

function splitInlineBoldRuns(line = "") {
  const cleaned = line.replace(/`([^`\n]+)`/g, "$1");
  const runs = [];
  const regex = /\*\*([^*\n]+)\*\*/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      runs.push({ text: cleaned.slice(lastIdx, match.index), bold: false });
    }
    runs.push({ text: match[1], bold: true });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < cleaned.length) {
    runs.push({ text: cleaned.slice(lastIdx), bold: false });
  }
  return runs.length > 0 ? runs : [{ text: cleaned, bold: false }];
}

export function parseClinicalAiBlocks(aiRes = "", { forFinalDocument = false } = {}) {
  const stripped = stripContingencyLines(aiRes);
  if (!stripped) return [];
  const baseText = forFinalDocument ? stripInternalAiMarkersFromClinicalOutput(replaceLatexSymbols(stripped)) : replaceLatexSymbols(stripped);
  const normalized = splitInlineMarkdownHeadings(normalizeConductPlanLabelForDisplay(baseText, { forFinalDocument }));
  const lines = normalized.split(/\r?\n/);
  const blocks = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    if (!trimmed) continue;
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) continue;

    // Títulos podem vir como "# Título", "**# Título**", "> # Título" ou "### # Título".
    const headingLine = trimmed
      .replace(/^(?:>\s*)+/, "")
      .replace(/^(?:\*{1,2}|_{1,2})(?=\s*#)/, "")
      .replace(/(?:\*{1,2}|_{1,2})$/, "")
      .trim();
    const hMatch = headingLine.match(/^(#{1,6})\s*(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const headingText = hMatch[2]
        .replace(/^(?:#{1,6}\s*)+/, "")
        .replace(/\*\*([^*\n]+)\*\*/g, "$1")
        .trim();
      if (headingText) {
        blocks.push({ type: level <= 2 ? "h3" : "h4", runs: [{ text: renameConductPlanHeadingText(headingText, { forFinalDocument }), bold: true }] });
      }
      continue;
    }

    if (/^(?:\d+[.)]\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇ]{3,}|[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇ0-9 .—-]{6,}:)$/.test(trimmed)) {
      const hText = trimmed.replace(/\*\*([^*\n]+)\*\*/g, "$1");
      blocks.push({ type: "h3", runs: [{ text: renameConductPlanHeadingText(hText, { forFinalDocument }), bold: true }] });
      continue;
    }

    const liMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (liMatch) {
      const cleanLi = liMatch[1].replace(/^(?:#{1,6}\s*)+/, "").trim();
      blocks.push({ type: "li", runs: splitInlineBoldRuns(cleanLi) });
      continue;
    }

    const cleanParagraph = trimmed.replace(/^(?:\d+[.)]\s+)?(?:#{1,6}\s*)+/, (m) => {
      const numPrefix = m.match(/^\d+[.)]\s+/);
      return numPrefix ? numPrefix[0] : "";
    });
    blocks.push({ type: "p", runs: splitInlineBoldRuns(cleanParagraph) });
  }

  return blocks;
}

export function renderClinicalAiToHtml(aiRes = "") {
  const blocks = parseClinicalAiBlocks(aiRes, { forFinalDocument: true });
  if (blocks.length === 0) return "";
  const out = [];
  let inList = false;

  const renderRuns = (runs) =>
    runs.map((r) => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text))).join("");

  for (const b of blocks) {
    if (b.type === "li") {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${renderRuns(b.runs)}</li>`);
    } else {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      if (b.type === "h3") out.push(`<h3>${renderRuns(b.runs)}</h3>`);
      else if (b.type === "h4") out.push(`<h4>${renderRuns(b.runs)}</h4>`);
      else out.push(`<p>${renderRuns(b.runs)}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  return out.join("\n");
}

export function extractSpecialTestsRows(tests, language = "pt-BR") {
  if (!tests) return [];
  const en = isEnglishLang(language);
  const translateTestName = (key, fallbackName) => {
    if (en && NEURO_TEST_NAME_EN[key]) return NEURO_TEST_NAME_EN[key];
    return NEURO_TESTES[key]?.nome || NEURO_TEST_NAME_PT[key] || fallbackName;
  };
  if (Array.isArray(tests)) {
    return tests
      .filter((t) => t && (t.name || t.nome) && (t.result || t.resultado))
      .map((t) => {
        const rawN = String(t.name || t.nome).trim();
        const rawR = String(t.result || t.resultado).trim();
        return {
          name: en ? (NEURO_TEST_NAME_EN[rawN] || rawN) : rawN,
          result: en ? translateClinicalTerm(rawR, language) : rawR,
        };
      });
  }
  if (typeof tests !== "object") return [];
  return Object.entries(tests)
    .filter(([, result]) => Boolean(result && String(result).trim()))
    .map(([key, result]) => {
      const parts = key.includes("|") ? key.split("|") : [key];
      const testKey = parts[parts.length - 1];
      const rawName = parts.length > 1 ? parts.slice(1).join(" — ") : key;
      const name = translateTestName(testKey, rawName);
      const resStr = String(result).trim();
      return {
        name: String(name).trim(),
        result: en ? translateClinicalTerm(resStr, language) : resStr,
      };
    });
}

/**
 * Lista TODOS os campos preenchidos de uma evolução/sessão (ocultando os vazios),
 * em ordem clínica estável. Retorna pares [rótulo, valor] prontos para exibição
 * em tela, HTML/PDF e compartilhamento. Inclui os campos neurológicos
 * (fadiga, tônus, tolerância ortostática, MAS, fadiga central, vitais, etc.).
 */
/**
 * Regra absoluta de saída documental: remove qualquer marca interna de IA,
 * selo "IA", "sugestão da IA", "plano da IA", "roteiro" ou origem de item
 * antes de exibir em relatório final, PDF, impressão, WhatsApp, TXT ou evolução final.
 */
export function stripInternalAiMarkersFromClinicalOutput(text = "") {
  return String(text ?? "")
    .replace(/(?:sugest[aã]o\s+de\s+)?conduta\s+e\s+plano\s+de\s+tratamento/gi, "Conduta e Plano de Tratamento")
    .replace(/(?:suggested\s+)?conduct\s+and\s+treatment\s+plan/gi, "Conduct and Treatment Plan")
    .replace(/aviso\s+cl[ií]nico\s*\(\s*ia\s+e\s+coffito\s*\)\s*:?\s*/gi, "")
    .replace(/\b(?:este\s+conte[uú]do\s+gerado\s+com\s+apoio\s+de\s+intelig[eê]ncia\s+artificial[^.\n]*\.?)/gi, "")
    .replace(/\b(?:sugest[aã]o\s+da\s+IA|plano\s+da\s+IA|item\s+sugerido\s+pela\s+IA|gerado\s+pela\s+IA|usar\s+sugest[aã]o\s+da\s+IA\s+como\s+roteiro|roteiro\s+da\s+IA|apoio\s+de\s+intelig[eê]ncia\s+artificial|intelig[eê]ncia\s+artificial|artificial\s+intelligence|apoio\s+ia|ai\s+support)\b/gi, "")
    .replace(/\b(?:origem\s*:\s*(?:sugerido|adaptado|manual))\b/gi, "")
    .replace(/\[?\b(?:selo\s*IA|IA)\b\]?\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function resolveStructuredDetailsFromLog(log = {}) {
  const tryObj = (v) => {
    if (!v) return null;
    if (typeof v === "string") {
      try { const p = JSON.parse(v); return p && typeof p === "object" ? p : null; } catch { return null; }
    }
    return typeof v === "object" ? v : null;
  };
  const direct = tryObj(log?.structuredDetails);
  if (direct && Object.keys(direct).length > 0) return direct;
  const extra = tryObj(log?.extraData) || tryObj(log?.extra_data);
  const fromExtra = tryObj(extra?.structuredDetails);
  if (fromExtra && Object.keys(fromExtra).length > 0) return fromExtra;
  return direct || fromExtra || {};
}

export function buildSessionFieldRows(log = {}, language = "pt-BR", gcsScore = null, moduleId = null, baselineAssessment = null, previousLog = null) {
  const en = isEnglishLang(language);
  const rows = [];
  const d = resolveStructuredDetailsFromLog(log);
  const sd = (v) =>
    replaceLatexSymbols(stripInternalAiMarkersFromClinicalOutput(v))
      .replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/__([^_\n]+)__/g, "$1")
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, "$1$2")
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1$2")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/:\s*[.,;]+\s*/g, ": ")
      .replace(/\.\s*,+\s*/g, ". ")
      .replace(/^[.,;\s]+|[.,;\s]+$/g, "")
      .trim();

  if (log.phaseWorked || d.phaseWorked) {
    rows.push([en ? "Phase / Goal" : "Fase / Meta trabalhada", sd(log.phaseWorked || d.phaseWorked)]);
  }

  const checklist = sanitizeChecklistForClinicalDocument(log.guidedChecklist || d.guidedChecklist || []);
  if (checklist.length) {
    const statusLabel = { feito: en ? "Done" : "Realizado", adaptado: en ? "Adapted" : "Adaptado", nao_feito: en ? "Not done" : "Não realizado" };
    const itemsTxt = checklist.map((it) => {
      const dose = [it.sets && `${it.sets}x`, it.reps, it.load, it.time, it.realizedIntensity].filter(Boolean).join(" ");
      const reason = it.reason ? ` — ${sd(it.reason)}` : "";
      return `${sd(it.name)}: ${statusLabel[it.status] || it.status}${dose ? ` (${sd(dose)})` : ""}${reason}`;
    }).join(" · ");
    rows.push([en ? "Conducts" : "Condutas da sessão", itemsTxt]);
  }

  const procs = (Array.isArray(log.procedimentos) ? log.procedimentos : []).filter(Boolean);
  if (procs.length) {
    const byCat = d.byCategory && typeof d.byCategory === "object" ? d.byCategory : {};
    const catDetails = Object.entries(byCat)
      .map(([cat, cd]) => {
        if (!cd || typeof cd !== "object") return null;
        const p = [
          cd.exercicio ? sd(cd.exercicio) : "",
          cd.series ? `${cd.series} ${en ? "sets" : "séries"}` : "",
          cd.repeticoes ? `${cd.repeticoes} reps` : "",
          cd.carga ? sd(cd.carga) : "",
          cd.tempo ? sd(cd.tempo) : "",
          cd.manualTecnicaGrauDose ? sd(cd.manualTecnicaGrauDose) : "",
          cd.eletroTermoParametros ? sd(cd.eletroTermoParametros) : "",
        ].filter(Boolean);
        return p.length ? `${cat}: ${p.join(" · ")}` : null;
      })
      .filter(Boolean);
    const globalDose = [
      d.series ? `${d.series} ${en ? "sets" : "séries"}` : "",
      d.repeticoes ? `${d.repeticoes} reps` : "",
      d.carga ? sd(d.carga) : "",
      d.tempo ? sd(d.tempo) : "",
    ].filter(Boolean).join(" · ");
    const procsFormatted = catDetails.length
      ? `${procs.join(", ")} (${catDetails.join("; ")})`
      : (globalDose ? `${procs.join(", ")} (${globalDose})` : procs.join(", "));
    rows.push([en ? "Procedures" : "Procedimentos", procsFormatted]);
  }
  if (log.resposta) rows.push([en ? "Response" : "Resposta", en ? translateClinicalTerm(log.resposta, language) : log.resposta]);

  const isManualDupOfDose = d.manualTecnicaGrauDose && d.exercicio && String(d.manualTecnicaGrauDose).trim() === String(d.exercicio).trim();
  const doseParts = [
    d.exercicio && !isManualDupOfDose ? sd(d.exercicio) : "",
    d.series ? `${d.series} ${en ? "sets" : "séries"}` : "",
    d.repeticoes ? `${d.repeticoes} reps` : "",
    d.carga ? `${d.carga}` : "",
    d.tempo ? `${d.tempo}` : "",
    d.borgRealizado ? `Borg ${d.borgRealizado}` : (d.borgAlvo ? `Borg ${d.borgAlvo}` : ""),
  ].filter(Boolean);
  if (doseParts.length) rows.push([en ? "Performed dose" : "Dose realizada", doseParts.join(" · ")]);
  if (d.dorDurante !== undefined && d.dorDurante !== null && String(d.dorDurante).trim() !== "") {
    rows.push([en ? "Pain during session" : "Dor durante a sessão", sd(d.dorDurante)]);
  }
  if (d.progressaoRegressao) rows.push([en ? "Progression / Regression" : "Progressão / Regressão", sd(d.progressaoRegressao)]);
  if (d.adesaoDomiciliar) rows.push([en ? "Home adherence" : "Adesão domiciliar", sd(d.adesaoDomiciliar)]);
  if (d.funcaoAvd) rows.push([en ? "Function / ADL / Work" : "Função / AVD / Trabalho", sd(d.funcaoAvd)]);
  if (d.sono) rows.push([en ? "Sleep" : "Sono", sd(d.sono)]);
  if (d.faseAtual) rows.push([en ? "Current phase" : "Fase atual", sd(d.faseAtual)]);
  if (d.frequenciaDuracaoPresenca) rows.push([en ? "Frequency / Duration / Attendance" : "Frequência / Duração / Presença", sd(d.frequenciaDuracaoPresenca)]);
  if (d.manualTecnicaGrauDose) rows.push([en ? "Manual therapy (technique/grade/dose)" : "Terapia manual (técnica/grau/dose)", sd(d.manualTecnicaGrauDose)]);
  if (d.eletroTermoParametros) rows.push([en ? "Electro / Thermotherapy parameters" : "Parâmetros Eletro/Termoterapia", sd(d.eletroTermoParametros)]);
  if (d.programaDomiciliarDetalhado) rows.push([en ? "Home program (freq./dose)" : "Programa domiciliar (freq./dose)", sd(d.programaDomiciliarDetalhado)]);
  if (d.criteriosAvancoAltaEncaminhamento) rows.push([en ? "Progression / Discharge / Referral criteria" : "Critérios de avanço / alta / encaminhamento", sd(d.criteriosAvancoAltaEncaminhamento)]);
  if (d.redFlagsItemizados) rows.push([en ? "Itemized red flags" : "Red flags itemizados", sd(d.redFlagsItemizados)]);

  const scales = (Array.isArray(log.sessionScales) && log.sessionScales.length > 0)
    ? log.sessionScales
    : (log.escalaData ? [log.escalaData] : []);
  if (scales.length) {
    rows.push([
      en ? "Scales" : "Escalas",
      scales.map(s => {
        const cls = resolveScaleInterpretation(s, language);
        return `${s.shortName || s.scaleName || s.scale || ""}: ${formatScaleScore(s)}${cls ? ` (${cls})` : ""}`;
      }).join(" · "),
    ]);
  }
  const vitals = [];
  if (log.pa) vitals.push(`${en ? "BP" : "PA"} ${log.pa}`);
  if (log.heartRate) vitals.push(`${en ? "HR" : "FC"} ${log.heartRate} bpm`);
  if (log.spo2) vitals.push(`SpO₂ ${log.spo2}%`);
  if (vitals.length) rows.push([en ? "Vital signs" : "Sinais vitais", vitals.join(" · ")]);
  const adms = (Array.isArray(log.adms) ? log.adms : []).filter(a => a?.value);
  if (adms.length) rows.push([en ? "Goniometry" : "Goniometria", adms.map(a => `${a.joint} ${a.movement}: ${a.value}°`).join(" · ")]);
  const mrcs = (Array.isArray(log.mrcs) ? log.mrcs : []).filter(m => m?.value);
  if (mrcs.length) rows.push([en ? "Strength (MRC)" : "Força (MRC)", mrcs.map(m => `${m.muscle}: ${m.value}/5`).join(" · ")]);
  if (log.fadiga) rows.push([en ? "Fatigue" : "Fadiga", `${log.fadiga}/10`]);
  if (log.tonusHoje) rows.push([en ? "Tone" : "Tônus", en ? translateClinicalTerm(log.tonusHoje, language) : log.tonusHoje]);
  if (log.toleranciaOrtostatica) rows.push([en ? "Orthostatic tolerance" : "Tolerância ortostática", log.toleranciaOrtostatica]);
  if (log.queixaDia) rows.push([en ? "Daily complaint" : "Queixa do dia", sanitizeGlasgowInText(log.queixaDia, gcsScore)]);
  const fadigaCentral = (Array.isArray(log.fadigaCentral) ? log.fadigaCentral : []).filter(f => f && f !== "Nenhum");
  if (fadigaCentral.length) rows.push([en ? "Central fatigue" : "Fadiga central", fadigaCentral.join(", ")]);
  if (log.masSession && Object.values(log.masSession).some(v => v)) {
    const masTotal = Object.values(log.masSession).filter(v => v).reduce((a, b) => a + Number(b), 0);
    rows.push([en ? "MAS (spasticity)" : "MAS (espasticidade)", String(masTotal)]);
  }

  const reassessmentRows = buildModuleReassessmentSummary(moduleId || log.moduleId || "ortopedica", { ...log, reassessment: d.reassessment || log.reassessment }, baselineAssessment, previousLog);
  if (reassessmentRows.length) {
    rows.push([
      en ? "Reassessment (Delta)" : "Reavaliação (Delta)",
      reassessmentRows.map((rr) => `${rr.label}: ${rr.value}${rr.deltaVsBaseline ? ` (Δ basal: ${rr.deltaVsBaseline})` : ""}${rr.deltaVsPrevious ? ` · (Δ ant.: ${rr.deltaVsPrevious})` : ""}`).join(" · "),
    ]);
  }
  if (d.reassessment?.neuroRedFlags) rows.push([en ? "Safety / Red Flags" : "Segurança / Red Flags", sd(d.reassessment.neuroRedFlags)]);
  if (d.educacaoIntercorrencias) rows.push([en ? "Education & Events" : "Orientações e Intercorrências", sd(d.educacaoIntercorrencias)]);
  if (log.evolucao) rows.push([en ? "Progress" : "Evolução", sd(sanitizeGlasgowInText(log.evolucao, gcsScore))]);
  if (d.proximosPassos) rows.push([en ? "Next steps & Criteria" : "Próximos passos e Critérios", sd(d.proximosPassos)]);
  if (log.metas) rows.push([en ? "Next session goal" : "Meta próxima sessão", sd(sanitizeGlasgowInText(log.metas, gcsScore))]);
  if (d.proximaReavaliacao) rows.push([en ? "Next reassessment" : "Próxima reavaliação", sd(d.proximaReavaliacao)]);
  return rows;
}

function evaColorHex(v) {
  const n = Number(v);
  if (Number.isNaN(n)) return "#64748b";
  return n <= 3 ? "#22c55e" : n <= 6 ? "#eab308" : "#ef4444";
}

export function sortLogsChronological(logs = []) {
  const deduped = deduplicateLogsForDisplay(Array.isArray(logs) ? logs : []);
  return [...deduped].sort((a, b) => {
    const ta = String(a?.recordedAt || a?.data || a?.date || "");
    const tb = String(b?.recordedAt || b?.data || b?.date || "");
    return ta.localeCompare(tb);
  });
}

export function buildExecutiveSummaryAndNextSteps({
  queixa = "",
  objTrat = [],
  logs = [],
  evaMov = null,
  language = "pt-BR",
  gcsScore = null,
} = {}) {
  const en = isEnglishLang(language);
  const cleanStr = (v) => cleanMarkdownAndLatex(stripInternalAiMarkersFromClinicalOutput(sanitizeGlasgowInText(String(v || "").trim(), gcsScore)));
  const ordered = sortLogsChronological(logs);
  const lastLog = ordered.length > 0 ? ordered[ordered.length - 1] : null;
  const objText = Array.isArray(objTrat) && objTrat.length > 0
    ? objTrat.map((o) => translateClinicalTerm(o, language)).filter(Boolean).join(", ")
    : (lastLog?.metas ? cleanStr(lastLog.metas) : "");

  const summaryItems = [];
  if (cleanStr(queixa)) summaryItems.push([en ? "Chief Complaint" : "Queixa principal", cleanStr(queixa)]);
  if (objText) summaryItems.push([en ? "Treatment Goal" : "Objetivo", objText]);
  summaryItems.push([en ? "Sessions" : "Sessões registradas", sessaoLabel(ordered.length, language)]);

  if (lastLog) {
    const statusParts = [];
    if (lastLog.resposta) statusParts.push(translateClinicalTerm(lastLog.resposta, language));
    if (lastLog.eva !== null && lastLog.eva !== undefined && lastLog.eva !== "") {
      statusParts.push(`${en ? "VAS/NPRS" : "EVA"} ${formatEva(lastLog.eva)}`);
    }
    if (evaMov !== null && evaMov !== undefined && evaMov !== "" && lastLog.eva !== null && lastLog.eva !== undefined && lastLog.eva !== "") {
      const diff = Number(lastLog.eva) - Number(evaMov);
      if (Number.isFinite(diff) && diff !== 0) {
        statusParts.push(en ? `(delta ${diff > 0 ? "+" : ""}${diff})` : `(variação ${diff > 0 ? "+" : ""}${diff} vs inicial)`);
      }
    }
    if (statusParts.length > 0) {
      summaryItems.push([en ? "Current Status" : "Estado atual", statusParts.join(" · ")]);
    }
  } else if (evaMov !== null && evaMov !== undefined && evaMov !== "") {
    summaryItems.push([en ? "Baseline Pain" : "Dor inicial (EVA mov.)", formatEvaWithLabel(evaMov, language)]);
  }

  const nextStepsItems = [];
  if (lastLog) {
    const sd = lastLog.structuredDetails || {};
    if (cleanStr(sd.proximosPassos)) nextStepsItems.push([en ? "Next Steps" : "Próximos passos", cleanStr(sd.proximosPassos)]);
    if (cleanStr(sd.criteriosAvancoAltaEncaminhamento)) nextStepsItems.push([en ? "Progression / Discharge Criteria" : "Critérios de avanço / alta", cleanStr(sd.criteriosAvancoAltaEncaminhamento)]);
    if (cleanStr(sd.educacaoOrientacoes)) nextStepsItems.push([en ? "Home Guidance" : "Orientações domiciliares", cleanStr(sd.educacaoOrientacoes)]);
    if (cleanStr(sd.programaDomiciliar)) nextStepsItems.push([en ? "Home Program" : "Programa domiciliar", cleanStr(sd.programaDomiciliar)]);
    if (cleanStr(sd.proximaReavaliacao)) nextStepsItems.push([en ? "Next Reassessment" : "Próxima reavaliação", cleanStr(sd.proximaReavaliacao)]);
    if (cleanStr(lastLog.metas)) nextStepsItems.push([en ? "Next Session Goal" : "Meta da próxima sessão", cleanStr(lastLog.metas)]);
  }

  return { orderedLogs: ordered, summaryItems, nextStepsItems };
}

export function buildModuleReportHTML({
  moduleLabel = "Clínico",
  moduleId = null,
  patientName = "—",
  patient = null,
  professional = null,
  clinicalData = null,
  assessment = null,
  scales = [],
  cifList = [],
  pain = {},
  logs = [],
  redFlags = [],
  photos = null,
  aiRes = "",
  generatedAt = new Date(),
  language = "pt-BR",
  gcsScore = null,
} = {}) {
  const en = isEnglishLang(language);
  const locale = en ? "en-US" : "pt-BR";
  const disclaimer = en ? AI_CLINICAL_DISCLAIMER_EN : AI_CLINICAL_DISCLAIMER_PT;
  const safePain = pain || {};
  const safeLogs = sortLogsChronological(Array.isArray(logs) ? logs : []);
  const safeFlags = Array.isArray(redFlags) ? redFlags.filter(Boolean) : [];
  const safeScales = Array.isArray(scales) ? scales.filter(Boolean) : [];
  const safeCif = Array.isArray(cifList) ? cifList.filter(Boolean) : [];
  const resolvedGcs = gcsScore != null
    ? gcsScore
    : (() => {
        const gcsEntry = safeScales.find(s => s?.scale === "gcs" || s?.shortName === "GCS" || /glasgow/i.test(s?.name || s?.scaleName || ""));
        return gcsEntry ? (gcsEntry.score ?? gcsEntry.raw ?? null) : null;
      })();
  const validAiRaw = sanitizeGlasgowInText(stripContingencyLines(aiRes), resolvedGcs);
  const validAiHtml = validAiRaw ? renderClinicalAiToHtml(validAiRaw) : "";
  const pt = patient || {};
  const prof = professional || {};
  const cd = clinicalData || {};
  const { summaryItems, nextStepsItems } = buildExecutiveSummaryAndNextSteps({
    queixa: cd.queixa || "",
    objTrat: cd.objTrat || [],
    logs: safeLogs,
    evaMov: safePain.evaMov,
    language,
    gcsScore: resolvedGcs,
  });

  const summaryHtml = summaryItems.length > 0
    ? `<div class="report-block" style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px 14px">
        <h2 style="margin-top:0;border-bottom-color:#bbf7d0">${en ? "Executive Summary" : "Resumo Executivo"}</h2>
        <div class="meta-grid">
          ${summaryItems.map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(safeText(v))}</div>`).join("")}
        </div>
      </div>`
    : "";

  const nextStepsHtml = nextStepsItems.length > 0
    ? `<div class="report-block">
        <h2>${en ? "Next Steps & Criteria" : "Próximos Passos e Critérios"}</h2>
        ${nextStepsItems.map(([k, v]) => `<p><strong>${escapeHtml(k)}:</strong> ${escapeHtml(safeText(v))}</p>`).join("")}
      </div>`
    : "";

  const logsHtml = safeLogs.length > 0
    ? safeLogs.map((l, i) => {
        const evaLabel = formatEva(l?.eva);
        const color = evaColorHex(l?.eva);
        const dateStr = formatDateBR(l?.data || l?.date, language);
        const recordedAtLabel = l?.recordedAt && !Number.isNaN(new Date(l.recordedAt).getTime())
          ? new Date(l.recordedAt).toLocaleString(locale)
          : null;
        const authorLabel = l?.recordedBy?.nome
          ? `${l.recordedBy.nome}${l.recordedBy.crefito ? ` (${l.recordedBy.crefito})` : ""}`
          : null;
        const prevLog = i > 0 ? safeLogs[i - 1] : null;
        const fieldRows = buildSessionFieldRows(l, language, resolvedGcs, moduleId, assessment || cd, prevLog);
        return `
        <div class="report-block" style="border-left:3px solid ${color};padding-left:12px;margin-bottom:12px">
          <p><strong>${en ? "Session" : "Sessão"} ${i + 1}</strong> — ${escapeHtml(dateStr)} — ${en ? "VAS/NPRS" : "EVA"} <strong style="color:${color}">${escapeHtml(evaLabel)}</strong></p>
          ${(recordedAtLabel || authorLabel) ? `<p style="font-size:10.5px;color:#64748b">${en ? "Electronic record" : "Registro eletrônico"}: ${recordedAtLabel ? escapeHtml(recordedAtLabel) : "—"}${authorLabel ? ` · ${escapeHtml(authorLabel)}` : ""}</p>` : ""}
          ${fieldRows.map(([k, v]) => `<p style="margin:3px 0"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(safeText(v))}</p>`).join("")}
        </div>`;
      }).join("")
    : `<p>${en ? "No sessions recorded." : "Nenhuma sessão registrada."}</p>`;

  const imcValue = imcFromPatient(pt, language);
  const patientDetails = [
    [en ? "Name" : "Nome", safeText(pt.nome || patientName)],
    pt.dataNasc ? [en ? "Date of Birth" : "Nascimento", formatDateBR(pt.dataNasc, language)] : null,
    pt.sexo ? [en ? "Sex" : "Sexo", safeText(translateClinicalTerm(pt.sexo, language))] : null,
    pt.profissao ? [en ? "Occupation" : "Profissão", safeText(translateClinicalTerm(pt.profissao, language))] : null,
    pt.convenio ? [en ? "Insurance" : "Convênio", safeText(pt.convenio)] : null,
    pt.peso ? [en ? "Weight" : "Peso", `${safeText(formatDecimalBR(pt.peso, 1, language))} kg`] : null,
    pt.altura ? [en ? "Height" : "Altura", `${safeText(formatEnNumericText(pt.altura, language))} cm`] : null,
    imcValue ? [en ? "BMI" : "IMC", imcValue] : null,
  ].filter(Boolean);

  const patientHtml = `
    <div class="report-block">
      <h2>${en ? "Patient Information" : "Dados do Paciente"}</h2>
      <div class="meta-grid">
        ${patientDetails.map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join("")}
      </div>
    </div>`;

  const cleanTextField = (val) => formatEnNumericText(sanitizeGlasgowInText(val, resolvedGcs), language);
  const trField = (val) => cleanTextField(translateClinicalTerm(val, language));
  const anamneseItems = [
    cd.queixa ? `<p><strong>${en ? "Chief Complaint" : "Queixa Principal"}:</strong> ${escapeHtml(cleanTextField(cd.queixa))}</p>` : "",
    cd.hda ? `<p><strong>${en ? "History of Present Illness (HPI)" : "História da Doença Atual (HDA)"}:</strong> ${escapeHtml(cleanTextField(cd.hda))}</p>` : "",
    cd.diagnosticoMedico ? `<p><strong>${en ? "Medical Diagnosis" : "Diagnóstico Médico"}:</strong> ${escapeHtml(cleanTextField(cd.diagnosticoMedico))}</p>` : "",
    cd.diagnosticoCinesio ? `<p><strong>${en ? "Physical Therapy Diagnosis" : "Diagnóstico Cinesioterapêutico (DCT)"}:</strong> ${escapeHtml(cleanTextField(cd.diagnosticoCinesio))}</p>` : "",
    cd.tempoLesao ? `<p><strong>${en ? "Injury Duration" : "Tempo de Lesão"}:</strong> ${escapeHtml(cd.tempoLesao)}</p>` : "",
    cd.ladoAfetado ? `<p><strong>${en ? "Affected Side" : "Lado Afetado"}:</strong> ${escapeHtml(translateClinicalTerm(cd.ladoAfetado, language))}</p>` : "",
  ].filter(Boolean).join("");

  const anamneseHtml = anamneseItems
    ? `<div class="report-block"><h2>${en ? "Anamnesis & Clinical History" : "Anamnese e História Clínica"}</h2>${anamneseItems}</div>`
    : "";

  const examTableRows = [
    cd.tono ? [en ? "Muscle Tone" : "Tônus", translateClinicalTerm(cd.tono, language)] : null,
    cd.marchaIndependente ? [en ? "Gait Independence" : "Independência na Marcha", translateClinicalTerm(cd.marchaIndependente, language)] : null,
    Array.isArray(cd.tipoMarcha) && cd.tipoMarcha.length ? [en ? "Gait Pattern" : "Padrão de Marcha", safeList(cd.tipoMarcha)] : (typeof cd.marcha === "string" && cd.marcha ? [en ? "Gait Pattern" : "Padrão de Marcha", cd.marcha] : null),
    Array.isArray(cd.orteses) && cd.orteses.length ? [en ? "Orthoses / Devices" : "Órteses / Dispositivos", safeList(cd.orteses)] : null,
    Array.isArray(cd.postura) && cd.postura.length ? [en ? "Posture" : "Postura", safeList(cd.postura)] : null,
    Array.isArray(cd.coordenacao) && cd.coordenacao.length ? [en ? "Coordination" : "Coordenação", safeList(cd.coordenacao)] : null,
    cd.edema ? [en ? "Edema" : "Edema", cd.edema] : null,
    cd.palpacao ? [en ? "Palpation" : "Palpação", cd.palpacao] : null,
    cd.sensib ? [en ? "Sensibility" : "Sensibilidade", cd.sensib] : null,
    cd.reflexos ? [en ? "Reflexes" : "Reflexos", cd.reflexos] : null,
    Array.isArray(cd.forcaRows) && cd.forcaRows.some(r => r?.value)
      ? [en ? "Muscle Strength (MRC)" : "Força Muscular (MRC)", cd.forcaRows.filter(r => r?.value).map(r => `${r.muscle || (en ? "Muscle" : "Músculo")}: ${r.value}/5`).join(" · ")]
      : null,
    Array.isArray(cd.gonioRows) && cd.gonioRows.some(g => g?.value)
      ? [en ? "Goniometry (ROM)" : "Goniometria", cd.gonioRows.filter(g => g?.value).map(g => `${g.joint || ""} ${g.movement || ""}: ${g.value}°`).join(" · ")]
      : null,
    cd.obs ? [en ? "Clinical Notes" : "Observações Clínicas", cleanTextField(cd.obs)] : null,
  ].filter(Boolean);

  const specialTestRows = extractSpecialTestsRows(cd.tests, language);

  const examFindingsHtml = Array.isArray(cd.examFindings) && cd.examFindings.length > 0
    ? `<div class="report-block"><h2>${en ? "Vital Signs & Measurements" : "Sinais Vitais e Medidas"}</h2><table><tbody>${cd.examFindings.map(([k, v]) => `<tr><td><strong>${escapeHtml(translateClinicalTerm(k, language))}</strong></td><td>${escapeHtml(safeText(trField(v)))}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const gasometriaHtml = Array.isArray(cd.gasometria) && cd.gasometria.length > 0
    ? `<div class="report-block"><h2>${en ? "Arterial Blood Gas" : "Gasometria"}</h2><table><tbody>${cd.gasometria.map(([k, v]) => `<tr><td><strong>${escapeHtml(translateClinicalTerm(k, language))}</strong></td><td>${escapeHtml(safeText(trField(v)))}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const ventilacaoHtml = Array.isArray(cd.ventilacao) && cd.ventilacao.length > 0
    ? `<div class="report-block"><h2>${en ? "Mechanical Ventilation" : "Ventilação Mecânica"}</h2><table><tbody>${cd.ventilacao.map(([k, v]) => `<tr><td><strong>${escapeHtml(translateClinicalTerm(k, language))}</strong></td><td>${escapeHtml(safeText(trField(v)))}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const examHtml = (examTableRows.length > 0 || specialTestRows.length > 0)
    ? `<div class="report-block">
        <h2>${en ? "Physical Exam & Special Tests" : "Exame Físico e Testes Especiais"}</h2>
        ${examTableRows.length > 0 ? `<table><thead><tr><th>${en ? "Parameter" : "Parâmetro"}</th><th>${en ? "Clinical Finding" : "Achado Clínico"}</th></tr></thead><tbody>${examTableRows.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(safeText(v))}</td></tr>`).join("")}</tbody></table>` : ""}
        ${specialTestRows.length > 0 ? `<table style="margin-top:10px"><thead><tr><th>${en ? "Special Test" : "Teste Especial"}</th><th>${en ? "Result" : "Resultado"}</th></tr></thead><tbody>${specialTestRows.map(t => {
          const color = /positivo|positive/i.test(t.result) ? "#dc2626" : (/negativo|negative/i.test(t.result) ? "#16a34a" : "#64748b");
          return `<tr><td><strong>${escapeHtml(t.name)}</strong></td><td style="color:${color};font-weight:700">${escapeHtml(t.result)}</td></tr>`;
        }).join("")}</tbody></table>` : ""}
      </div>`
    : "";

  const scalesHtml = safeScales.length > 0
    ? `<div class="report-block">
        <h2>${en ? "Applied Clinical Scales" : "Escalas Clínicas Aplicadas"}</h2>
        <table>
          <thead><tr><th>${en ? "Scale" : "Escala"}</th><th>${en ? "Score" : "Pontuação"}</th><th>${en ? "Classification / Interpretation" : "Classificação / Interpretação"}</th></tr></thead>
          <tbody>
            ${safeScales.map((s) => {
              const scoreText = formatScaleScore(s);
              const cls = resolveScaleInterpretation(s, language);
              return `<tr><td><strong>${escapeHtml(safeText(s.name || s.scaleName || s.shortName))}</strong></td><td>${escapeHtml(scoreText)}</td><td>${escapeHtml(safeText(cls))}</td></tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`
    : "";

  const cifGroups = groupCifByDomain(safeCif, { maxTotal: 10 });
  const cifHtml = cifGroups.length > 0
    ? `<div class="report-block">
        <h2>${en ? "ICF Classification (WHO)" : "Classificação CIF (OMS / COFFITO)"}</h2>
        <div class="cif-grid">
          ${cifGroups.map((group) => `
            <div class="cif-domain">
              <h4>${escapeHtml(translateCifHeading(group.heading, language))}</h4>
              <ul>
                ${group.items.map(c => `<li><strong>${escapeHtml(safeText(c.formatted || `${c.code}.${c.qualifier}`))}</strong> — ${escapeHtml(safeText(c.label || c.desc))}</li>`).join("")}
              </ul>
            </div>`).join("")}
        </div>
      </div>`
    : "";

  const profName = safeText(prof.nome, en ? "Responsible Physical Therapist" : "Fisioterapeuta Responsável");
  const profCrefito = prof.crefito
    ? ` · ${escapeHtml(prof.crefito)}`
    : (en ? " · License not provided — fill in professional profile" : " · CREFITO não informado — preencher no perfil profissional (Resolução COFFITO nº 414/2012)");
  const painLocations = (safePain.localDor || []).map((loc) => translateClinicalTerm(loc, language));

  return `<!DOCTYPE html><html lang="${en ? "en" : "pt-BR"}"><head><meta charset="UTF-8"><title>${en ? "SASYRA Report" : "Relatório SASYRA"} — ${escapeHtml(safeText(moduleLabel))}</title>
<style>
@page { margin: 15mm; }
body{font-family:Inter,'Segoe UI',sans-serif;padding:32px;color:#0f172a;line-height:1.65;font-size:13px;max-width:860px;margin:0 auto;background:#fff}
pre{white-space:pre-wrap;margin:0;font-family:inherit}hr{margin:16px 0;border:none;border-top:1px solid #e2e8f0}
h1{color:#0e141b;font-size:20px;margin:0}h2{color:#0f6e56;font-size:13px;text-transform:uppercase;letter-spacing:.06em;margin:18px 0 8px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
p{margin:4px 0;text-align:justify;hyphens:auto}
.tag{display:inline-block;background:#f0fdf4;color:#166534;padding:2px 10px;border-radius:6px;font-size:12px;hyphens:none;text-align:left}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px 14px;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
th,td{text-align:left;padding:7px 9px;border-bottom:1px solid #e2e8f0;vertical-align:top}
th{background:#f8fafc;color:#475569;font-weight:700}
ul{margin:4px 0 0 18px;padding:0;font-size:12px}
.cif-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}
.cif-domain{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;break-inside:avoid;page-break-inside:avoid}
.cif-domain h4{margin:0 0 4px;font-size:11px;font-weight:800;color:#0f6e56;text-transform:uppercase;letter-spacing:.03em}
.cif-domain ul{margin:0 0 0 15px;font-size:11.5px}
.report-block{break-inside:avoid;page-break-inside:avoid;margin-bottom:14px}
.ai-editorial{background:#f8fafc;padding:14px 16px;border-radius:8px;font-size:12px;border:1px solid #e2e8f0;line-height:1.65}
.ai-editorial h3{color:#0f6e56;font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;margin:12px 0 5px}
.ai-editorial h3:first-child{margin-top:0}
.ai-editorial h4{color:#0f172a;font-size:12px;font-weight:700;margin:9px 0 4px}
.ai-editorial p{margin:4px 0;color:#1e293b}
.ai-editorial ul{margin:4px 0 6px 18px;padding:0}
.ai-editorial li{margin:2px 0;color:#1e293b}
.ai-disclaimer{margin-top:10px;padding:8px 10px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:11px;color:#92400e;line-height:1.5}
@media print{body{padding:0}.no-print{display:none!important}}
</style></head><body>
<div class="report-block" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:2px solid #0F766E;padding-bottom:12px;margin-bottom:16px">
  <div>${getSasyraLogoPrintSvg(language)}</div>
  <div style="text-align:right;font-size:12px;color:#475569">
    <div style="font-size:14px;font-weight:800;color:#0F766E;text-transform:uppercase;letter-spacing:.04em">${en ? "Clinical Report" : "Relatório Clínico"} — ${escapeHtml(safeText(moduleLabel, en ? "Physical Therapy" : "Fisioterapia"))}</div>
    <div><strong>${en ? "Physical Therapist" : "Fisioterapeuta"}:</strong> ${escapeHtml(profName)}${profCrefito}</div>
    <div><strong>${en ? "Date" : "Data"}:</strong> ${escapeHtml(generatedAt.toLocaleDateString(locale))}</div>
  </div>
</div>
${summaryHtml}
${patientHtml}
${anamneseHtml}
<div class="report-block">
  <h2>${en ? "Pain Assessment (VAS/NPRS)" : "Avaliação da Dor (EVA)"}</h2>
  <p><strong>${en ? "Movement Pain" : "EVA Movimento"}:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaMov)}18;color:${evaColorHex(safePain.evaMov)};font-weight:700">${escapeHtml(formatEvaWithLabel(safePain.evaMov, language))}</span>
  &nbsp; <strong>${en ? "Rest Pain" : "EVA Repouso"}:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaRep)}18;color:${evaColorHex(safePain.evaRep)};font-weight:700">${escapeHtml(formatEvaWithLabel(safePain.evaRep, language))}</span>${safePain.evaNoturna !== null && safePain.evaNoturna !== undefined && safePain.evaNoturna !== "" ? `&nbsp; <strong>${en ? "Nocturnal Pain" : "EVA Noturna"}:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaNoturna)}18;color:${evaColorHex(safePain.evaNoturna)};font-weight:700">${escapeHtml(formatEvaWithLabel(safePain.evaNoturna, language))}</span>` : ""}</p>
  ${painLocations.length ? `<p><strong>${en ? "Location (body map)" : "Localização (mapa de dor)"}:</strong> ${escapeHtml(safeList(painLocations))}</p>` : ""}
  ${(safePain.caraterDor || []).length ? `<p><strong>${en ? "Pain Quality" : "Caráter"}:</strong> ${escapeHtml(safeList(safePain.caraterDor))}</p>` : ""}
  ${(safePain.melhora || []).length ? `<p><strong>${en ? "Relieving Factors" : "Melhora com"}:</strong> ${escapeHtml(safeList(safePain.melhora))}</p>` : ""}
  ${(safePain.piora || []).length ? `<p><strong>${en ? "Aggravating Factors" : "Piora com"}:</strong> ${escapeHtml(safeList(safePain.piora))}</p>` : ""}
</div>
${examFindingsHtml}
${gasometriaHtml}
${ventilacaoHtml}
${examHtml}
${scalesHtml}
${cifHtml}
${safeFlags.length > 0 ? `<div class="report-block">
  <h2>${en ? "Warning Signs (Red Flags)" : "Sinais de Alerta (Red Flags)"}</h2>
  <p>${escapeHtml(safeFlags.join(" • "))}</p>
</div>` : ""}
${safeLogs.length > 0 ? `<div class="report-block">
  <h2>${en ? "Session Progress" : "Evolução por Sessão"} (${safeLogs.length})</h2>
  ${logsHtml}
</div>` : ""}
${nextStepsHtml}
${(photos?.includeInReport && photos?.consentSigned && ((photos.beforePhotos?.length || 0) > 0 || (photos.afterPhotos?.length || 0) > 0)) ? `
<div class="report-block">
  <h2>${en ? "Clinical Photo Comparison (Before / After)" : "Comparativo Fotográfico Clínico (Antes / Depois)"}</h2>
  <div style="font-size:11px;color:#475569;margin-bottom:8px">${en ? "Signed consent" : "Consentimento assinado"}: ${escapeHtml(safeText(photos.consentSigner || pt.nome))} (${escapeHtml(formatDateBR(photos.consentDate, language))})</div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
    <div>
      <strong style="font-size:11px">${en ? "Before" : "Antes"}</strong>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">
        ${(photos.beforePhotos || []).map((p) => `<img src="${escapeHtml(p.dataUrl)}" alt="Antes" style="width:120px;height:96px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1" />`).join("")}
      </div>
    </div>
    <div>
      <strong style="font-size:11px">${en ? "After" : "Depois"}</strong>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">
        ${(photos.afterPhotos || []).map((p) => `<img src="${escapeHtml(p.dataUrl)}" alt="Depois" style="width:120px;height:96px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1" />`).join("")}
      </div>
    </div>
  </div>
</div>` : ""}
<hr/><p class="report-block" style="text-align:center;color:#64748b;font-size:11px">
<strong>${escapeHtml(profName)}</strong>${profCrefito} · ${en ? `SASYRA — Health Assistance and Analysis in ${escapeHtml(safeText(moduleLabel, "Health"))}` : `SASYRA — Sistema de Assistência e Análise em ${escapeHtml(safeText(moduleLabel, "Saúde"))}`}<br/>
${en ? "Generated on" : "Documento gerado em"} ${escapeHtml(generatedAt.toLocaleString(locale))}
</p></body></html>`;
}

export function buildIntegratedMultispecialtyReportHTML(unifiedRecord, professional = {}, generatedAt = new Date()) {
  const pt = unifiedRecord?.patient || {};
  const specs = unifiedRecord?.specialties || [];
  const conditions = unifiedRecord?.conditions || [];
  const flags = unifiedRecord?.activeRedFlags || [];
  const timeline = unifiedRecord?.timeline || [];

  const specsHtml = specs.length > 0
    ? specs.map(s => `
      <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:10px">
        <div style="font-weight:800;color:#0f6e56;font-size:14px">${escapeHtml(safeText(s.title))}</div>
        <div style="font-size:12px;color:#475569;margin-top:4px">
          <strong>Queixa:</strong> ${escapeHtml(safeText(s.assessment?.queixa))} &nbsp;|&nbsp;
          <strong>EVA Mov:</strong> ${escapeHtml(formatEvaWithLabel(s.evaMov, "pt-BR"))} ·
          <strong>Sessões:</strong> ${s.logs?.length || 0}
        </div>
        ${s.redFlags?.length ? `<div style="font-size:12px;color:#be123c;margin-top:4px"><strong>Red Flags:</strong> ${escapeHtml(s.redFlags.join(", "))}</div>` : ""}
      </div>`).join("")
    : "<p>Nenhuma especialidade com registros.</p>";

  const timelineHtml = timeline.slice(0, 15).map(ev => `
    <tr>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(safeText(ev.date))}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(safeText(ev.moduleTitle || ev.moduleId))}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(safeText(ev.summary))}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(formatEva(ev.eva))}</td>
    </tr>`).join("");

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório Integrado Multiespecialidade — SASYRA</title>
<style>body{font-family:Inter,sans-serif;padding:40px;color:#1a202c;line-height:1.65;font-size:13px;max-width:860px;margin:0 auto}
h1{font-size:20px;color:#0f6e56;border-bottom:3px solid #0f6e56;padding-bottom:10px}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#0f6e56;margin-top:22px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:12px}th{text-align:left;background:#f8fafc;padding:6px 8px;color:#64748b}
</style></head><body>
<div style="margin-bottom:14px;padding-bottom:12px;border-bottom:2px solid #0F766E">${SASYRA_LOGO_PRINT_SVG}</div>
<h1>RELATÓRIO INTEGRADO MULTIESPECIALIDADE — SASYRA</h1>
<p><strong>Paciente:</strong> ${escapeHtml(safeText(pt.nome))} | <strong>Sexo:</strong> ${escapeHtml(safeText(pt.sexo))} | <strong>Nasc.:</strong> ${escapeHtml(safeText(pt.dataNasc))}<br/>
<strong>Profissional:</strong> ${escapeHtml(safeText(professional?.nome, "Fisioterapeuta Responsável"))}${professional?.crefito ? ` · CREFITO ${escapeHtml(professional.crefito)}` : ""} | <strong>Data:</strong> ${escapeHtml(generatedAt.toLocaleDateString("pt-BR"))}</p>
<h2>Indicadores Consolidados</h2>
<p><strong>Especialidades ativas:</strong> ${unifiedRecord?.metrics?.totalModules || 0} | <strong>Sessões totais:</strong> ${unifiedRecord?.metrics?.totalSessions || 0} | <strong>Média EVA:</strong> ${escapeHtml(formatEva(unifiedRecord?.metrics?.avgEvaMov))} | <strong>Red Flags:</strong> ${flags.length}</p>
${conditions.length > 0 ? `<h2>Condições e Comorbidades</h2><p>${escapeHtml(conditions.map(c => `${c.label} (${c.sourceTitle})`).join(" · "))}</p>` : ""}
${flags.length > 0 ? `<h2 style="color:#be123c">Alertas de Segurança (Red Flags)</h2><p style="color:#be123c">${escapeHtml(flags.map(f => `${f.flag} [${f.sourceTitle}]`).join(" · "))}</p>` : ""}
<h2>Registros por Especialidade</h2>
${specsHtml}
${timeline.length > 0 ? `<h2>Linha do Tempo Unificada</h2><table><thead><tr><th>Data</th><th>Especialidade</th><th>Evento / Evolução</th><th>EVA</th></tr></thead><tbody>${timelineHtml}</tbody></table>` : ""}
<p style="margin-top:32px;text-align:center;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:12px">SASYRA — Prontuário Central Multiespecialidade · ${escapeHtml(generatedAt.toLocaleString("pt-BR"))}</p>
</body></html>`;
}

export function buildReferralSummary(unifiedRecord, targetSpecialty = "Equipe Médica / Multidisciplinar") {
  const pt = unifiedRecord?.patient || {};
  const conditions = (unifiedRecord?.conditions || []).map(c => `${c.label} (${c.sourceTitle})`);
  const flags = (unifiedRecord?.activeRedFlags || []).map(f => `${f.flag} [${f.sourceTitle}]`);
  const specs = (unifiedRecord?.specialties || []).map(s => `${s.title}: ${sessaoLabel(s.logs?.length || 0)}, EVA ${formatEva(s.evaMov)}`);

  return [
    `RESUMO CLÍNICO PARA ENCAMINHAMENTO — SASYRA`,
    `Destino: ${safeText(targetSpecialty)}`,
    `Paciente: ${safeText(pt.nome)} | Nasc.: ${safeText(pt.dataNasc)} | Sexo: ${safeText(pt.sexo)}`,
    `Especialidades acompanhadas: ${specs.length > 0 ? specs.join(" ; ") : "Sem registros"}`,
    `Condições / Achados: ${conditions.length > 0 ? conditions.join(" ; ") : "Não informado"}`,
    `Red Flags ativas: ${flags.length > 0 ? flags.join(" ; ") : "Nenhuma red flag registrada"}`,
    `Média de Dor (EVA): ${formatEva(unifiedRecord?.metrics?.avgEvaMov)}`,
    `Solicita-se avaliação e conduta complementar conforme achados descritos.`,
  ].join("\n");
}
