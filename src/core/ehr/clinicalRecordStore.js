/**
 * Store isolado do Motor de Prontuário Eletrônico (EHR).
 * - Seguro para execução em Node/SSR (guarda typeof localStorage !== "undefined")
 * - Cache em memória com invalidação por chave (evita JSON.parse repetido)
 * - Armazenamento atômico por domínio clínico (pain, logs, redFlags separados)
 * - Leitura retroativa tolerante para chaves legadas corrompidas
 *
 * FRONTEIRA ARQUITETURAL:
 * Este arquivo NÃO pode importar nada de AI, aiClient ou Subscription.
 */

const MEMORY_CACHE = new Map();

export const DEFAULT_PAIN = Object.freeze({
  evaMov: 0,
  evaRep: 0,
  localDor: [],
  caraterDor: [],
  tempoDor: "",
  melhora: [],
  piora: [],
});

const MODULE_KEY_ALIASES = {
  ortopedica: "ortopedica",
  assessment: "ortopedica",
  neuro: "neurologica",
  neurologica: "neurologica",
  neurofuncional: "neurologica",
  ped: "pediatrica",
  pediatria: "pediatrica",
  pediatrica: "pediatrica",
  cardio: "cardioRespiratoria",
  cardiorespiratorio: "cardioRespiratoria",
  cardioRespiratoria: "cardioRespiratoria",
  uro: "uroginecologica",
  uroginecologia: "uroginecologica",
  uroginecologica: "uroginecologica",
  geriatria: "geriatria",
  dermato: "dermatoFuncional",
  dermatofuncional: "dermatoFuncional",
  dermatoFuncional: "dermatoFuncional",
  reumato: "reumatologica",
  reumatologia: "reumatologica",
  reumatologica: "reumatologica",
  esportiva: "esportiva",
  onco: "oncologica",
  oncologia: "oncologica",
  oncologica: "oncologica",
  nutri: "nutricao",
  nutricao: "nutricao",
  to: "terapiaOcupacional",
  terapia_ocupacional: "terapiaOcupacional",
  terapiaOcupacional: "terapiaOcupacional",
  cf: "crossfit",
  crossfit: "crossfit",
  pe: "educacaoFisica",
  educacaoFisica: "educacaoFisica",
};

export function normalizeEHRModuleKey(moduleKey) {
  if (!moduleKey) return "geral";
  return MODULE_KEY_ALIASES[moduleKey] || moduleKey;
}

export function getEHRStorageKey(moduleKey, patientId) {
  const canonical = normalizeEHRModuleKey(moduleKey);
  return `sasyra_ehr_module:${canonical}:${patientId}`;
}

export function getCentralEventsKey(patientId) {
  return `sasyra_central_ehr:${patientId}`;
}

function hasStorage() {
  return typeof localStorage !== "undefined";
}

export function safeReadJSON(key, fallback = null) {
  if (!key) return fallback;
  if (!hasStorage()) {
    const mem = MEMORY_CACHE.get(key);
    return mem ? mem.parsed : fallback;
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) {
      MEMORY_CACHE.delete(key);
      return fallback;
    }
    const cached = MEMORY_CACHE.get(key);
    if (cached && cached.raw === raw) {
      return cached.parsed;
    }
    const parsed = JSON.parse(raw);
    MEMORY_CACHE.set(key, { raw, parsed });
    return parsed;
  } catch {
    return fallback;
  }
}

export function safeWriteJSON(key, value) {
  if (!key) return value;
  if (!hasStorage()) {
    MEMORY_CACHE.set(key, { raw: null, parsed: value });
    return value;
  }
  try {
    const raw = JSON.stringify(value);
    MEMORY_CACHE.set(key, { raw, parsed: value });
    localStorage.setItem(key, raw);
  } catch {
    MEMORY_CACHE.set(key, { raw: null, parsed: value });
  }
  return value;
}

export function clearEHRCache(keyPrefix = null) {
  if (!keyPrefix) {
    MEMORY_CACHE.clear();
    return;
  }
  for (const k of MEMORY_CACHE.keys()) {
    if (k.startsWith(keyPrefix)) MEMORY_CACHE.delete(k);
  }
}

function parseLegacyEnhancer(legacyRaw) {
  const base = {
    pain: { ...DEFAULT_PAIN },
    logs: [],
    redFlags: [],
  };
  if (!legacyRaw) return base;

  // Novo formato estruturado acidentalmente salvo na chave legada
  if (typeof legacyRaw === "object" && !Array.isArray(legacyRaw) && ("pain" in legacyRaw || "logs" in legacyRaw || "redFlags" in legacyRaw)) {
    return {
      pain: { ...DEFAULT_PAIN, ...(legacyRaw.pain || {}) },
      logs: Array.isArray(legacyRaw.logs) ? legacyRaw.logs : [],
      redFlags: Array.isArray(legacyRaw.redFlags) ? legacyRaw.redFlags : [],
    };
  }

  // Bug legado: apenas o objeto pain foi salvo
  if (typeof legacyRaw === "object" && !Array.isArray(legacyRaw) && ("evaMov" in legacyRaw || "evaRep" in legacyRaw || "localDor" in legacyRaw)) {
    return { ...base, pain: { ...DEFAULT_PAIN, ...legacyRaw } };
  }

  // Bug legado: array de logs ou array de strings (redFlags)
  if (Array.isArray(legacyRaw)) {
    if (legacyRaw.every(item => typeof item === "string")) {
      return { ...base, redFlags: legacyRaw };
    }
    if (legacyRaw.some(item => item && typeof item === "object")) {
      return { ...base, logs: legacyRaw.filter(item => item && typeof item === "object") };
    }
  }

  return base;
}

export function readModuleEHR(moduleKey, patientId, legacyKey = null) {
  const empty = {
    schemaVersion: 2,
    moduleKey: normalizeEHRModuleKey(moduleKey),
    patientId,
    pain: { ...DEFAULT_PAIN },
    logs: [],
    redFlags: [],
    updatedAt: null,
  };
  if (!patientId) return empty;

  const primaryKey = getEHRStorageKey(moduleKey, patientId);
  const existing = safeReadJSON(primaryKey, null);
  if (existing && typeof existing === "object" && !Array.isArray(existing)) {
    return {
      ...empty,
      ...existing,
      pain: { ...DEFAULT_PAIN, ...(existing.pain || {}) },
      logs: Array.isArray(existing.logs) ? existing.logs : [],
      redFlags: Array.isArray(existing.redFlags) ? existing.redFlags : [],
    };
  }

  // Fallback retroativo para chave legada (sem migrar textos de IA para dentro do EHR)
  if (legacyKey) {
    const legacyRaw = safeReadJSON(legacyKey, null);
    if (legacyRaw != null) {
      const recovered = parseLegacyEnhancer(legacyRaw);
      return {
        ...empty,
        ...recovered,
        migratedFromLegacy: true,
      };
    }
  }

  return empty;
}

export function writeModuleEHR(moduleKey, patientId, patch = {}, legacyKey = null) {
  if (!patientId) return null;
  const current = readModuleEHR(moduleKey, patientId, legacyKey);
  const next = {
    schemaVersion: 2,
    moduleKey: normalizeEHRModuleKey(moduleKey),
    patientId,
    pain: patch.pain !== undefined ? { ...DEFAULT_PAIN, ...patch.pain } : current.pain,
    logs: patch.logs !== undefined ? (Array.isArray(patch.logs) ? patch.logs : current.logs) : current.logs,
    redFlags: patch.redFlags !== undefined ? (Array.isArray(patch.redFlags) ? patch.redFlags : current.redFlags) : current.redFlags,
    updatedAt: new Date().toISOString(),
  };
  const primaryKey = getEHRStorageKey(moduleKey, patientId);
  return safeWriteJSON(primaryKey, next);
}

export function readCentralEvents(patientId) {
  if (!patientId) return [];
  const data = safeReadJSON(getCentralEventsKey(patientId), []);
  return Array.isArray(data) ? data : [];
}

export function appendCentralEvent(patientId, event) {
  if (!patientId || !event) return null;
  const key = getCentralEventsKey(patientId);
  const current = readCentralEvents(patientId);
  const entry = {
    id: event.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    schemaVersion: 2,
    patientId,
    moduleId: normalizeEHRModuleKey(event.moduleId || event.moduleKey),
    type: event.type || "clinical_event",
    occurredAt: event.occurredAt || new Date().toISOString(),
    summary: event.summary || "",
    data: event.data || {},
  };
  const next = [entry, ...current];
  safeWriteJSON(key, next);
  return entry;
}
