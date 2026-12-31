import { getAllModules } from "../modules/moduleRegistry";
import {
  safeReadJSON,
  readModuleEHR,
  readCentralEvents,
  normalizeEHRModuleKey,
} from "./clinicalRecordStore";

/**
 * Prontuário Central Interoperável (Multiespecialidade).
 * Agrega o histórico completo do paciente em todas as especialidades registradas
 * sem sobrescrever ou descartar avaliações anteriores.
 *
 * FRONTEIRA ARQUITETURAL:
 * Este arquivo NÃO importa nada de AI, aiClient ou Subscription.
 * A única saída consumível pela IA é o DTO imutável `extractClinicalSnapshot`.
 */

function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  if (typeof val === "string") return val.split(",").map(s => s.trim()).filter(Boolean);
  return [];
}

function resolvePatientObject(patientOrId) {
  if (!patientOrId) return { patientId: null, patient: null };
  if (typeof patientOrId === "object") {
    const pid = patientOrId.id || patientOrId.nome || null;
    return { patientId: pid, patient: patientOrId };
  }
  const patients = safeReadJSON("sasyra_patients", []) || [];
  const found = patients.find(p => (p.id || p.nome) === patientOrId) || null;
  return {
    patientId: patientOrId,
    patient: found || { id: patientOrId, nome: String(patientOrId) },
  };
}

function toComparableIsoDate(raw) {
  if (!raw) return "";
  const s = String(raw).trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function isNonEmptyAssessment(a) {
  if (!a || typeof a !== "object") return false;
  return Boolean(
    String(a.queixa || "").trim() ||
    a.evaMov != null ||
    a.evaRep != null ||
    (Array.isArray(a.localDor) && a.localDor.length > 0) ||
    (Array.isArray(a.scales) && a.scales.length > 0) ||
    (Array.isArray(a.recommendedScales) && a.recommendedScales.length > 0) ||
    String(a.diagnosticoCinesio || "").trim() ||
    String(a.impressaoClinica || "").trim()
  );
}

function readOrthoModule(patientId, mod) {
  const allAssessments = safeReadJSON("sasyra_assessments", []) || [];
  const allLogs = safeReadJSON("sasyra_logs", []) || [];
  const seenAssess = new Set();
  const assessments = allAssessments
    .filter(a => a.patientId === patientId && isNonEmptyAssessment(a))
    .filter(a => {
      const k = a.id != null ? `id:${a.id}` : `h:${a.contentHash || a.date || ""}:${a.queixa || ""}`;
      if (seenAssess.has(k)) return false;
      seenAssess.add(k);
      return true;
    })
    .sort((a, b) => (b.id || 0) - (a.id || 0));
  const todayIso = new Date().toISOString().slice(0, 10);
  const logs = allLogs
    .filter(l => l.patientId === patientId)
    .sort((a, b) => toComparableIsoDate(b.data || b.date).localeCompare(toComparableIsoDate(a.data || a.date)));
  const realizedLogs = logs.filter(l => {
    const d = toComparableIsoDate(l.data || l.date);
    return !d || d <= todayIso;
  });

  if (assessments.length === 0 && logs.length === 0) return null;

  const latest = assessments[0] || {};
  const evaMov = latest.evaMov ?? null;
  const evaRep = latest.evaRep ?? null;
  const redFlags = toArray(latest.selectedRedFlags || latest.redFlags);
  const lastLog = realizedLogs[0] || logs[0] || null;

  return {
    moduleId: mod.id,
    title: mod.title,
    icon: mod.icon,
    color: mod.color,
    assessment: latest,
    assessments,
    general: null,
    scales: toArray(latest.recommendedScales),
    pain: {
      evaMov,
      evaRep,
      localDor: toArray(latest.localDor),
      caraterDor: toArray(latest.caraterDor),
      tempoDor: latest.tempoDor || "",
      melhora: toArray(latest.melhora),
      piora: toArray(latest.piora),
    },
    evaMov,
    evaRep,
    logs,
    redFlags,
    lastLog,
    lastUpdated: latest.date || lastLog?.data || null,
  };
}

function readSpecialtyModule(patientId, mod) {
  const prefix = mod.storagePrefix;
  const data = safeReadJSON(`${prefix}_data_${patientId}`, null);
  const general = mod.generalKey ? safeReadJSON(`${mod.generalKey}_general_${patientId}`, null) : null;
  const scales = mod.scalesKey ? safeReadJSON(`${mod.scalesKey}_scales_${patientId}`, null) : null;

  let peEntries = null;
  if (mod.id === "educacaoFisica") {
    const peAll = safeReadJSON("pe_data", null);
    if (peAll && typeof peAll === "object" && peAll[patientId]) {
      peEntries = peAll[patientId];
    }
  }

  const legacyEnhancerKey = mod.enhancerKey ? `${mod.enhancerKey}_enhancer_${patientId}` : null;
  const ehr = readModuleEHR(mod.id, patientId, legacyEnhancerKey);

  const hasEhrContent =
    (ehr.logs && ehr.logs.length > 0) ||
    (ehr.redFlags && ehr.redFlags.length > 0) ||
    (ehr.pain && (ehr.pain.evaMov > 0 || ehr.pain.evaRep > 0 || (ehr.pain.localDor || []).length > 0));

  if (!data && !general && !scales && !peEntries && !hasEhrContent) {
    return null;
  }

  const logs = [...(ehr.logs || [])].sort((a, b) => String(b.data || b.date || "").localeCompare(String(a.data || a.date || ""))
  );
  const redFlags = Array.from(new Set([
    ...toArray(ehr.redFlags),
    ...toArray(data?.selectedRedFlags || data?.redFlags),
  ]));

  const evaMov = data?.evaMov ?? (ehr.pain?.evaMov ?? ehr.pain?.eva ?? null);
  const evaRep = data?.evaRep ?? (ehr.pain?.evaRep ?? null);
  const lastLog = logs[0] || null;

  return {
    moduleId: mod.id,
    title: mod.title,
    icon: mod.icon,
    color: mod.color,
    assessment: data || peEntries || null,
    assessments: data ? [data] : [],
    general,
    scales: Array.isArray(scales) ? scales : [],
    pain: {
      evaMov,
      evaRep,
      localDor: Array.from(new Set([...toArray(data?.localDor), ...toArray(ehr.pain?.localDor), ...toArray(general?.bodyPain)])),
      caraterDor: Array.from(new Set([...toArray(ehr.pain?.caraterDor), ...toArray(general?.caraterDor)])),
      tempoDor: ehr.pain?.tempoDor || general?.tempoDor || "",
      melhora: ehr.pain?.melhora || general?.melhora || [],
      piora: ehr.pain?.piora || general?.piora || [],
    },
    evaMov,
    evaRep,
    logs,
    redFlags,
    lastLog,
    lastUpdated: data?.date || data?.data || lastLog?.data || lastLog?.date || ehr.updatedAt || null,
  };
}

function collectConditionsAndFlags(specialties) {
  const conditionMap = new Map();
  const redFlagList = [];
  const redFlagSeen = new Set();

  for (const spec of specialties) {
    const allAssessments = spec.assessments && spec.assessments.length > 0 ? spec.assessments : (spec.assessment ? [spec.assessment] : []);
    for (const a of allAssessments) {
      const candidates = [
        { type: "queixa", text: a?.queixa },
        { type: "diagnostico", text: a?.diagnosticoCinesio || a?.diagnostico || a?.impressaoClinica },
        ...toArray(a?.comorbid).map(c => ({ type: "comorbidade", text: c })),
      ];
      for (const item of candidates) {
        if (!item.text || typeof item.text !== "string") continue;
        const normalized = item.text.trim();
        if (!normalized) continue;
        const key = `${item.type}:${normalized.toLowerCase()}`;
        if (!conditionMap.has(key)) {
          conditionMap.set(key, {
            type: item.type,
            label: normalized,
            sourceModuleId: spec.moduleId,
            sourceTitle: spec.title,
            date: a?.date || a?.data || spec.lastUpdated || null,
          });
        }
      }
    }

    for (const rf of spec.redFlags || []) {
      const rfKey = `${spec.moduleId}:${rf}`;
      if (redFlagSeen.has(rfKey)) continue;
      redFlagSeen.add(rfKey);
      redFlagList.push({
        flag: rf,
        sourceModuleId: spec.moduleId,
        sourceTitle: spec.title,
      });
    }
  }

  return {
    conditions: Array.from(conditionMap.values()),
    activeRedFlags: redFlagList,
  };
}

function buildTimeline(specialties, centralEvents) {
  const events = [];
  const seenIds = new Set();
  const seenDedup = new Set();

  const titleByModuleId = {};
  for (const spec of specialties) titleByModuleId[spec.moduleId] = spec.title;

  for (const ce of centralEvents) {
    const uid = `ce:${ce.id}`;
    seenIds.add(uid);
    const moduleId = normalizeEHRModuleKey(ce.moduleId);
    events.push({
      id: uid,
      moduleId,
      moduleTitle: titleByModuleId[moduleId] || moduleId,
      type: ce.type || "event",
      date: String(ce.occurredAt || "").slice(0, 10),
      occurredAt: ce.occurredAt || "",
      summary: ce.summary || "",
      eva: ce.data?.eva ?? null,
    });
  }

  for (const spec of specialties) {
    for (const a of spec.assessments || []) {
      const d = a.date || a.data || spec.lastUpdated || "";
      const summary = a.queixa || a.diagnosticoCinesio || a.diagnostico || `Avaliação em ${spec.title}`;
      const dedupKey = `assess:${spec.moduleId}:${summary}:${String(d).slice(0, 10)}`;
      if (seenDedup.has(dedupKey)) continue;
      seenDedup.add(dedupKey);
      events.push({
        id: `assess:${spec.moduleId}:${a.id || d}`,
        moduleId: spec.moduleId,
        moduleTitle: spec.title,
        type: "assessment",
        date: String(d).slice(0, 10),
        occurredAt: d,
        summary,
        eva: a.evaMov ?? spec.evaMov ?? null,
      });
    }

    for (const l of spec.logs || []) {
      const d = l.data || l.date || "";
      const summary = l.evolucao || l.resposta || `Sessão (${spec.title})`;
      const dedupKey = `log:${spec.moduleId}:${String(d).slice(0, 10)}:${l.eva ?? ""}`;
      if (seenDedup.has(dedupKey)) continue;
      seenDedup.add(dedupKey);
      events.push({
        id: `log:${spec.moduleId}:${l.id || d}`,
        moduleId: spec.moduleId,
        moduleTitle: spec.title,
        type: "session",
        date: String(d).slice(0, 10),
        occurredAt: d,
        summary,
        eva: l.eva ?? null,
      });
    }
  }

  return events.sort((a, b) => String(b.occurredAt || b.date || "").localeCompare(String(a.occurredAt || a.date || "")));
}

export function getUnifiedPatientRecord(patientOrId) {
  const { patientId, patient } = resolvePatientObject(patientOrId);
  if (!patientId) {
    return {
      schemaVersion: 2,
      patientId: null,
      patient: null,
      specialties: [],
      conditions: [],
      activeRedFlags: [],
      timeline: [],
      metrics: { totalModules: 0, totalSessions: 0, totalRedFlags: 0, avgEvaMov: null },
    };
  }

  const allModules = getAllModules();
  const specialties = [];

  for (const mod of allModules) {
    const entry = mod.id === "ortopedica"
      ? readOrthoModule(patientId, mod)
      : readSpecialtyModule(patientId, mod);
    if (entry) {
      specialties.push(entry);
    }
  }

  const centralEvents = readCentralEvents(patientId);
  const { conditions, activeRedFlags } = collectConditionsAndFlags(specialties);
  const timeline = buildTimeline(specialties, centralEvents);

  const todayIso = new Date().toISOString().slice(0, 10);
  const totalSessions = specialties.reduce((sum, s) => {
    const realized = (s.logs || []).filter(l => {
      const d = toComparableIsoDate(l.data || l.date);
      return !d || d <= todayIso;
    });
    return sum + realized.length;
  }, 0);
  const totalRedFlags = activeRedFlags.length;
  const sessionEvas = specialties.flatMap(s =>
    (s.logs || [])
      .filter(l => {
        const d = toComparableIsoDate(l.data || l.date);
        return (!d || d <= todayIso) && l.eva != null && l.eva !== "" && Number.isFinite(Number(l.eva));
      })
      .map(l => Number(l.eva))
  );
  const evaModules = specialties.filter(s => typeof s.evaMov === "number" && !Number.isNaN(s.evaMov));
  const avgEvaMov = sessionEvas.length > 0
    ? +(sessionEvas.reduce((sum, v) => sum + v, 0) / sessionEvas.length).toFixed(1)
    : (evaModules.length > 0
      ? +(evaModules.reduce((sum, s) => sum + s.evaMov, 0) / evaModules.length).toFixed(1)
      : null);

  return {
    schemaVersion: 2,
    patientId,
    patient,
    specialties,
    conditions,
    activeRedFlags,
    timeline,
    metrics: {
      totalModules: specialties.length,
      totalSessions,
      totalRedFlags,
      avgEvaMov,
    },
  };
}

/**
 * Gera um DTO imutável (read-only) e sanitizado para ser entregue ao motor de IA.
 * É a única ponte permitida do Prontuário para a IA.
 */
export function extractClinicalSnapshot(unifiedRecord, focusModuleId = null) {
  if (!unifiedRecord || !unifiedRecord.patientId) return null;
  const pt = unifiedRecord.patient || {};
  const snapshot = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    focusModuleId: focusModuleId ? normalizeEHRModuleKey(focusModuleId) : null,
    patient: {
      id: unifiedRecord.patientId,
      nome: pt.nome || "Paciente",
      sexo: pt.sexo || null,
      dataNasc: pt.dataNasc || null,
      profissao: pt.profissao || null,
      peso: pt.peso || null,
      altura: pt.altura || null,
    },
    metrics: { ...unifiedRecord.metrics },
    conditions: (unifiedRecord.conditions || []).map(c => ({ ...c })),
    activeRedFlags: (unifiedRecord.activeRedFlags || []).map(r => ({ ...r })),
    specialties: (unifiedRecord.specialties || []).map(s => ({
      moduleId: s.moduleId,
      title: s.title,
      evaMov: s.evaMov,
      evaRep: s.evaRep,
      localDor: [...(s.pain?.localDor || [])],
      caraterDor: [...(s.pain?.caraterDor || [])],
      queixa: s.assessment?.queixa || null,
      diagnostico: s.assessment?.diagnosticoCinesio || s.assessment?.diagnostico || null,
      comorbidades: toArray(s.assessment?.comorbid),
      medicamentos: s.assessment?.meds || null,
      scales: (s.scales || []).slice(0, 10),
      recentLogs: (s.logs || []).slice(0, 5).map(l => ({
        date: l.data || l.date || null,
        eva: l.eva ?? null,
        evolucao: l.evolucao || "",
      })),
      totalSessions: s.logs?.length || 0,
      lastUpdated: s.lastUpdated,
    })),
  };
  return Object.freeze(snapshot);
}

export function formatSnapshotForPrompt(snapshot) {
  if (!snapshot) return "";
  const p = snapshot.patient || {};
  const lines = [
    `Paciente: ${p.nome || "—"} | Sexo: ${p.sexo || "—"} | Nasc.: ${p.dataNasc || "—"} | Profissão: ${p.profissao || "—"}`,
    `Módulos ativos no prontuário: ${snapshot.metrics?.totalModules || 0} | Total de sessões: ${snapshot.metrics?.totalSessions || 0} | Média EVA: ${snapshot.metrics?.avgEvaMov ?? "—"}`,
  ];

  if (snapshot.conditions?.length > 0) {
    lines.push(`Condições e comorbidades registradas: ${snapshot.conditions.map(c => `${c.label} (${c.sourceTitle})`).join("; ")}`);
  }
  if (snapshot.activeRedFlags?.length > 0) {
    lines.push(`ALERTA RED FLAGS ATIVAS: ${snapshot.activeRedFlags.map(r => `${r.flag} [${r.sourceTitle}]`).join("; ")}`);
  }

  for (const sp of snapshot.specialties || []) {
    const parts = [`\n[Especialidade: ${sp.title}]`];
    if (sp.queixa) parts.push(`Queixa: ${sp.queixa}`);
    if (sp.diagnostico) parts.push(`Diagnóstico: ${sp.diagnostico}`);
    if (sp.evaMov != null || sp.evaRep != null) parts.push(`EVA Mov: ${sp.evaMov ?? "—"}/10 | EVA Rep: ${sp.evaRep ?? "—"}/10`);
    if (sp.localDor?.length) parts.push(`Locais de dor: ${sp.localDor.join(", ")}`);
    if (sp.comorbidades?.length) parts.push(`Comorbidades: ${sp.comorbidades.join(", ")}`);
    if (sp.medicamentos) parts.push(`Medicamentos: ${sp.medicamentos}`);
    if (sp.recentLogs?.length) {
      parts.push(`Últimas sessões (${sp.totalSessions} total): ${sp.recentLogs.map(l => `${l.date || "?"} EVA=${l.eva ?? "—"} ${l.evolucao}`).join(" | ")}`);
    }
    lines.push(parts.join("\n"));
  }

  return lines.join("\n");
}
