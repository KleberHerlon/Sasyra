import { getModuleLabelsMap } from "../core/modules/moduleRegistry";

const MODULE_LABELS = getModuleLabelsMap();
const ALL_MODULE_IDS = Object.keys(MODULE_LABELS);

function getAssignedModules(patient) {
  return patient?.assignedModules || [];
}

function isPatientAssignedToModule(patient, moduleId) {
  const assigned = getAssignedModules(patient);
  if (assigned.length === 0) return true;
  return assigned.includes(moduleId);
}

function filterPatientsByModule(patients, moduleId) {
  return (patients || []).filter(p => isPatientAssignedToModule(p, moduleId));
}

function getModuleLabel(moduleId) {
  return getModuleLabelsMap()[moduleId] || MODULE_LABELS[moduleId] || moduleId;
}

function isTempPatientId(id) {
  if (id == null) return true;
  if (typeof id === "number" && id > 1_000_000_000_000) return true;
  if (typeof id === "string" && /^\d+$/.test(id) && Number(id) > 1_000_000_000_000) return true;
  return false;
}

/**
 * Deduplica lista de pacientes apenas para exibição/seleção (sem apagar registros no banco).
 * Remove duplicatas por ID e colapsa entradas homônimas idênticas (ex.: tempId local vs ID real,
 * ou cadastro duplicado como DEMONSTRAÇÃO CARDIO), preservando o ID real e união de módulos.
 */
function deduplicatePatientsForDisplay(patients) {
  const byKey = new Map();
  for (const p of patients || []) {
    if (!p || !p.nome) continue;
    const normName = String(p.nome).trim().toLowerCase().replace(/\s+/g, " ");
    const normTel = String(p.telefone || "").replace(/\D/g, "");
    const dedupeKey = `${normName}|${normTel}`;
    const existing = byKey.get(dedupeKey) || byKey.get(normName);
    if (!existing) {
      byKey.set(dedupeKey, p);
      if (!normTel) byKey.set(normName, p);
      continue;
    }
    const existingIsTemp = isTempPatientId(existing.id);
    const currentIsTemp = isTempPatientId(p.id);
    const mergedModules = Array.from(new Set([...(existing.assignedModules || []), ...(p.assignedModules || [])]));
    const primary = (existingIsTemp && !currentIsTemp) || (!existingIsTemp && !currentIsTemp && Number(p.id) < Number(existing.id))
      ? { ...existing, ...p, assignedModules: mergedModules }
      : { ...p, ...existing, assignedModules: mergedModules };
    byKey.set(dedupeKey, primary);
    if (!normTel) byKey.set(normName, primary);
  }
  const seenIds = new Set();
  const result = [];
  for (const p of byKey.values()) {
    const idKey = String(p.id ?? p.nome);
    if (seenIds.has(idKey)) continue;
    seenIds.add(idKey);
    result.push(p);
  }
  return result;
}

export {
  MODULE_LABELS,
  ALL_MODULE_IDS,
  getAssignedModules,
  isPatientAssignedToModule,
  filterPatientsByModule,
  getModuleLabel,
  deduplicatePatientsForDisplay,
};
