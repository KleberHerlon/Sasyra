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
 * Remove duplicatas por ID exato e colapsa apenas tempId local (> 1e12) com mesmo nome de um ID real.
 * NUNCA colapsa dois pacientes com IDs reais distintos no banco (<= 1e12).
 */
function deduplicatePatientsForDisplay(patients) {
  const byId = new Map();
  for (const p of patients || []) {
    if (!p || !p.nome) continue;
    const idKey = String(p.id ?? p.nome);
    const existing = byId.get(idKey);
    if (!existing) {
      byId.set(idKey, p);
    } else {
      const mergedModules = Array.from(new Set([...(existing.assignedModules || []), ...(p.assignedModules || [])]));
      byId.set(idKey, { ...existing, ...p, assignedModules: mergedModules });
    }
  }

  const all = Array.from(byId.values());
  const realByName = new Map();
  for (const p of all) {
    if (isTempPatientId(p.id)) continue;
    const normName = String(p.nome).trim().toLowerCase().replace(/\s+/g, " ");
    if (!realByName.has(normName)) realByName.set(normName, p);
  }

  const result = [];
  for (const p of all) {
    if (isTempPatientId(p.id)) {
      const normName = String(p.nome).trim().toLowerCase().replace(/\s+/g, " ");
      const real = realByName.get(normName);
      if (real) {
        real.assignedModules = Array.from(new Set([...(real.assignedModules || []), ...(p.assignedModules || [])]));
        continue;
      }
    }
    result.push(p);
  }
  return result;
}

function isDemoPatientName(nome) {
  const norm = String(nome || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return /\b(demonstracao|reteste|smoke|teste)\b/.test(norm);
}

export {
  MODULE_LABELS,
  ALL_MODULE_IDS,
  getAssignedModules,
  isPatientAssignedToModule,
  filterPatientsByModule,
  getModuleLabel,
  deduplicatePatientsForDisplay,
  isDemoPatientName,
};
