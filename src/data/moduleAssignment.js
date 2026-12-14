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

export {
  MODULE_LABELS,
  ALL_MODULE_IDS,
  getAssignedModules,
  isPatientAssignedToModule,
  filterPatientsByModule,
  getModuleLabel,
};
