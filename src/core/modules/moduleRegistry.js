import { lazy } from "react";

/**
 * Registro Plug-and-Play de Módulos Multiespecialidade.
 * Fonte única da verdade para:
 * - Estado de lançamento (`status: "active" | "coming_soon"`)
 * - Metadados de UI (picker, labels, cores, ícones)
 * - Prefixo e aliases de armazenamento no Prontuário Central
 * - Loader dinâmico (code-splitting via React.lazy)
 * - Vínculo com o protocolo clínico e domínio de IA
 *
 * Lançamento comercial focado nos 3 módulos principais de Fisioterapia:
 *   1. ortopedica (Fisioterapia Ortopédica)
 *   2. neurologica (Fisioterapia Neurofuncional)
 *   3. cardioRespiratoria (Fisioterapia Cardiorrespiratória)
 * Os demais permanecem registrados com status "coming_soon" para expansão futura.
 */

export const ACTIVE_LAUNCH_MODULE_IDS = Object.freeze([
  "ortopedica",
  "neurologica",
  "cardioRespiratoria",
]);

const REQUIRED_FIELDS = ["id", "category", "title", "icon", "color", "desc", "storagePrefix", "protocolId"];

const REGISTRY = new Map();
const LAZY_COMPONENT_CACHE = new Map();

function lazyWithRetry(loader) {
  return lazy(() =>
    loader().catch((err) => {
      // Tenta recarregar o chunk uma segunda vez antes de propagar para o ErrorBoundary
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          loader().then(resolve).catch(() => reject(err));
        }, 250);
      });
    })
  );
}

export function registerModule(manifest) {
  if (!manifest || typeof manifest !== "object") {
    throw new Error("Module manifest must be an object.");
  }
  for (const field of REQUIRED_FIELDS) {
    if (!manifest[field] || typeof manifest[field] !== "string") {
      throw new Error(`Module manifest "${manifest.id || "unknown"}" is missing required string field "${field}".`);
    }
  }

  const status = manifest.status === "coming_soon" || manifest.comingSoon === true
    ? "coming_soon"
    : "active";

  const normalized = Object.freeze({
    ...manifest,
    status,
    comingSoon: status !== "active",
    hasPatientList: Boolean(manifest.hasPatientList),
    screen: manifest.screen ?? null,
    enhancerKey: manifest.enhancerKey !== undefined ? manifest.enhancerKey : manifest.storagePrefix,
    scalesKey: manifest.scalesKey !== undefined ? manifest.scalesKey : manifest.storagePrefix,
    generalKey: manifest.generalKey !== undefined ? manifest.generalKey : manifest.storagePrefix,
    aiSpecialty: manifest.aiSpecialty || (manifest.category === "fisioterapia" ? "fisioterapia" : manifest.id),
    loader: typeof manifest.loader === "function" ? manifest.loader : null,
  });

  REGISTRY.set(normalized.id, normalized);
  LAZY_COMPONENT_CACHE.delete(normalized.id);
  if (typeof normalized.loader === "function") {
    LAZY_COMPONENT_CACHE.set(normalized.id, lazyWithRetry(normalized.loader));
  }
  return normalized;
}

export function unregisterModule(moduleId) {
  LAZY_COMPONENT_CACHE.delete(moduleId);
  return REGISTRY.delete(moduleId);
}

export function getModule(moduleId) {
  return REGISTRY.get(moduleId) || null;
}

export function getAllModules() {
  return Array.from(REGISTRY.values());
}

export function getActiveModules() {
  return getAllModules().filter(m => m.status === "active");
}

export function getComingSoonModules() {
  return getAllModules().filter(m => m.status === "coming_soon");
}

export function getModulesByCategory(category, { activeOnly = false } = {}) {
  return getAllModules().filter(m => m.category === category && (!activeOnly || m.status === "active"));
}

export function getModuleLabelsMap() {
  const map = {};
  for (const mod of REGISTRY.values()) {
    map[mod.id] = mod.title;
  }
  return map;
}

export function getLazyModuleComponent(moduleId) {
  return LAZY_COMPONENT_CACHE.get(moduleId) || null;
}

export function resolveStorageAliases(moduleId) {
  const mod = REGISTRY.get(moduleId);
  if (!mod) return null;
  return {
    moduleId: mod.id,
    storagePrefix: mod.storagePrefix,
    enhancerKey: mod.enhancerKey,
    scalesKey: mod.scalesKey,
    generalKey: mod.generalKey,
  };
}

// ── 3 Módulos Ativos de Lançamento (Fisioterapia Clínica) ───────────────────

registerModule({
  id: "ortopedica",
  category: "fisioterapia",
  status: "active",
  icon: "bone",
  title: "Fisioterapia Ortopédica",
  desc: "Avaliação musculoesquelética, testes ortopédicos com vídeo, escalas funcionais, CIF automatizada e prescrição baseada em evidências",
  color: "var(--green)",
  hasPatientList: true,
  screen: "Orthopedics",
  comingSoon: false,
  storagePrefix: "assessment",
  enhancerKey: null,
  scalesKey: null,
  generalKey: null,
  protocolId: "ortopedica",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/Orthopedics"),
});

registerModule({
  id: "neurologica",
  category: "fisioterapia",
  status: "active",
  icon: "brain",
  title: "Fisioterapia Neurofuncional",
  desc: "Reabilitação neurofuncional: escalas (MAS, BBS, MIF, Glasgow, TIS), avaliação de marcha, tônus, dermátomos, reflexos e treino funcional",
  color: "var(--purple)",
  hasPatientList: false,
  screen: "Neuro",
  comingSoon: false,
  storagePrefix: "neuro",
  enhancerKey: "neuro",
  scalesKey: "neuro",
  generalKey: "neuro",
  protocolId: "neurologica",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/Neuro"),
});

registerModule({
  id: "cardioRespiratoria",
  category: "fisioterapia",
  status: "active",
  icon: "heart-pulse",
  title: "Fisioterapia Cardiorrespiratória",
  desc: "Reabilitação cardíaca e pulmonar: espirometria, TC6M (Enright & Sherrill), NYHA, Borg, MLHFQ, manobras e recondicionamento ao esforço",
  color: "var(--red)",
  hasPatientList: false,
  screen: "CardioRespiratory",
  comingSoon: false,
  storagePrefix: "cardio",
  enhancerKey: "cardio",
  scalesKey: "cardio",
  generalKey: "cardio",
  protocolId: "cardioRespiratoria",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/CardioRespiratory"),
});

// ── Módulos Ocultos da Vitrine Ativa (Expansão Futura — "Em breve") ─────────

registerModule({
  id: "pediatrica",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "baby",
  title: "Fisioterapia Pediátrica",
  desc: "Desenvolvimento motor, escalas GMFCS/AIMS/M-CHAT, marcos motores e plano terapêutico infantil",
  color: "var(--blue)",
  hasPatientList: false,
  screen: "Pediatria",
  comingSoon: true,
  storagePrefix: "ped",
  enhancerKey: "ped",
  scalesKey: "pediatria",
  generalKey: "ped",
  protocolId: "pediatrica",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/Pediatria"),
});

registerModule({
  id: "uroginecologica",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "shield-check",
  title: "Fisioterapia Uro-Ginecológica",
  desc: "Avaliação e reabilitação do assoalho pélvico: incontinência urinária/anal, disfunções sexuais, pré e pós-parto, prolapsos",
  color: "var(--amber)",
  hasPatientList: false,
  screen: "UroGynecology",
  comingSoon: true,
  storagePrefix: "uro",
  enhancerKey: "uro",
  scalesKey: "uro",
  generalKey: "uro",
  protocolId: "uroginecologica",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/UroGynecology"),
});

registerModule({
  id: "geriatria",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "heart-handshake",
  title: "Fisioterapia Geriátrica",
  desc: "Reabilitação do idoso: prevenção de quedas, equilíbrio, marcha, sarcopenia, fragilidade e independência funcional",
  color: "var(--green)",
  hasPatientList: false,
  screen: "Geriatria",
  comingSoon: true,
  storagePrefix: "geriatria",
  enhancerKey: "geriatria",
  scalesKey: "geriatria",
  generalKey: "geriatria",
  protocolId: "geriatria",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/Geriatria"),
});

registerModule({
  id: "dermatoFuncional",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "sparkles",
  title: "Fisioterapia Dermatofuncional",
  desc: "Pós-operatório, queimados, cicatrização, drenagem linfática, fibrose, lipodistrofia e estética reparadora",
  color: "var(--amber)",
  hasPatientList: false,
  screen: "DermatoFunctional",
  comingSoon: true,
  storagePrefix: "dermato",
  enhancerKey: "dermato",
  scalesKey: "dermato",
  generalKey: "dermato",
  protocolId: "dermatoFuncional",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/DermatoFunctional"),
});

registerModule({
  id: "reumatologica",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "activity",
  title: "Fisioterapia Reumatológica",
  desc: "Artrite reumatoide, osteoartrite, lúpus, fibromialgia, espondilite anquilosante e outras doenças autoimunes com foco em dor e funcionalidade",
  color: "var(--purple)",
  hasPatientList: false,
  screen: "Rheumatology",
  comingSoon: true,
  storagePrefix: "reumato",
  enhancerKey: "reumato",
  scalesKey: "reumato",
  generalKey: "reumato",
  protocolId: "reumatologica",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/Rheumatology"),
});

registerModule({
  id: "esportiva",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "trophy",
  title: "Fisioterapia Esportiva",
  desc: "Prevenção e reabilitação de lesões esportivas, retorno ao esporte, avaliação biomecânica, propriocepção e periodização",
  color: "var(--blue)",
  hasPatientList: false,
  screen: "SportsPhysio",
  comingSoon: true,
  storagePrefix: "esportiva",
  enhancerKey: "esportiva",
  scalesKey: "esportiva",
  generalKey: "esportiva",
  protocolId: "esportiva",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/SportsPhysio"),
});

registerModule({
  id: "oncologica",
  category: "fisioterapia",
  status: "coming_soon",
  icon: "ribbon",
  title: "Fisioterapia Oncológica",
  desc: "Reabilitação pré e pós-tratamento oncológico: linfedema, fadiga, dor oncológica, mobilidade e qualidade de vida",
  color: "var(--amber)",
  hasPatientList: false,
  screen: "Oncology",
  comingSoon: true,
  storagePrefix: "onco",
  enhancerKey: "onco",
  scalesKey: "onco",
  generalKey: "onco",
  protocolId: "oncologica",
  aiSpecialty: "fisioterapia",
  loader: () => import("../../screens/Oncology"),
});

registerModule({
  id: "educacaoFisica",
  category: "multidisciplinar",
  status: "coming_soon",
  icon: "dumbbell",
  title: "Educação Física",
  desc: "Avaliação física (Pollock, VO₂máx, 1RM), prescrição automatizada de treino e periodização baseada no ACSM",
  color: "var(--blue)",
  hasPatientList: false,
  screen: "PhysicalEducation",
  comingSoon: true,
  storagePrefix: "pe",
  enhancerKey: "pe",
  scalesKey: "pe",
  generalKey: "pe",
  protocolId: "educacaoFisica",
  aiSpecialty: "educacaoFisica",
  loader: () => import("../../screens/PhysicalEducation"),
});

registerModule({
  id: "nutricao",
  category: "multidisciplinar",
  status: "coming_soon",
  icon: "apple",
  title: "Nutrição",
  desc: "Avaliação antropométrica, BIA, recordatório alimentar, gasto energético, exames bioquímicos e plano alimentar baseado em evidências",
  color: "var(--green)",
  hasPatientList: false,
  screen: "Nutrition",
  comingSoon: true,
  storagePrefix: "nutri",
  enhancerKey: "nutri",
  scalesKey: "nutri",
  generalKey: "nutri",
  protocolId: "nutricao",
  aiSpecialty: "nutricao",
  loader: () => import("../../screens/Nutrition"),
});

registerModule({
  id: "terapiaOcupacional",
  category: "multidisciplinar",
  status: "coming_soon",
  icon: "hand",
  title: "Terapia Ocupacional",
  desc: "Avaliação de AVDs/AIVDs, COPM, MIF, função manual, cognição e reabilitação baseada em evidências",
  color: "var(--purple)",
  hasPatientList: false,
  screen: "OccupationalTherapy",
  comingSoon: true,
  storagePrefix: "to",
  enhancerKey: "to",
  scalesKey: "to",
  generalKey: "to",
  protocolId: "terapiaOcupacional",
  aiSpecialty: "terapiaOcupacional",
  loader: () => import("../../screens/OccupationalTherapy"),
});

registerModule({
  id: "crossfit",
  category: "multidisciplinar",
  status: "coming_soon",
  icon: "flame",
  title: "CrossFit & Performance",
  desc: "Treinamento e performance: WODs, benchmarks, 1RM olímpico, RPE, periodização e prevenção de lesões em atletas",
  color: "var(--amber)",
  hasPatientList: false,
  screen: "CrossFit",
  comingSoon: true,
  storagePrefix: "cf",
  enhancerKey: "cf",
  scalesKey: "cf",
  generalKey: "cf",
  protocolId: "crossfit",
  aiSpecialty: "crossfit",
  loader: () => import("../../screens/CrossFit"),
});
