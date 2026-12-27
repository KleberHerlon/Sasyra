import { todayBR } from "../core/reports/reportSanitizer.js";
import { supabase } from "../lib/supabase";
import { computeClinicalRecordHash } from "../utils/integrityHash";
import { assertTrialWritable } from "../core/licensing/trialWriteGuard";

// ── Config ────────────────────────────────────────────────
const IS_CONFIGURED = () => {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return !!(url && url !== "https://sua-url-supabase.supabase.co" && key && key !== "sua-anon-key-aqui");
};
const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const MISSING_COLUMN_RE = /does not exist|schema cache|42703|PGRST204|Could not find the/i;
function isMissingColumnError(error) {
  if (!error) return false;
  const msg = `${error.code || ""} ${error.message || ""} ${error.details || ""} ${error.hint || ""}`;
  return MISSING_COLUMN_RE.test(msg);
}

function extractMissingColumnName(error) {
  if (!error) return null;
  const msg = `${error.message || ""} ${error.details || ""} ${error.hint || ""}`;
  const pgrstMatch = msg.match(/Could not find the ['"]([a-zA-Z0-9_]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = msg.match(/column\s+["']?([a-zA-Z0-9_]+)["']?\s+(?:of relation\s+["']?[a-zA-Z0-9_]+["']?\s+)?does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
}

function isTempRecordId(id, record) {
  if (!id || record?._tempId) return true;
  if (typeof id === "number" && id > 1_000_000_000_000) return true;
  if (typeof id === "string" && !/^\d+$/.test(id)) return true;
  return false;
}

// ── Registro de sincronização de pacientes (tempId → INSERT em andamento) ──
// Evita a condição de corrida em que avaliações/evoluções são gravadas antes de
// o paciente recém-criado terminar de ser inserido na nuvem (id ainda Date.now()).
const patientSyncRegistry = new Map();

async function resolvePatientIdForWrite(patientId, { userId = null, patientHint = null, client = supabase } = {}) {
  if (patientId == null && !patientHint) return null;
  const n = Number(patientId);
  if (Number.isFinite(n) && n > 0 && n <= 1_000_000_000_000) return n;
  const entry = patientId != null ? patientSyncRegistry.get(String(patientId)) : null;
  if (entry) {
    try {
      const resolved = await entry;
      const id = (resolved && typeof resolved === "object") ? resolved.id : resolved;
      const real = Number(id);
      if (Number.isFinite(real) && real > 0 && real <= 1_000_000_000_000) return real;
    } catch {
      /* segue para recuperação por nome/hint */
    }
  }
  // Fallback seguro: se o paciente ainda tinha tempId (ex.: criado offline/corrida), tenta recuperar ou sincronizar agora
  if (userId && IS_CONFIGURED()) {
    const localList = lsGet("sasyra_patients") || [];
    const localMatch = localList.find((p) => String(p?.id) === String(patientId)) || patientHint;
    const nome = String(localMatch?.nome || "").trim();
    if (nome) {
      try {
        const { data: existingRows } = await client
          .from("patients")
          .select("id")
          .eq("user_id", userId)
          .eq("nome", nome)
          .order("id", { ascending: false })
          .limit(1);
        const foundId = Array.isArray(existingRows) && existingRows[0]?.id ? Number(existingRows[0].id) : null;
        if (foundId && Number.isFinite(foundId) && foundId <= 1_000_000_000_000) {
          return foundId;
        }
        const savedP = await savePatient(userId, localMatch, { client });
        if (savedP?.id && Number(savedP.id) <= 1_000_000_000_000) {
          return Number(savedP.id);
        }
      } catch (err) {
        console.error("[resolvePatientIdForWrite] Falha ao sincronizar paciente pendente:", err?.code || "", err?.message || err);
      }
    }
  }
  return null;
}

// ── In-memory cache (request-level, cleared on each refresh) ─
const cache = new Map();
function cacheGet(key) { const v = cache.get(key); if (v && v.expires > Date.now()) return v.data; return undefined; }
function cacheSet(key, data, ttlMs = 5000) { cache.set(key, { data, expires: Date.now() + ttlMs }); }

// ── localStorage fallback ──────────────────────────────────
function lsGet(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} }

// ── Helpers ────────────────────────────────────────────────
function paginate(page = 1, perPage = PAGE_SIZE) {
  const limit = Math.min(perPage, MAX_PAGE_SIZE);
  const offset = (Math.max(page, 1) - 1) * limit;
  return { limit, offset, page, perPage: limit };
}

function buildPaginatedResponse(data, count, page, perPage) {
  return {
    data,
    total: count,
    page,
    perPage,
    totalPages: Math.ceil(count / perPage),
  };
}

// ════════════════════════════════════════════════════════════
// PATIENTS
// ════════════════════════════════════════════════════════════

const PATIENT_BASE_FIELDS = "id, user_id, nome, data_nasc, sexo, lateralidade, estado_civil, profissao, convenio, sessoes_auth, telefone, peso, altura, data_cadastro, has_express, express_date, assigned_modules";
const PATIENT_FIELDS = `${PATIENT_BASE_FIELDS}, archived_at`;

async function _fetchPatients(userId, { page = 1, search = "", includeArchived = false, all = false } = {}) {
  const { limit, offset } = paginate(page, all ? MAX_PAGE_SIZE : PAGE_SIZE);
  const runPaged = async (fields, withArchivedFilter, withOrder = true) => {
    if (all) {
      return await fetchAllPages((from, to) => {
        let q = supabase.from("patients").select(fields).eq("user_id", userId);
        if (!includeArchived && withArchivedFilter) q = q.is("archived_at", null);
        if (search) q = q.textSearch("search_vector", search, { config: "portuguese" });
        if (withOrder) q = q.order("nome", { ascending: true });
        return q.range(from, to);
      });
    }
    let q = supabase.from("patients").select(fields, { count: "exact" }).eq("user_id", userId);
    if (!includeArchived && withArchivedFilter) q = q.is("archived_at", null);
    if (search) q = q.textSearch("search_vector", search, { config: "portuguese" });
    if (withOrder) q = q.order("nome", { ascending: true });
    const { data, count, error } = await q.range(offset, offset + limit - 1);
    if (error) throw error;
    return { rows: data || [], count: count ?? (data || []).length };
  };

  let rows = [];
  let total = 0;
  try {
    const res = await runPaged(PATIENT_FIELDS, true, true);
    rows = Array.isArray(res) ? res : res.rows;
    total = Array.isArray(res) ? res.length : res.count;
  } catch {
    try {
      const res = await runPaged(PATIENT_BASE_FIELDS, false, true);
      rows = Array.isArray(res) ? res : res.rows;
      total = Array.isArray(res) ? res.length : res.count;
    } catch {
      const res = await runPaged("*", false, false);
      rows = Array.isArray(res) ? res : res.rows;
      total = Array.isArray(res) ? res.length : res.count;
    }
  }
  const mapped = rows.filter((r) => includeArchived || !r.archived_at).map(mapPatientFromDB);
  return buildPaginatedResponse(mapped, all ? mapped.length : total, page, all ? Math.max(mapped.length, 1) : limit);
}

export async function fetchPatients(userId, opts = {}) {
  if (!IS_CONFIGURED()) {
    const all = (lsGet("sasyra_patients") || []).filter((p) => opts.includeArchived || !p.archivedAt);
    return buildPaginatedResponse(all, all.length, 1, 1000);
  }
  return _fetchPatients(userId, opts);
}

export async function findPatient(userId, patientId) {
  if (!IS_CONFIGURED()) {
    const list = lsGet("sasyra_patients") || [];
    return list.find(p => (p.id || p.nome) === patientId) || null;
  }
  const numericPid = Number(patientId);
  if (!Number.isFinite(numericPid)) return null;
  let { data, error } = await supabase.from("patients").select(PATIENT_FIELDS).eq("user_id", userId).eq("id", numericPid).maybeSingle();
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase.from("patients").select(PATIENT_BASE_FIELDS).eq("user_id", userId).eq("id", numericPid).maybeSingle());
  }
  if (error && error.code === "PGRST116") return null;
  if (error) throw error;
  return data ? mapPatientFromDB(data) : null;
}

export async function savePatient(userId, patient, { client = supabase } = {}) {
  assertTrialWritable();
  const useLocal = !IS_CONFIGURED() && client === supabase;
  if (useLocal) {
    const list = lsGet("sasyra_patients") || [];
    const clean = { ...patient };
    delete clean._tempId;
    const idx = list.findIndex(p => (p.id || p.nome) === (clean.id || clean.nome));
    if (idx >= 0) list[idx] = { ...list[idx], ...clean };
    else list.push(clean);
    lsSet("sasyra_patients", list);
    return clean;
  }

  const db = mapPatientToDB(patient, userId);
  const insertOrRetry = async () => {
    let { data, error } = await client.from("patients").insert(db).select(PATIENT_BASE_FIELDS).single();
    if (error && isMissingColumnError(error)) {
      const baseDb = { ...db };
      delete baseDb.assigned_modules;
      ({ data, error } = await client.from("patients").insert(baseDb).select().single());
    }
    if (error) throw error;
    return mapPatientFromDB(data);
  };

  if (!isTempRecordId(patient?.id, patient)) {
    let { data, error } = await client
      .from("patients")
      .update(db)
      .eq("id", Number(patient.id))
      .eq("user_id", userId)
      .select(PATIENT_BASE_FIELDS)
      .maybeSingle();
    if (error && isMissingColumnError(error)) {
      const baseDb = { ...db };
      delete baseDb.assigned_modules;
      ({ data, error } = await client
        .from("patients")
        .update(baseDb)
        .eq("id", Number(patient.id))
        .eq("user_id", userId)
        .select()
        .maybeSingle());
    }
    if (error) throw error;
    if (data) return mapPatientFromDB(data);
  }

  const tempKey = patient?.id != null ? String(patient.id) : null;
  const pending = tempKey ? patientSyncRegistry.get(tempKey) : null;
  if (pending) return pending;

  const insertPromise = insertOrRetry();
  if (tempKey) {
    patientSyncRegistry.set(tempKey, insertPromise);
    insertPromise.catch(() => patientSyncRegistry.delete(tempKey));
  }
  return insertPromise;
}

export async function archivePatient(userId, patientId, { client = supabase } = {}) {
  assertTrialWritable();
  const archivedAt = new Date().toISOString();
  const useLocal = !IS_CONFIGURED() && client === supabase;
  if (useLocal) {
    const list = lsGet("sasyra_patients") || [];
    lsSet("sasyra_patients", list.map(p => ((p.id || p.nome) === patientId ? { ...p, archivedAt } : p)));
    return { ok: true, archivedAt };
  }
  const numericPid = Number(patientId);
  if (!Number.isFinite(numericPid)) return { ok: false };
  const { error } = await client
    .from("patients")
    .update({ archived_at: archivedAt })
    .eq("id", numericPid)
    .eq("user_id", userId);
  if (error && isMissingColumnError(error)) {
    console.warn("[archivePatient] Coluna archived_at pendente de migração; registros preservados sem DELETE.");
    return { ok: true, archivedAt, pendingMigration: true };
  }
  if (error) throw error;
  return { ok: true, archivedAt };
}

export async function deletePatient(userId, patientId, opts = {}) {
  // Guarda COFFITO 5 anos: nunca executa DELETE físico de prontuários no banco; realiza soft-archive.
  return archivePatient(userId, patientId, opts);
}

export async function unarchivePatient(userId, patientId, { client = supabase } = {}) {
  assertTrialWritable();
  const useLocal = !IS_CONFIGURED() && client === supabase;
  if (useLocal) {
    const list = lsGet("sasyra_patients") || [];
    lsSet("sasyra_patients", list.map(p => ((p.id || p.nome) === patientId ? { ...p, archivedAt: null } : p)));
    return { ok: true, archivedAt: null };
  }
  const numericPid = Number(patientId);
  if (!Number.isFinite(numericPid)) return { ok: false };
  const { error } = await client
    .from("patients")
    .update({ archived_at: null })
    .eq("id", numericPid)
    .eq("user_id", userId);
  if (error && isMissingColumnError(error)) {
    return { ok: true, archivedAt: null, pendingMigration: true };
  }
  if (error) throw error;
  return { ok: true, archivedAt: null };
}

function mapPatientFromDB(row) {
  return {
    id: row.id,
    nome: row.nome,
    dataNasc: row.data_nasc,
    sexo: row.sexo,
    lateralidade: row.lateralidade,
    estadoCivil: row.estado_civil,
    profissao: row.profissao,
    convenio: row.convenio,
    sessoesAuth: row.sessoes_auth,
    telefone: row.telefone,
    peso: row.peso,
    altura: row.altura,
    data: row.data_cadastro?.slice(0, 10),
    hasExpress: row.has_express,
    expressDate: row.express_date,
    assignedModules: Array.isArray(row.assigned_modules) ? row.assigned_modules : ["ortopedica"],
    archivedAt: row.archived_at || null,
  };
}

function mapPatientToDB(p, userId) {
  return {
    user_id: userId,
    nome: p.nome,
    data_nasc: p.dataNasc || null,
    sexo: p.sexo || null,
    lateralidade: p.lateralidade || null,
    estado_civil: p.estadoCivil || null,
    profissao: p.profissao || null,
    convenio: p.convenio || null,
    sessoes_auth: p.sessoesAuth || null,
    telefone: p.telefone || null,
    peso: p.peso || null,
    altura: p.altura || null,
    has_express: p.hasExpress || false,
    express_date: p.expressDate || null,
    assigned_modules: Array.isArray(p.assignedModules) && p.assignedModules.length > 0 ? p.assignedModules : ["ortopedica"],
  };
}

// ════════════════════════════════════════════════════════════
// ASSESSMENTS (com normalized sub-tables)
// ════════════════════════════════════════════════════════════

const ASSESSMENT_BASE_FIELDS = ` id, user_id, patient_id, data, queixa, queixa_key, local_dor, carater_dor,
  tempo_dor, melhora, piora, hda, comorbid, antec, meds,
  yellow_flags, selected_red_flags, eva_mov, eva_rep, avds, obj_trat,
  nivel_ati, postura, marcha, edema, palpacao, sensib, reflexos,
  forca, gonio, tests,
  obs, regiao, diagnostico_cinesio, vital_signs, impressao_clinica,
  auto_cif, recommended_scales, honorario, is_express, status, created_at
`;
const ASSESSMENT_FIELDS = `${ASSESSMENT_BASE_FIELDS}, ai_res, audit_trail, recorded_by, content_hash, is_locked, supersedes_id`;

async function _fetchFullAssessment(userId, assessmentId) {
  const cacheKey = `full_assessment_${assessmentId}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  let { data, error } = await supabase.from("assessments").select(ASSESSMENT_FIELDS).eq("user_id", userId).eq("id", assessmentId).single();
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase.from("assessments").select(ASSESSMENT_BASE_FIELDS).eq("user_id", userId).eq("id", assessmentId).single());
  }
  if (error) throw error;
  if (!data) return null;

  const result = mapAssessmentFromDB(data);
  cacheSet(cacheKey, result, 10000);
  return result;
}

async function _fetchAssessments(userId, patientId, { page = 1, fromDate, toDate, all = false } = {}) {
  const { limit, offset } = paginate(page, all ? MAX_PAGE_SIZE : PAGE_SIZE);
  const runPaged = async (fields, withOrder = true) => {
    if (all) {
      return await fetchAllPages((from, to) => {
        let q = supabase.from("assessments").select(fields).eq("user_id", userId);
        if (patientId) q = q.eq("patient_id", patientId);
        if (fromDate) q = q.gte("data", fromDate);
        if (toDate) q = q.lte("data", toDate);
        if (withOrder) q = q.order("data", { ascending: false }).order("id", { ascending: false });
        return q.range(from, to);
      });
    }
    let q = supabase.from("assessments").select(fields, { count: "exact" }).eq("user_id", userId);
    if (patientId) q = q.eq("patient_id", patientId);
    if (fromDate) q = q.gte("data", fromDate);
    if (toDate) q = q.lte("data", toDate);
    if (withOrder) q = q.order("data", { ascending: false }).order("id", { ascending: false });
    const { data, count, error } = await q.range(offset, offset + limit - 1);
    if (error) throw error;
    return { rows: data || [], count: count ?? (data || []).length };
  };

  let rows = [];
  let total = 0;
  try {
    const res = await runPaged(ASSESSMENT_FIELDS, true);
    rows = Array.isArray(res) ? res : res.rows;
    total = Array.isArray(res) ? res.length : res.count;
  } catch {
    try {
      const res = await runPaged(ASSESSMENT_BASE_FIELDS, true);
      rows = Array.isArray(res) ? res : res.rows;
      total = Array.isArray(res) ? res.length : res.count;
    } catch {
      const res = await runPaged("*", false);
      rows = Array.isArray(res) ? res : res.rows;
      total = Array.isArray(res) ? res.length : res.count;
    }
  }
  const mapped = rows.map(mapAssessmentFromDB);
  return buildPaginatedResponse(mapped, all ? mapped.length : total, page, all ? Math.max(mapped.length, 1) : limit);
}

export async function fetchAssessments(userId, opts = {}) {
  if (!IS_CONFIGURED()) return buildPaginatedResponse(lsGet("sasyra_assessments") || [], 0, 1, 1000);
  return _fetchAssessments(userId, null, opts);
}

export async function fetchAssessmentsByPatient(userId, patientId, opts = {}) {
  if (!IS_CONFIGURED()) {
    const all = lsGet("sasyra_assessments") || [];
    return buildPaginatedResponse(all.filter(a => a.patientId === patientId), 0, 1, 1000);
  }
  return _fetchAssessments(userId, patientId, opts);
}

export async function getFullAssessment(userId, assessmentId) {
  if (!IS_CONFIGURED()) {
    const all = lsGet("sasyra_assessments") || [];
    return all.find(a => a.id === assessmentId) || null;
  }
  return _fetchFullAssessment(userId, assessmentId);
}

function buildAssessmentDBPayloads(userId, assessment) {
  const nowIso = new Date().toISOString();
  const contentHash = assessment.contentHash || computeClinicalRecordHash({
    userId,
    patientId: assessment.patientId,
    data: assessment.data || assessment.date || nowIso.slice(0, 10),
    queixa: assessment.queixa || "",
    hda: assessment.hda || "",
    evaMov: assessment.evaMov ?? null,
    evaRep: assessment.evaRep ?? null,
    diagnosticoCinesio: assessment.diagnosticoCinesio || "",
    forca: assessment.forca || [],
    gonio: assessment.gonio || [],
    tests: assessment.tests || {},
    aiRes: assessment.aiRes || "",
  });

  const toNullableNum = (v) => {
    if (v === "" || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const basePayload = {
    user_id: userId,
    patient_id: Number(assessment.patientId),
    data: assessment.data || assessment.date || nowIso.slice(0, 10),
    queixa: assessment.queixa || null,
    queixa_key: assessment.queixaKey || null,
    local_dor: assessment.localDor || [],
    carater_dor: assessment.caraterDor || [],
    tempo_dor: assessment.tempoDor || null,
    melhora: assessment.melhora || [],
    piora: assessment.piora || [],
    hda: assessment.hda || null,
    comorbid: assessment.comorbid || [],
    antec: assessment.antec || [],
    meds: assessment.meds || null,
    yellow_flags: assessment.yellowFlagsState || [],
    selected_red_flags: assessment.selectedRedFlags || [],
    eva_mov: toNullableNum(assessment.evaMov),
    eva_rep: toNullableNum(assessment.evaRep),
    avds: assessment.avds || [],
    obj_trat: assessment.objTrat || [],
    nivel_ati: assessment.nivelAti || null,
    postura: assessment.postura || [],
    marcha: assessment.marcha || null,
    edema: assessment.edema || null,
    palpacao: assessment.palpacao || null,
    sensib: assessment.sensib || null,
    reflexos: assessment.reflexos || null,
    forca: assessment.forca || [],
    gonio: assessment.gonio || [],
    tests: assessment.tests || {},
    obs: assessment.obs || null,
    regiao: assessment.regiao || null,
    diagnostico_cinesio: assessment.diagnosticoCinesio || null,
    vital_signs: assessment.vitalSigns || {},
    impressao_clinica: assessment.impressaoClinica || null,
    auto_cif: assessment.autoCIF || [],
    recommended_scales: assessment.recommendedScales || [],
    honorario: toNullableNum(assessment.honorario),
    is_express: Boolean(assessment.isExpress),
    status: assessment.status || "complete",
  };

  const extPayload = {
    ...basePayload,
    ai_res: assessment.aiRes || null,
    audit_trail: Array.isArray(assessment.auditTrail) ? assessment.auditTrail : [],
    recorded_by: assessment.recordedBy || {},
    content_hash: contentHash,
    is_locked: true,
    supersedes_id: Number.isFinite(Number(assessment.supersedesId)) && Number(assessment.supersedesId) < 1_000_000_000_000
      ? Number(assessment.supersedesId)
      : null,
  };

  return { basePayload, extPayload, contentHash };
}

export async function saveAssessment(userId, assessment, { client = supabase } = {}) {
  assertTrialWritable();
  const useLocal = !IS_CONFIGURED() && client === supabase;
  let patientExistsInDb = null;
  if (!useLocal) {
    let resolvedPid = await resolvePatientIdForWrite(assessment.patientId, {
      userId,
      patientHint: assessment.patientHint || null,
      client,
    });
    if (resolvedPid == null) {
      throw new Error("Paciente ainda não sincronizado com o banco de dados.");
    }
    // Verifica explicitamente se o patient_id existe em public.patients para este user_id antes do INSERT
    // evitando 23503 por ID local/legado/órfão.
    try {
      const { data: ptRows, error: ptErr } = await client
        .from("patients")
        .select("id")
        .eq("id", resolvedPid)
        .eq("user_id", userId)
        .limit(1);
      if (!ptErr && Array.isArray(ptRows)) {
        patientExistsInDb = ptRows.length > 0;
        if (!patientExistsInDb) {
          const localList = lsGet("sasyra_patients") || [];
          const hint = assessment.patientHint || localList.find((p) => String(p?.id) === String(assessment.patientId) || String(p?.id) === String(resolvedPid));
          if (hint?.nome) {
            const recoveredPid = await resolvePatientIdForWrite(null, { userId, patientHint: hint, client });
            if (recoveredPid != null) {
              resolvedPid = recoveredPid;
              patientExistsInDb = true;
            }
          }
        }
      }
    } catch { /* mocks unitários podem não implementar patients.select */ }
    assessment = { ...assessment, patientId: resolvedPid };
  }

  const { basePayload, extPayload, contentHash } = buildAssessmentDBPayloads(userId, assessment);
  if (useLocal) {
    const list = lsGet("sasyra_assessments") || [];
    const entry = { ...assessment, contentHash, isLocked: true };
    list.push(entry);
    lsSet("sasyra_assessments", list);
    return entry;
  }

  // Idempotência (append-only COFFITO nº 414/2012): evita INSERT duplicado do
  // mesmo registro clínico (mesmo content_hash) já sincronizado. Se já existe,
  // retorna o existente em vez de criar cópia — prevenindo 409 de constraints
  // únicas sem violar a imutabilidade (que proíbe UPDATE direto).
  if (contentHash) {
    try {
      const { data: existingRows } = await client
        .from("assessments")
        .select(ASSESSMENT_FIELDS)
        .eq("user_id", userId)
        .eq("content_hash", contentHash)
        .limit(1);
      if (Array.isArray(existingRows) && existingRows.length > 0) {
        return { ...assessment, ...mapAssessmentFromDB(existingRows[0]), contentHash, isLocked: true };
      }
    } catch { /* content_hash pode não existir em schema antigo — segue para INSERT */ void 0; }
  }

  let payloadToInsert = { ...extPayload };
  let { data, error } = await client.from("assessments").insert(payloadToInsert).select().single();
  if (error && isMissingColumnError(error)) {
    payloadToInsert = { ...basePayload };
    ({ data, error } = await client.from("assessments").insert(payloadToInsert).select().single());
    for (let attempt = 0; attempt < 6 && error && isMissingColumnError(error); attempt += 1) {
      const missingCol = extractMissingColumnName(error);
      if (!missingCol || !(missingCol in payloadToInsert)) break;
      const nextPayload = { ...payloadToInsert };
      delete nextPayload[missingCol];
      payloadToInsert = nextPayload;
      ({ data, error } = await client.from("assessments").insert(payloadToInsert).select().single());
    }
  }
  // Se supersedes_id apontar para ID local/inexistente (FK 23503), limpa supersedes_id e tenta novamente.
  if (error?.code === "23503" && payloadToInsert.supersedes_id != null) {
    const errText = `${error?.message || ""} ${error?.details || ""} ${error?.constraint || ""}`;
    if (/supersedes_id/i.test(errText)) {
      const nextPayload = { ...payloadToInsert, supersedes_id: null };
      payloadToInsert = nextPayload;
      ({ data, error } = await client.from("assessments").insert(payloadToInsert).select().single());
    }
  }
  if (error) {
    console.error("[saveAssessment] Falha no insert:", {
      code: error?.code || null,
      status: error?.status || null,
      constraint: error?.constraint || null,
      message: error?.message || null,
      details: error?.details || null,
      hint: error?.hint || null,
      patientId: assessment.patientId,
      isTempPid: isTempRecordId(assessment.patientId),
      hasUserId: Boolean(userId),
      userIdIsUuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(userId || "")),
      patientExistsInDb,
      hasSupersedesId: payloadToInsert.supersedes_id != null,
      hasHash: Boolean(contentHash),
    });
    // Verificação idempotente: se o INSERT persistiu mas .select().single() falhou/409/timeout,
    // confirma pelo content_hash ou por registro recente equivalente antes de lançar erro falso na UI.
    if (contentHash) {
      try {
        const { data: confirmed } = await client
          .from("assessments")
          .select("*")
          .eq("user_id", userId)
          .eq("content_hash", contentHash)
          .limit(1);
        if (Array.isArray(confirmed) && confirmed.length > 0) {
          return { ...assessment, ...mapAssessmentFromDB(confirmed[0]), contentHash, isLocked: true };
        }
      } catch { /* segue para verificação por paciente/data/queixa */ }
    }
    try {
      const targetPid = Number(assessment.patientId);
      if (Number.isFinite(targetPid)) {
        const { data: recentRows } = await client
          .from("assessments")
          .select("*")
          .eq("user_id", userId)
          .eq("patient_id", targetPid)
          .order("id", { ascending: false })
          .limit(3);
        const targetDate = assessment.date || assessment.data || todayBR();
        const targetQueixa = String(assessment.queixa || "").trim();
        const matched = (recentRows || []).find((r) => {
          const rDate = r.data || r.date || "";
          const rQueixa = String(r.queixa || "").trim();
          return rDate === targetDate && rQueixa === targetQueixa;
        });
        if (matched) {
          return { ...assessment, ...mapAssessmentFromDB(matched), contentHash, isLocked: true };
        }
      }
    } catch { /* segue para throw error */ }
    throw error;
  }
  return {
    ...assessment,
    ...(data ? mapAssessmentFromDB(data) : {}),
    contentHash,
    isLocked: true,
  };
}

export async function deleteAssessment() {
  // Registros clínicos são imutáveis (Resolução COFFITO nº 414/2012).
  console.warn("[deleteAssessment] Operação bloqueada: avaliações clínicas são imutáveis conforme COFFITO 414/2012.");
  return { ok: false, immutable: true };
}

function parseJsonField(val, fallback) {
  if (val == null) return fallback;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }
  return val;
}

function mapAssessmentFromDB(row) {
  const pid = row.patient_id != null && /^\d+$/.test(String(row.patient_id)) ? Number(row.patient_id) : row.patient_id;
  const localDor = parseJsonField(row.local_dor, []);
  const caraterDor = parseJsonField(row.carater_dor, []);
  const melhora = parseJsonField(row.melhora, []);
  const piora = parseJsonField(row.piora, []);
  const comorbid = parseJsonField(row.comorbid, []);
  const antec = parseJsonField(row.antec, []);
  const yellowFlags = parseJsonField(row.yellow_flags, []);
  const selectedRedFlags = parseJsonField(row.selected_red_flags, []);
  const avds = parseJsonField(row.avds, []);
  const objTrat = parseJsonField(row.obj_trat, []);
  const postura = parseJsonField(row.postura, []);
  const forca = parseJsonField(row.forca, []);
  const gonio = parseJsonField(row.gonio, []);
  const tests = parseJsonField(row.tests, {});
  const vitalSigns = parseJsonField(row.vital_signs, {});
  const autoCIF = parseJsonField(row.auto_cif, []);
  const recommendedScales = parseJsonField(row.recommended_scales, []);
  const auditTrail = parseJsonField(row.audit_trail, []);
  const recordedBy = parseJsonField(row.recorded_by, {});
  return {
    id: row.id,
    patientId: pid,
    data: row.data,
    date: row.data,
    queixa: row.queixa,
    queixaKey: row.queixa_key,
    localDor: Array.isArray(localDor) ? localDor : [],
    caraterDor: Array.isArray(caraterDor) ? caraterDor : [],
    tempoDor: row.tempo_dor,
    melhora: Array.isArray(melhora) ? melhora : [],
    piora: Array.isArray(piora) ? piora : [],
    hda: row.hda,
    comorbid: Array.isArray(comorbid) ? comorbid : [],
    antec: Array.isArray(antec) ? antec : [],
    meds: row.meds,
    yellowFlagsState: Array.isArray(yellowFlags) ? yellowFlags : [],
    selectedRedFlags: Array.isArray(selectedRedFlags) ? selectedRedFlags : [],
    evaMov: row.eva_mov,
    evaRep: row.eva_rep,
    avds: Array.isArray(avds) ? avds : [],
    objTrat: Array.isArray(objTrat) ? objTrat : [],
    nivelAti: row.nivel_ati,
    postura: Array.isArray(postura) ? postura : [],
    marcha: row.marcha,
    edema: row.edema,
    palpacao: row.palpacao,
    sensib: row.sensib,
    reflexos: row.reflexos,
    forca: Array.isArray(forca) ? forca : (forca && typeof forca === "object" ? forca : []),
    gonio: Array.isArray(gonio) ? gonio : [],
    tests: tests && typeof tests === "object" && !Array.isArray(tests) ? tests : {},
    obs: row.obs,
    regiao: row.regiao,
    diagnosticoCinesio: row.diagnostico_cinesio,
    vitalSigns: vitalSigns && typeof vitalSigns === "object" ? vitalSigns : {},
    impressaoClinica: row.impressao_clinica,
    aiRes: row.ai_res || "",
    autoCIF: Array.isArray(autoCIF) ? autoCIF : [],
    recommendedScales: Array.isArray(recommendedScales) ? recommendedScales : [],
    honorario: row.honorario,
    isExpress: row.is_express || false,
    status: row.status || "complete",
    auditTrail: Array.isArray(auditTrail) ? auditTrail : [],
    recordedBy: recordedBy && typeof recordedBy === "object" ? recordedBy : {},
    contentHash: row.content_hash || null,
    isLocked: row.is_locked ?? true,
    supersedesId: row.supersedes_id || null,
    createdAt: row.created_at || null,
  };
}

// ════════════════════════════════════════════════════════════
// LOGS (paginated)
// ════════════════════════════════════════════════════════════

const LOG_BASE_FIELDS = `id, user_id, patient_id, data, eva, procedimentos, resposta, evolucao, metas, escalas, escala_data, pa, adms, mrcs, sessao_num, spo2, glucose, heart_rate, is_express_vital, created_at`;
const LOG_FIELDS = `${LOG_BASE_FIELDS}, module_id, recorded_at, recorded_by, content_hash, extra_data, is_locked`;

async function _fetchLogs(userId, patientId, { page = 1, fromDate, toDate, all = false } = {}) {
  const { limit, offset } = paginate(page, all ? MAX_PAGE_SIZE : PAGE_SIZE);
  const runPaged = async (fields, withOrder = true) => {
    if (all) {
      return await fetchAllPages((from, to) => {
        let q = supabase.from("logs").select(fields).eq("user_id", userId);
        if (patientId) q = q.eq("patient_id", patientId);
        if (fromDate) q = q.gte("data", fromDate);
        if (toDate) q = q.lte("data", toDate);
        if (withOrder) q = q.order("data", { ascending: false }).order("id", { ascending: false });
        return q.range(from, to);
      });
    }
    let q = supabase.from("logs").select(fields, { count: "exact" }).eq("user_id", userId);
    if (patientId) q = q.eq("patient_id", patientId);
    if (fromDate) q = q.gte("data", fromDate);
    if (toDate) q = q.lte("data", toDate);
    if (withOrder) q = q.order("data", { ascending: false }).order("id", { ascending: false });
    const { data, count, error } = await q.range(offset, offset + limit - 1);
    if (error) throw error;
    return { rows: data || [], count: count ?? (data || []).length };
  };

  let rows = [];
  let total = 0;
  try {
    const res = await runPaged(LOG_FIELDS, true);
    rows = Array.isArray(res) ? res : res.rows;
    total = Array.isArray(res) ? res.length : res.count;
  } catch {
    try {
      const res = await runPaged(LOG_BASE_FIELDS, true);
      rows = Array.isArray(res) ? res : res.rows;
      total = Array.isArray(res) ? res.length : res.count;
    } catch {
      const res = await runPaged("*", false);
      rows = Array.isArray(res) ? res : res.rows;
      total = Array.isArray(res) ? res.length : res.count;
    }
  }
  const mapped = rows.map(mapLogFromDB);
  return buildPaginatedResponse(mapped, all ? mapped.length : total, page, all ? Math.max(mapped.length, 1) : limit);
}

export async function fetchLogs(userId, opts = {}) {
  if (!IS_CONFIGURED()) return buildPaginatedResponse(lsGet("sasyra_logs") || [], 0, 1, 1000);
  return _fetchLogs(userId, null, opts);
}

export async function fetchLogsByPatient(userId, patientId, opts = {}) {
  if (!IS_CONFIGURED()) {
    const all = lsGet("sasyra_logs") || [];
    return buildPaginatedResponse(all.filter(l => l.patientId === patientId), 0, 1, 1000);
  }
  return _fetchLogs(userId, patientId, opts);
}

export async function saveLog(userId, log, { client = supabase } = {}) {
  assertTrialWritable();
  const recordedAt = log.recordedAt || new Date().toISOString();
  const moduleId = log.moduleId || "ortopedica";
  const useLocal = !IS_CONFIGURED() && client === supabase;

  let patientId = log.patientId;
  if (!useLocal) {
    const resolvedPid = await resolvePatientIdForWrite(log.patientId);
    if (resolvedPid == null) {
      throw new Error("Paciente ainda não sincronizado com o banco de dados.");
    }
    patientId = resolvedPid;
  }

  const contentHash = log.contentHash || computeClinicalRecordHash({
    userId,
    patientId,
    moduleId,
    data: log.data || recordedAt.slice(0, 10),
    eva: log.eva ?? null,
    procedimentos: log.procedimentos || [],
    resposta: log.resposta || "",
    evolucao: log.evolucao || "",
    metas: log.metas || "",
    recordedAt,
    recordedBy: log.recordedBy || {},
  });

  if (useLocal) {
    const list = lsGet("sasyra_logs") || [];
    const entry = { ...log, moduleId, recordedAt, contentHash, isLocked: true };
    list.unshift(entry);
    lsSet("sasyra_logs", list);
    return entry;
  }

  const baseDb = mapLogToDB({ ...log, patientId }, userId);

  const extDb = {
    ...baseDb,
    module_id: moduleId,
    recorded_at: recordedAt,
    recorded_by: log.recordedBy || {},
    content_hash: contentHash,
    extra_data: { ...(log.extraData || {}), ...(baseDb.extra_data || {}) },
    is_locked: true,
  };

  // Idempotência (append-only COFFITO nº 414/2012): evita INSERT duplicado do
  // mesmo registro (mesmo content_hash). Se já existe, retorna o existente.
  if (contentHash) {
    try {
      const { data: existingRows } = await client
        .from("logs")
        .select(LOG_FIELDS)
        .eq("user_id", userId)
        .eq("content_hash", contentHash)
        .limit(1);
      if (Array.isArray(existingRows) && existingRows.length > 0) {
        return { ...log, ...mapLogFromDB(existingRows[0]), moduleId, recordedAt, contentHash, isLocked: true };
      }
    } catch { /* content_hash pode não existir em schema antigo — segue para INSERT */ void 0; }
  }

  // Append-only: evoluções clínicas NUNCA sofrem UPDATE após gravadas (COFFITO nº 414/2012)
  let { data, error } = await client.from("logs").insert(extDb).select().single();
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await client.from("logs").insert(baseDb).select().single());
  }
  if (error) throw error;
  return {
    ...log,
    ...(data ? mapLogFromDB(data) : {}),
    moduleId,
    recordedAt,
    contentHash,
    isLocked: true,
  };
}

export async function deleteLog() {
  // Registros clínicos são imutáveis (Resolução COFFITO nº 414/2012).
  console.warn("[deleteLog] Operação bloqueada: evoluções registradas são imutáveis conforme COFFITO 414/2012.");
  return { ok: false, immutable: true };
}

function mapLogFromDB(row) {
  // Campos neurológicos são persistidos em `extra_data` (coluna JSONB) pelo
  // `useClinicalEnhancer`/`saveLog`. Ao ler de volta do Supabase, re-elevamos
  // para o nível superior para que histórico/relatório exibam TUDO preenchido.
  let rawExtra = row.extra_data;
  if (typeof rawExtra === "string") {
    try { rawExtra = JSON.parse(rawExtra); } catch { rawExtra = {}; }
  }
  const extra = rawExtra && typeof rawExtra === "object" ? rawExtra : {};
  return {
    id: row.id,
    patientId: row.patient_id,
    data: row.data,
    eva: row.eva,
    procedimentos: row.procedimentos || [],
    resposta: row.resposta,
    evolucao: row.evolucao,
    metas: row.metas,
    escalas: row.escalas,
    escalaData: row.escala_data || null,
    pa: row.pa,
    adms: row.adms || [],
    mrcs: row.mrcs || [],
    sessaoNum: row.sessao_num,
    spo2: row.spo2,
    glucose: row.glucose,
    heartRate: row.heart_rate,
    isExpressVital: row.is_express_vital || false,
    moduleId: row.module_id || "ortopedica",
    recordedAt: row.recorded_at || row.created_at || null,
    recordedBy: row.recorded_by || null,
    contentHash: row.content_hash || null,
    extraData: row.extra_data || null,
    fadiga: extra.fadiga ?? null,
    tonusHoje: extra.tonusHoje ?? null,
    toleranciaOrtostatica: extra.toleranciaOrtostatica ?? null,
    queixaDia: extra.queixaDia ?? null,
    fadigaCentral: Array.isArray(extra.fadigaCentral) ? extra.fadigaCentral : [],
    masSession: extra.masSession && typeof extra.masSession === "object" ? extra.masSession : null,
    structuredDetails: extra.structuredDetails && typeof extra.structuredDetails === "object" ? extra.structuredDetails : {},
    guidedChecklist: Array.isArray(extra.guidedChecklist) ? extra.guidedChecklist : [],
    phaseWorked: extra.phaseWorked || "",
    photos: extra.photos && typeof extra.photos === "object" ? extra.photos : {},
    isLocked: row.is_locked ?? true,
  };
}

function mapLogToDB(l, userId) {
  const extraData = {
    ...(l.extraData && typeof l.extraData === "object" ? l.extraData : {}),
    ...(l.structuredDetails && Object.keys(l.structuredDetails).length > 0 ? { structuredDetails: l.structuredDetails } : {}),
    ...(Array.isArray(l.guidedChecklist) && l.guidedChecklist.length > 0 ? { guidedChecklist: l.guidedChecklist } : {}),
    ...(l.phaseWorked ? { phaseWorked: l.phaseWorked } : {}),
    ...(l.photos && Object.keys(l.photos).length > 0 ? { photos: l.photos } : {}),
  };
  return {
    user_id: userId,
    patient_id: Number(l.patientId),
    data: l.data || todayBR(),
    eva: l.eva ?? null,
    procedimentos: l.procedimentos || [],
    resposta: l.resposta || null,
    evolucao: l.evolucao || null,
    metas: l.metas || null,
    escalas: l.escalas || null,
    escala_data: l.escalaData || null,
    pa: l.pa || null,
    adms: l.adms || [],
    mrcs: l.mrcs || [],
    sessao_num: l.sessaoNum ?? null,
    spo2: l.spo2 || null,
    glucose: l.glucose || null,
    heart_rate: l.heartRate || null,
    is_express_vital: l.isExpressVital || false,
    ...(Object.keys(extraData).length > 0 ? { extra_data: extraData } : {}),
  };
}

// ════════════════════════════════════════════════════════════
// APPOINTMENTS (paginated, filtered)
// ════════════════════════════════════════════════════════════

export async function fetchAppointments(userId, { page = 1, fromDate, toDate, status } = {}) {
  if (!IS_CONFIGURED()) return buildPaginatedResponse(lsGet("sasyra_appointments") || [], 0, 1, 1000);
  const { limit, offset } = paginate(page);
  let query = supabase.from("appointments").select("*", { count: "exact" }).eq("user_id", userId);
  if (fromDate) query = query.gte("date", fromDate);
  if (toDate) query = query.lte("date", toDate);
  if (status) query = query.eq("status", status);
  const { data, count, error } = await query.order("date", { ascending: true }).order("start_time", { ascending: true }).range(offset, offset + limit - 1);
  if (error) throw error;
  return buildPaginatedResponse(data, count, page, limit);
}

export async function saveAppointment(userId, apt) {
  assertTrialWritable();
  if (!IS_CONFIGURED()) {
    const list = lsGet("sasyra_appointments") || [];
    const idx = list.findIndex(a => a.id === apt.id);
    if (idx >= 0) list[idx] = { ...list[idx], ...apt };
    else list.push(apt);
    lsSet("sasyra_appointments", list);
    return apt;
  }
  const db = { user_id: userId, ...apt };
  delete db.id;
  if (apt.id && !apt._tempId) {
    await supabase.from("appointments").update(db).eq("id", apt.id).eq("user_id", userId);
    return apt;
  }
  const { data, error } = await supabase.from("appointments").insert(db).select().single();
  if (error) throw error;
  return data;
}

// ════════════════════════════════════════════════════════════
// SUBSCRIPTION (cached)
// ════════════════════════════════════════════════════════════

export async function fetchSubscription(userId) {
  if (!IS_CONFIGURED()) return lsGet("sasyra_subscription");

  const cacheKey = `sub_${userId}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const { data, error } = await supabase.from("subscriptions").select("*").eq("user_id", userId).single();
  if (error && error.code === "PGRST116") return null;
  if (error) throw error;
  const result = data ? {
    plan: data.plan,
    startDate: data.start_date,
    nextBilling: data.next_billing,
    billing: data.billing,
    invoices: [],
    extraUsers: data.extra_users || [],
    aiAnalysesUsed: data.ai_analyses_used,
    aiPeriodStart: data.ai_period_start,
    aiExpansion: data.ai_expansion || null,
  } : null;

  cacheSet(cacheKey, result, 30000);
  return result;
}

export async function upsertSubscription(userId, sub) {
  if (!IS_CONFIGURED()) { lsSet("sasyra_subscription", sub); return; }
  cache.delete(`sub_${userId}`);
  const { error } = await supabase.from("subscriptions").upsert({
    user_id: userId, plan: sub.plan, billing: sub.billing,
    start_date: sub.startDate, next_billing: sub.nextBilling,
    ai_analyses_used: sub.aiAnalysesUsed || 0, ai_period_start: sub.aiPeriodStart,
    ai_expansion: sub.aiExpansion || null, extra_users: sub.extraUsers || [],
  }, { onConflict: "user_id" });
  if (error) throw error;
}

// ════════════════════════════════════════════════════════════
// MODULE DATA (per-module typed tables)
// ════════════════════════════════════════════════════════════

const MODULE_TABLES = {
  neuro: "neuro_data",
  pediatria: "ped_data",
  crossfit: "cf_data",
  nutricao: "nutri_data",
  terapiaOcupacional: "to_data",
};

export async function fetchModuleData(userId, patientId, module) {
  const table = MODULE_TABLES[module];
  if (!table) {
    // Fallback: localStorage for unknown modules
    const key = `${module}_data_${patientId}`;
    return lsGet(key) || {};
  }
  if (!IS_CONFIGURED()) {
    const key = `${module}_data_${patientId}`;
    return lsGet(key) || {};
  }
  const { data, error } = await supabase.from(table).select("*").eq("user_id", userId).eq("patient_id", patientId).single();
  if (error && error.code === "PGRST116") return {};
  if (error) throw error;
  return data || {};
}

export async function saveModuleData(userId, patientId, module, data) {
  assertTrialWritable();
  const table = MODULE_TABLES[module];
  if (!table) {
    const key = `${module}_data_${patientId}`;
    lsSet(key, data);
    return;
  }
  if (!IS_CONFIGURED()) {
    const key = `${module}_data_${patientId}`;
    lsSet(key, data);
    return;
  }
  const { error } = await supabase.from(table).upsert({
    user_id: userId,
    patient_id: patientId,
    ...data,
  }, { onConflict: "user_id,patient_id" });
  if (error) throw error;
}

function mergeModulePayloads(localData, remoteData) {
  const localObj = localData && typeof localData === "object" ? localData : {};
  const remoteObj = remoteData && typeof remoteData === "object" ? remoteData : {};
  const localHasKeys = Object.keys(localObj).length > 0;
  const remoteHasKeys = Object.keys(remoteObj).length > 0;
  if (!remoteHasKeys) return localObj;
  if (!localHasKeys) return remoteObj;

  const localTs = Date.parse(localObj.updatedAt || "") || 0;
  const remoteTs = Date.parse(remoteObj.updatedAt || "") || 0;
  const primary = remoteTs >= localTs ? remoteObj : localObj;
  const secondary = remoteTs >= localTs ? localObj : remoteObj;

  const merged = { ...secondary, ...primary };
  if ((!Array.isArray(merged.savedScales) || merged.savedScales.length === 0) && Array.isArray(secondary.savedScales) && secondary.savedScales.length > 0) {
    merged.savedScales = secondary.savedScales;
  }
  if ((!Array.isArray(merged.assessmentHistory) || merged.assessmentHistory.length === 0) && Array.isArray(secondary.assessmentHistory) && secondary.assessmentHistory.length > 0) {
    merged.assessmentHistory = secondary.assessmentHistory;
  }
  return merged;
}

export async function fetchModuleJsonData(userId, patientId, module) {
  if (!patientId) return {};
  const lsKey = `${module}_data_${patientId}`;
  const localData = lsGet(lsKey) || {};
  const numericPid = Number(patientId);
  if (!IS_CONFIGURED() || !userId || !Number.isFinite(numericPid)) {
    return localData;
  }
  try {
    const { data, error } = await supabase
      .from("module_data")
      .select("data, updated_at")
      .eq("user_id", userId)
      .eq("patient_id", numericPid)
      .eq("module", module)
      .maybeSingle();
    if (error) throw error;
    if (!data?.data) return localData;
    const remotePayload = {
      ...data.data,
      updatedAt: data.data.updatedAt || data.updated_at || null,
    };
    const merged = mergeModulePayloads(localData, remotePayload);
    lsSet(lsKey, merged);
    return merged;
  } catch (err) {
    console.warn(`[fetchModuleJsonData:${module}] Fallback localStorage:`, err?.message || err);
    return localData;
  }
}

export async function saveModuleJsonData(userId, patientId, module, payload) {
  assertTrialWritable();
  if (!patientId) return payload;
  const lsKey = `${module}_data_${patientId}`;
  const enriched = {
    ...(payload && typeof payload === "object" ? payload : {}),
    updatedAt: new Date().toISOString(),
  };
  lsSet(lsKey, enriched);
  const numericPid = Number(patientId);
  if (!IS_CONFIGURED() || !userId || !Number.isFinite(numericPid)) {
    return enriched;
  }
  try {
    const { error } = await supabase.from("module_data").upsert(
      {
        user_id: userId,
        patient_id: numericPid,
        module,
        data: enriched,
      },
      { onConflict: "user_id,patient_id,module" }
    );
    if (error) throw error;
  } catch (err) {
    console.warn(`[saveModuleJsonData:${module}] Erro ao persistir no Supabase:`, err?.message || err);
  }
  return enriched;
}

// ════════════════════════════════════════════════════════════
// PE DATA (specific tables: pe_assessments, pe_treinos, pe_pse_sessions)
// ════════════════════════════════════════════════════════════

export async function fetchPeAssessments(userId, patientId, { page = 1 } = {}) {
  if (!IS_CONFIGURED()) {
    const all = lsGet("pe_data") || {};
    return buildPaginatedResponse((all[patientId]?.assessments || []).sort((a, b) => b.data?.localeCompare(a.data)), 0, 1, 1000);
  }
  const { limit, offset } = paginate(page);
  const { data, count, error } = await supabase.from("pe_assessments")
    .select("*", { count: "exact" }).eq("user_id", userId).eq("patient_id", patientId)
    .order("data", { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return buildPaginatedResponse(data, count, page, limit);
}

export async function fetchPeTreinos(userId, patientId, { page = 1 } = {}) {
  if (!IS_CONFIGURED()) {
    const all = lsGet("pe_data") || {};
    return buildPaginatedResponse((all[patientId]?.treinos || []).sort((a, b) => b.dataPrescricao?.localeCompare(a.dataPrescricao)), 0, 1, 1000);
  }
  const { limit, offset } = paginate(page);
  const { data, count, error } = await supabase.from("pe_treinos")
    .select("*", { count: "exact" }).eq("user_id", userId).eq("patient_id", patientId)
    .order("data_prescricao", { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return buildPaginatedResponse(data, count, page, limit);
}

export async function fetchPePseSessions(userId, patientId) {
  if (!IS_CONFIGURED()) {
    const all = lsGet("pe_data") || {};
    return all[patientId]?.pse || [];
  }
  const { data, error } = await supabase.from("pe_pse_sessions")
    .select("*").eq("user_id", userId).eq("patient_id", patientId).order("data", { ascending: false });
  if (error) throw error;
  return data || [];
}

// ════════════════════════════════════════════════════════════
// PATIENT ACCESS & PLANS
// ════════════════════════════════════════════════════════════

export async function fetchPatientAccess(userId) {
  if (!IS_CONFIGURED()) return lsGet("sasyra_patient_access") || {};
  const { data, error } = await supabase.from("patient_access").select("*").eq("user_id", userId);
  if (error) throw error;
  const map = {};
  for (const row of data || []) map[row.patient_id] = { code: row.code, createdAt: row.created_at, views: row.views, lastView: row.last_view };
  return map;
}

export async function savePatientAccess(userId, patientId, accessData) {
  assertTrialWritable();
  if (!IS_CONFIGURED()) {
    const map = lsGet("sasyra_patient_access") || {};
    map[patientId] = accessData;
    lsSet("sasyra_patient_access", map);
    return;
  }
  await supabase.from("patient_access").upsert({
    user_id: userId, patient_id: patientId,
    code: accessData.code, views: accessData.views || 0,
    last_view: accessData.lastView || null,
  }, { onConflict: "user_id,patient_id" });
}

// ════════════════════════════════════════════════════════════
// TRANSACOES (paginated)
// ════════════════════════════════════════════════════════════

export async function fetchTransacoes(userId, { page = 1, fromDate, toDate, type } = {}) {
  if (!IS_CONFIGURED()) {
    return {
      pagamentos: lsGet("sasyra_pagamentos") || {},
      valoresPaciente: lsGet("sasyra_valores_paciente") || {},
      despesas: lsGet("sasyra_despesas") || [],
    };
  }
  const { limit, offset } = paginate(page);
  let query = supabase.from("transacoes").select("*", { count: "exact" }).eq("user_id", userId);
  if (fromDate) query = query.gte("data", fromDate);
  if (toDate) query = query.lte("data", toDate);
  if (type) query = query.eq("type", type);
  const { data, count, error } = await query.order("data", { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return buildPaginatedResponse(data, count, page, limit);
}

// ════════════════════════════════════════════════════════════
// AUTH
// ════════════════════════════════════════════════════════════

export async function signUp(email, password, profile) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  if (data.user) {
    await supabase.from("profiles").insert({
      id: data.user.id, nome: profile.nome, email, prof: profile.prof, crefito: profile.crefito || null,
    });
    await supabase.from("subscriptions").insert({ user_id: data.user.id, plan: "start", billing: "monthly" });
  }
  return data;
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() { await supabase.auth.signOut(); }

export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

export async function getProfile(userId) {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).single();
  if (error) return null;
  return data ? { nome: data.nome, email: data.email, prof: data.prof, crefito: data.crefito } : null;
}

// ════════════════════════════════════════════════════════════
// SYNC localStorage → Supabase
// ════════════════════════════════════════════════════════════

export async function syncLocalToSupabase(userId) {
  if (!IS_CONFIGURED()) return { ok: false, reason: "Supabase not configured" };

  const result = await supabase.rpc("sasyra_migrate_from_localstorage", {
    p_user_id: userId,
    p_data: JSON.parse(JSON.stringify({
      patients: lsGet("sasyra_patients") || [],
      assessments: lsGet("sasyra_assessments") || [],
      logs: lsGet("sasyra_logs") || [],
    })),
  });

  return result.data || { ok: true, message: "Migration triggered" };
}

// ════════════════════════════════════════════════════════════
// IN-MEMORY CACHE CLEAR & RESGATE INTEGRAL (LGPD / COFFITO)
// ════════════════════════════════════════════════════════════

export function clearCache() { cache.clear(); }

async function fetchAllPages(buildRangeQuery, pageSize = MAX_PAGE_SIZE) {
  const allRows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildRangeQuery(offset, offset + pageSize - 1);
    if (error) throw error;
    const batch = Array.isArray(data) ? data : [];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return allRows;
}

async function fetchAllWithFieldFallback(client, table, extFields, baseFields, userId, orderCol = "id") {
  try {
    return await fetchAllPages((from, to) =>
      client
        .from(table)
        .select(extFields)
        .eq("user_id", userId)
        .order(orderCol, { ascending: false })
        .range(from, to)
    );
  } catch (err) {
    if (isMissingColumnError(err)) {
      try {
        return await fetchAllPages((from, to) =>
          client
            .from(table)
            .select(baseFields)
            .eq("user_id", userId)
            .order(orderCol, { ascending: false })
            .range(from, to)
        );
      } catch {
        // Fallback final sem depender de lista fixa de colunas
      }
    }
    return await fetchAllPages((from, to) =>
      client
        .from(table)
        .select("*")
        .eq("user_id", userId)
        .range(from, to)
    );
  }
}

/**
 * Resgata 100% dos registros clínicos do titular diretamente do Supabase (sem paginação de 50 e sem paywall),
 * garantindo portabilidade LGPD Art. 18 e guarda COFFITO de 5 anos mesmo em navegador limpo / pós-cancelamento.
 */
export async function fetchAllCloudClinicalData(userId, { client = supabase } = {}) {
  const empty = {
    source: "localStorage",
    fetchedAt: new Date().toISOString(),
    profile: null,
    patients: [],
    assessments: [],
    logs: [],
    moduleData: [],
    aiAnalyses: [],
    addenda: [],
  };

  if (!userId || (!IS_CONFIGURED() && client === supabase)) {
    return empty;
  }

  const [
    profileRes,
    rawPatients,
    rawAssessments,
    rawLogs,
    rawModuleData,
    rawAiAnalyses,
    rawAddenda,
  ] = await Promise.all([
    client.from("profiles").select("nome, email, prof, crefito").eq("id", userId).maybeSingle().catch(() => ({ data: null })),
    fetchAllWithFieldFallback(client, "patients", PATIENT_FIELDS, PATIENT_BASE_FIELDS, userId, "nome").catch(() => []),
    fetchAllWithFieldFallback(client, "assessments", ASSESSMENT_FIELDS, ASSESSMENT_BASE_FIELDS, userId, "id").catch(() => []),
    fetchAllWithFieldFallback(client, "logs", LOG_FIELDS, LOG_BASE_FIELDS, userId, "id").catch(() => []),
    fetchAllPages((from, to) =>
      client.from("module_data").select("patient_id, module, data, updated_at").eq("user_id", userId).range(from, to)
    ).catch(() => []),
    fetchAllPages((from, to) =>
      client.from("ai_analyses").select("id, patient_id, module_id, specialty_id, model, input_tokens, output_tokens, response_text, created_at").eq("user_id", userId).order("created_at", { ascending: false }).range(from, to)
    ).catch(() => []),
    fetchAllPages((from, to) =>
      client.from("clinical_addenda").select("id, patient_id, target_type, target_id, module_id, reason, content, recorded_by, content_hash, created_at").eq("user_id", userId).order("created_at", { ascending: false }).range(from, to)
    ).catch(() => []),
  ]);

  return {
    source: "supabase",
    fetchedAt: new Date().toISOString(),
    profile: profileRes?.data || null,
    patients: rawPatients.map(mapPatientFromDB),
    assessments: rawAssessments.map(mapAssessmentFromDB),
    logs: rawLogs.map(mapLogFromDB),
    moduleData: rawModuleData.map((row) => ({
      patientId: row.patient_id,
      module: row.module,
      data: row.data || {},
      updatedAt: row.updated_at || null,
    })),
    aiAnalyses: rawAiAnalyses.map((row) => ({
      id: row.id,
      patientId: row.patient_id,
      moduleId: row.module_id,
      specialtyId: row.specialty_id,
      model: row.model,
      inputTokens: row.input_tokens || 0,
      outputTokens: row.output_tokens || 0,
      responseText: row.response_text || "",
      createdAt: row.created_at || null,
    })),
    addenda: rawAddenda.map((row) => ({
      id: row.id,
      patientId: row.patient_id,
      targetType: row.target_type,
      targetId: row.target_id,
      moduleId: row.module_id,
      reason: row.reason || "",
      content: row.content || "",
      recordedBy: row.recorded_by || {},
      contentHash: row.content_hash || null,
      createdAt: row.created_at || null,
    })),
  };
}

/**
 * Busca leve somente-leitura para indicar na lista de pacientes quais IDs possuem
 * análise por IA salva na nuvem (`ai_analyses` ou `module_data.data.aiRes`),
 * inclusive registros legados.
 */
export async function fetchAiPresenceMap(userId, { client = supabase } = {}) {
  const map = {};
  if (!userId || (!IS_CONFIGURED() && client === supabase)) return map;
  const addEntry = (pid, mod) => {
    if (pid === undefined || pid === null) return;
    const key = String(pid);
    if (!map[key]) map[key] = { modules: [], any: false };
    map[key].any = true;
    if (mod && !map[key].modules.includes(mod)) map[key].modules.push(mod);
  };
  try {
    const [aiRes, modRes] = await Promise.all([
      client.from("ai_analyses").select("patient_id, module_id, specialty_id, response_text").eq("user_id", userId),
      client.from("module_data").select("patient_id, module, data").eq("user_id", userId),
    ]);
    for (const row of aiRes?.data || []) {
      if (String(row?.response_text || "").trim()) {
        addEntry(row.patient_id, row.module_id || row.specialty_id || "");
      }
    }
    for (const row of modRes?.data || []) {
      const d = row?.data;
      if (d && typeof d === "object" && String(d.aiRes || "").trim()) {
        addEntry(row.patient_id, row.module || "");
      }
    }
  } catch { /* fallback silencioso — lista continua funcionando */ }
  return map;
}
