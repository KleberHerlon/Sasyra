/**
 * Registry Imutável de Protocolos Clínicos (Core + Herança Desacoplada por Módulo).
 * Garante que personalizações ou overrides em um módulo nunca mutem o protocolo base
 * nem quebrem módulos irmãos que compartilham o mesmo protocolo.
 */

export function deepFreeze(obj) {
  if (obj === null || typeof obj !== "object") return obj;
  if (Object.isFrozen(obj)) return obj;
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

function deepClone(obj) {
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(deepClone);
  const copy = {};
  for (const key of Object.keys(obj)) {
    copy[key] = deepClone(obj[key]);
  }
  return copy;
}

function deepMerge(target, source) {
  const out = deepClone(target);
  if (!source || typeof source !== "object") return out;
  for (const key of Object.keys(source)) {
    const srcVal = source[key];
    const tgtVal = out[key];
    if (
      srcVal &&
      typeof srcVal === "object" &&
      !Array.isArray(srcVal) &&
      tgtVal &&
      typeof tgtVal === "object" &&
      !Array.isArray(tgtVal)
    ) {
      out[key] = deepMerge(tgtVal, srcVal);
    } else {
      out[key] = deepClone(srcVal);
    }
  }
  return out;
}

const BASE_PROTOCOLS = new Map();
const MODULE_PROTOCOLS = new Map();

function registerBaseProtocol(protocol) {
  if (!protocol || !protocol.id) {
    throw new Error("Base protocol must define a non-empty id.");
  }
  const frozen = deepFreeze(deepClone(protocol));
  BASE_PROTOCOLS.set(protocol.id, frozen);
  return frozen;
}

// Protocolos base imutáveis do ecossistema
registerBaseProtocol({
  id: "core-anamnesis",
  version: "1.0.0",
  fields: ["queixa", "hda", "comorbid", "antec", "meds"],
  generalFields: ["bodyPain", "caraterDor", "tempoDor", "melhora", "piora", "yellowFlags"],
  yellowFlags: [
    "Catastrofização", "Cinesiofobia", "Baixa autoeficácia", "Depressão/ansiedade",
    "Insatisfação no trabalho", "Baixa expectativa de recuperação",
    "Comportamento de doença", "Conflitos familiares", "Litígio/afastamento laboral",
    "Isolamento social", "Fadiga crônica", "Sobrecarga do cuidador",
  ],
});

registerBaseProtocol({
  id: "core-pain-eva",
  version: "1.0.0",
  metrics: ["evaMov", "evaRep"],
  scaleRange: { min: 0, max: 10 },
  thresholds: { mildMax: 3, moderateMax: 6 },
});

registerBaseProtocol({
  id: "core-red-flags",
  version: "1.0.0",
  alertMode: "permanent-banner",
  universalFlags: [
    "Perda de peso inexplicada",
    "Febre ou sinais sistêmicos",
    "Dor noturna intensa que não alivia ao repouso",
    "Déficit neurológico progressivo",
  ],
});

registerBaseProtocol({
  id: "core-cif",
  version: "1.0.0",
  qualifiers: [0, 1, 2, 3, 4],
  domains: ["b", "d", "e", "s"],
});

registerBaseProtocol({
  id: "core-anthropometry",
  version: "1.0.0",
  metrics: ["peso", "altura", "imc", "rcq", "bia"],
});

/**
 * Cria um protocolo de módulo isolado por composição/herança com cópia profunda + deepFreeze.
 * Alterar objetos passados em overrides após a criação ou tentar herdar o mesmo protocolo
 * em outro módulo nunca gera efeito colateral cruzado.
 */
export function createModuleProtocol({
  moduleId,
  inherits = [],
  overrides = {},
  scales = [],
  redFlags = [],
  sessionExtensions = [],
} = {}) {
  if (!moduleId || typeof moduleId !== "string") {
    throw new Error("createModuleProtocol requires a valid string moduleId.");
  }

  let composed = {};
  for (const baseId of inherits) {
    const base = BASE_PROTOCOLS.get(baseId);
    if (!base) {
      throw new Error(`Unknown base protocol "${baseId}" inherited by "${moduleId}".`);
    }
    composed = deepMerge(composed, { [baseId]: base });
  }

  const resolved = deepMerge(
    {
      moduleId,
      inherits: [...inherits],
      protocols: composed,
      scales: [...scales],
      redFlags: [...redFlags],
      sessionExtensions: [...sessionExtensions],
    },
    overrides,
  );

  const frozen = deepFreeze(resolved);
  MODULE_PROTOCOLS.set(moduleId, frozen);
  return frozen;
}

export function getBaseProtocol(id) {
  return BASE_PROTOCOLS.get(id) || null;
}

export function listBaseProtocols() {
  return Array.from(BASE_PROTOCOLS.values());
}

export function getModuleProtocol(moduleId) {
  return MODULE_PROTOCOLS.get(moduleId) || null;
}

export function listModuleProtocols() {
  return Array.from(MODULE_PROTOCOLS.values());
}

// Registro padrão dos protocolos das especialidades existentes
createModuleProtocol({
  moduleId: "ortopedica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif", "core-anthropometry"],
  scales: ["ODI", "NDI", "DASH", "LEFS", "KOOS", "Lysholm"],
});

createModuleProtocol({
  moduleId: "neurologica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["MAS", "BBS", "MIF", "Glasgow", "TIS"],
  sessionExtensions: ["fadiga", "tonusHoje", "toleranciaOrtostatica", "masSession", "fadigaCentral", "vitals"],
});

createModuleProtocol({
  moduleId: "pediatrica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["GMFCS", "AIMS", "M-CHAT", "PEDI"],
});

createModuleProtocol({
  moduleId: "cardioRespiratoria",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["Minnesota", "TC6", "MRC-Dispneia"],
  sessionExtensions: ["vitals"],
});

createModuleProtocol({
  moduleId: "uroginecologica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["Oxford", "PERFECT", "ICIQ-SF"],
});

createModuleProtocol({
  moduleId: "geriatria",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif", "core-anthropometry"],
  scales: ["MEEM", "GDS15", "SarcF", "Katz", "Lawton", "Tinetti", "SPPB"],
});

createModuleProtocol({
  moduleId: "dermatoFuncional",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["Vancouver", "Edema"],
});

createModuleProtocol({
  moduleId: "reumatologica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["DAS28", "BASDAI", "HAQ", "WOMAC", "WPI"],
});

createModuleProtocol({
  moduleId: "esportiva",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif", "core-anthropometry"],
  scales: ["YBalance", "LSI", "RTS"],
});

createModuleProtocol({
  moduleId: "oncologica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif"],
  scales: ["ECOG", "KPS", "EORTC", "ESAS"],
});

createModuleProtocol({
  moduleId: "educacaoFisica",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-anthropometry"],
  scales: ["Pollock3", "Pollock7", "1RM-Brzycki", "PSE-Foster", "ACSM-Risk"],
});

createModuleProtocol({
  moduleId: "nutricao",
  inherits: ["core-anamnesis", "core-red-flags", "core-anthropometry"],
  scales: ["IMC", "RCQ", "BIA"],
});

createModuleProtocol({
  moduleId: "terapiaOcupacional",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-cif", "core-anthropometry"],
  scales: ["COPM", "MIF"],
});

createModuleProtocol({
  moduleId: "crossfit",
  inherits: ["core-anamnesis", "core-pain-eva", "core-red-flags", "core-anthropometry"],
  scales: ["1RM", "RPE", "Benchmarks-WOD"],
});
