/**
 * Plano Estruturado Interno (versionado, vinculado a paciente, avaliação e módulo).
 * REGRA CLÍNICA: nunca inventa nem completa dado clínico ausente — campos não
 * explicitamente presentes no texto permanecem vazios ("" ou []).
 * Compatível com análises antigas somente em texto.
 */

export const STRUCTURED_PLAN_VERSION = 1;
const STORAGE_PREFIX = "sasyra_structured_plan";

function normId(v) {
  return v !== undefined && v !== null && String(v).trim() !== "" ? String(v).trim() : "";
}

function buildKey(moduleId, patientId, assessmentId = null) {
  const m = normId(moduleId);
  const p = normId(patientId);
  const a = normId(assessmentId);
  if (!m || !p) return null;
  return a ? `${STORAGE_PREFIX}:${m}:${p}:${a}` : `${STORAGE_PREFIX}:${m}:${p}`;
}

function extractExplicitDose(line = "") {
  const text = String(line || "");
  const setsMatch = text.match(/(\d+(?:\s*[-–a]\s*\d+)?)\s*(?:s[eé]ries?)/i) || text.match(/(\d+)\s*x\s*\d+/i);
  const repsMatch = text.match(/(\d+(?:\s*[-–a]\s*\d+)?)\s*(?:rep(?:eti[cç][oõ]es?)?)/i) || text.match(/\d+\s*x\s*(\d+(?:\s*[-–a]\s*\d+)?)/i);
  const loadMatch = text.match(/(\d+(?:[.,]\d+)?\s*(?:kg|g|lb|%|RM))/i);
  const timeMatch = text.match(/(\d+(?:\s*[-–a]\s*\d+)?\s*(?:min(?:utos?)?|seg(?:undos?)?|sec(?:onds?)?|s(?=\s|$|[.,;)])))/i);
  const borgMatch = text.match(/(?:Borg|RPE|PSE)\s*[:=]?\s*([0-9]+(?:\s*[-–a]\s*[0-9]+)?(?:\s*\/\s*10)?)/i);
  return {
    sets: setsMatch ? setsMatch[1].replace(/\s+/g, " ").trim() : "",
    reps: repsMatch ? repsMatch[1].replace(/\s+/g, " ").trim() : "",
    load: loadMatch ? loadMatch[1].replace(/\s+/g, " ").trim() : "",
    time: timeMatch ? timeMatch[1].replace(/\s+/g, " ").trim() : "",
    targetIntensity: borgMatch ? `Borg ${borgMatch[1].replace(/\s+/g, " ").trim()}` : "",
  };
}

export function extractStructuredPlanFromAiText(
  aiText = "",
  { patientId = null, assessmentId = null, moduleId = "ortopedica", generatedAt = null } = {}
) {
  const raw = String(aiText || "").trim();
  const plan = {
    version: STRUCTURED_PLAN_VERSION,
    patientId: normId(patientId) || null,
    assessmentId: normId(assessmentId) || null,
    moduleId: normId(moduleId) || "ortopedica",
    generatedAt: generatedAt || new Date().toISOString(),
    currentPhase: "",
    phaseDuration: "",
    sessionFrequency: "",
    sessionDuration: "",
    goals: { shortTerm: [], mediumTerm: [], longTerm: [] },
    interventions: [],
    progressionCriteria: [],
    reassessmentSchedule: "",
    homeGuidance: [],
    redFlags: [],
    referralCriteria: [],
    dischargeCriteria: [],
  };
  if (!raw) return plan;

  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let activeSection = "";
  let currentPhaseLabel = "";
  let idx = 0;

  for (const line of lines) {
    const clean = line.replace(/^#{1,6}\s*/, "").replace(/\*\*([^*\n]+)\*\*/g, "$1").trim();
    if (/resumo do caso|case summary/i.test(clean)) { activeSection = "summary"; continue; }
    if (/achados principais|key findings/i.test(clean)) { activeSection = "findings"; continue; }
    if (/alertas de seguran[cç]a|safety alerts/i.test(clean)) { activeSection = "alerts"; continue; }
    if (/evid[eê]ncia cient[ií]fica|scientific evidence/i.test(clean)) { activeSection = "evidence"; continue; }
    if (/conduta e plano de tratamento|conduct and treatment plan/i.test(clean)) { activeSection = "conduct"; continue; }
    if (/progn[oó]stico|prognosis/i.test(clean)) { activeSection = "prognosis"; continue; }
    if (/pr[oó]ximos passos|next steps|discharge/i.test(clean)) { activeSection = "next"; continue; }

    // Detecta fase explicitamente descrita
    const phaseMatch = clean.match(/^(?:[-*•]\s*)?(Fase\s*\d+[^:.\n]*|Phase\s*\d+[^:.\n]*)/i);
    if (phaseMatch) {
      currentPhaseLabel = phaseMatch[1].trim();
      if (!plan.currentPhase) plan.currentPhase = currentPhaseLabel;
      const durMatch = clean.match(/\(([^)]*(?:semana|week|dia|day|m[eê]s|month)[^)]*)\)/i);
      if (durMatch && !plan.phaseDuration) plan.phaseDuration = durMatch[1].trim();
    }

    // Frequência / duração da sessão somente se explicitamente informada
    const freqMatch = clean.match(/(\d+\s*(?:a\s*\d+)?x\s*(?:\/|\s*por\s*)semana|\d+\s*times\s*per\s*week)/i);
    if (freqMatch && !plan.sessionFrequency) plan.sessionFrequency = freqMatch[1].trim();
    const sessDurMatch = clean.match(/sess[õo]es?\s+de\s+(\d+(?:\s*[-–a]\s*\d+)?\s*min)/i);
    if (sessDurMatch && !plan.sessionDuration) plan.sessionDuration = sessDurMatch[1].trim();

    const itemText = clean.replace(/^[-*•]\s*/, "").trim();
    if (!itemText) continue;

    if (activeSection === "alerts") {
      const isGenericNote = /^(?:monitorar|acompanhar|esta an[áa]lise|n[ãa]o substitui|reavaliar|evitar sobrecarga|individualizar|manter comunica)/i.test(itemText);
      const hasClinicalFlag = /(?:dor|febre|d[eé]ficit|parestesia|perda|edema|dispneia|spo2|cianose|s[ií]ncope|instabilidade|fratura|infec|tromb|alerta|urg[eê]n|encaminh|bandeira|queda|noturna|progressiv|red flag)/i.test(itemText);
      if (/encaminh|refer/i.test(itemText)) {
        plan.referralCriteria.push(itemText);
      } else if (!isGenericNote || hasClinicalFlag) {
        plan.redFlags.push(itemText);
      }
      continue;
    }

    if (/curto prazo|short[- ]term/i.test(itemText)) {
      plan.goals.shortTerm.push(itemText);
      continue;
    }
    if (/m[eé]dio prazo|medium[- ]term/i.test(itemText)) {
      plan.goals.mediumTerm.push(itemText);
      continue;
    }
    if (/longo prazo|long[- ]term/i.test(itemText)) {
      plan.goals.longTerm.push(itemText);
      continue;
    }
    if (/crit[eé]rio.*avan[cç]|progression criteria/i.test(itemText)) {
      plan.progressionCriteria.push(itemText);
      continue;
    }
    if (/crit[eé]rio.*alta|discharge criteria/i.test(itemText)) {
      plan.dischargeCriteria.push(itemText);
      continue;
    }
    if (/reavali|reassess/i.test(itemText) && !plan.reassessmentSchedule) {
      plan.reassessmentSchedule = itemText;
    }
    if (/domicil|casa|home/i.test(itemText) && (activeSection === "conduct" || activeSection === "next")) {
      plan.homeGuidance.push(itemText);
    }

    if (activeSection === "conduct") {
      const bareLabelRe = /^(?:Condutas?|Interven[cç][õo]es?|Exerc[ií]cios?|Interventions?|Objetivos?|Metas?)\s*:?\s*$/i;
      if (bareLabelRe.test(itemText)) continue;
      const condMatch = itemText.match(/^(?:Condutas?|Interven[cç][õo]es?|Exerc[ií]cios?|Interventions?)\s*:\s*(.+)$/i);
      const rawIntervention = condMatch ? condMatch[1].trim() : itemText;
      if (
        rawIntervention &&
        !bareLabelRe.test(rawIntervention) &&
        !/^(?:Objetivo|Meta|Crit[eé]rio|S[ií]ntese padr[aã]o-ouro local|Fase\s*\d+|Phase\s*\d+|Sess[õo]es\s+\d+x)/i.test(rawIntervention)
      ) {
        const dose = extractExplicitDose(rawIntervention);
        idx += 1;
        plan.interventions.push({
          id: `plan_item_${idx}`,
          name: rawIntervention,
          phase: currentPhaseLabel || "",
          sets: dose.sets,
          reps: dose.reps,
          load: dose.load,
          time: dose.time,
          targetIntensity: dose.targetIntensity,
          progression: "",
          regression: "",
          origin: "sugerido",
        });
      }
    }
  }

  return plan;
}

export function saveStructuredPlan(plan, { storage = typeof localStorage !== "undefined" ? localStorage : null } = {}) {
  if (!plan || !storage) return null;
  const keyMain = buildKey(plan.moduleId, plan.patientId, null);
  const keySpecific = buildKey(plan.moduleId, plan.patientId, plan.assessmentId);
  const serialized = JSON.stringify(plan);
  try {
    if (keySpecific) storage.setItem(keySpecific, serialized);
    if (keyMain) storage.setItem(keyMain, serialized);
  } catch { /* ignore storage quota */ }
  return plan;
}

export function readStructuredPlan(
  moduleId,
  patientId,
  assessmentId = null,
  { storage = typeof localStorage !== "undefined" ? localStorage : null } = {}
) {
  if (!storage) return null;
  const keySpecific = buildKey(moduleId, patientId, assessmentId);
  const keyMain = buildKey(moduleId, patientId, null);
  for (const key of [keySpecific, keyMain].filter(Boolean)) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && normId(parsed.patientId) === normId(patientId) && normId(parsed.moduleId) === normId(moduleId)) {
        if (assessmentId && parsed.assessmentId && normId(parsed.assessmentId) !== normId(assessmentId)) {
          continue;
        }
        return parsed;
      }
    } catch { /* ignore */ }
  }
  return null;
}

export function buildSessionChecklistFromPlan(plan) {
  if (!plan || !Array.isArray(plan.interventions)) return [];
  const bareLabelRe = /^(?:Condutas?|Interven[cç][õo]es?|Exerc[ií]cios?|Interventions?|Objetivos?|Metas?)\s*:?\s*$/i;
  return plan.interventions
    .filter((item) => {
      const nm = String(item?.name || "").trim();
      return nm.length > 0 && !bareLabelRe.test(nm);
    })
    .map((item) => ({
    id: item.id,
    name: item.name,
    phase: item.phase || "",
    status: "pendente", // "feito" | "adaptado" | "nao_feito" | "pendente"
    reason: "",
    sets: item.sets || "",
    reps: item.reps || "",
    load: item.load || "",
    time: item.time || "",
    targetIntensity: item.targetIntensity || "",
    realizedIntensity: "",
    origin: item.origin || "sugerido", // "sugerido" | "adaptado" | "manual" (interno apenas)
  }));
}

/**
 * Remove qualquer metadado interno de origem ("sugerido"/"adaptado"/"manual")
 * antes de gerar texto de evolução ou relatório final.
 */
export function sanitizeChecklistForClinicalDocument(items = []) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it && it.name && it.status !== "pendente")
    .map((it) => ({
      name: String(it.name).trim(),
      status: it.status,
      reason: it.reason ? String(it.reason).trim() : "",
      sets: it.sets || "",
      reps: it.reps || "",
      load: it.load || "",
      time: it.time || "",
      realizedIntensity: it.realizedIntensity || "",
    }));
}
