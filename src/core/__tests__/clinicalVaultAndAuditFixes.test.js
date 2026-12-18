import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mockStore = {};
const mockLocalStorage = {
  getItem: (key) => (key in mockStore ? mockStore[key] : null),
  setItem: (key, val) => { mockStore[key] = String(val); },
  removeItem: (key) => { delete mockStore[key]; },
  clear: () => { Object.keys(mockStore).forEach((k) => delete mockStore[k]); },
  get length() { return Object.keys(mockStore).length; },
  key: (i) => Object.keys(mockStore)[i] ?? null,
};
vi.stubGlobal("localStorage", mockLocalStorage);

import {
  sha256Hex,
  computeClinicalRecordHash,
  formatShortHash,
} from "../../utils/integrityHash.js";
import {
  savePatient,
  archivePatient,
  saveAssessment,
  deleteAssessment,
  saveLog,
  deleteLog,
  fetchAllCloudClinicalData,
} from "../../data/supabaseService.js";
import {
  collectAllClinicalRecordsFromCloud,
  buildCompleteDossierHTML,
} from "../reports/fullBackupExport.js";
import { verifyAuthAndQuota } from "../../../server/authQuotaService.js";
import { handleWorkerRequest } from "../../../worker/index.js";

const ROOT = process.cwd();

function createCloudTestClient(seed = {}) {
  const ops = [];
  const tables = {
    profiles: seed.profiles || [{ id: "u-1", nome: "Dra. Helena Silva", email: "helena@clinica.br", prof: "fisio", crefito: "CREFITO-3/999888-F" }],
    patients: seed.patients || [],
    assessments: seed.assessments || [],
    logs: seed.logs || [],
    module_data: seed.module_data || [],
    ai_analyses: seed.ai_analyses || [],
    clinical_addenda: seed.clinical_addenda || [],
  };
  let nextId = seed.nextId || 100;

  const from = (table) => {
    const state = { filters: [], rangeArgs: null, action: "select", payload: null };

    const applyFilters = (rows) => {
      return rows.filter((row) =>
        state.filters.every(([op, col, val]) => {
          if (op === "eq") return String(row[col]) === String(val);
          if (op === "is") return row[col] === val;
          return true;
        })
      );
    };

    const execute = async () => {
      const list = tables[table] || [];
      if (state.action === "insert") {
        const rec = { id: nextId++, created_at: "2026-12-15T18:00:00Z", ...state.payload };
        list.push(rec);
        tables[table] = list;
        ops.push({ table, action: "insert", record: rec });
        return { data: rec, error: null };
      }
      if (state.action === "update") {
        let updated = null;
        tables[table] = list.map((row) => {
          const match = state.filters.every(([, col, val]) => String(row[col]) === String(val));
          if (!match) return row;
          updated = { ...row, ...state.payload };
          return updated;
        });
        ops.push({ table, action: "update", payload: state.payload, matched: Boolean(updated) });
        return { data: updated, error: null };
      }
      if (state.action === "delete") {
        ops.push({ table, action: "delete" });
        return { data: null, error: null };
      }
      let matched = applyFilters(list);
      if (state.rangeArgs) {
        const [fromIdx, toIdx] = state.rangeArgs;
        matched = matched.slice(fromIdx, toIdx + 1);
      }
      return { data: matched, error: null };
    };

    const builder = {
      select: () => builder,
      insert: (payload) => { state.action = "insert"; state.payload = payload; return builder; },
      update: (payload) => { state.action = "update"; state.payload = payload; return builder; },
      delete: () => { state.action = "delete"; return builder; },
      eq: (col, val) => { state.filters.push(["eq", col, val]); return builder; },
      is: (col, val) => { state.filters.push(["is", col, val]); return builder; },
      order: () => builder,
      range: (fromIdx, toIdx) => { state.rangeArgs = [fromIdx, toIdx]; return builder; },
      single: async () => {
        const res = await execute();
        return { data: Array.isArray(res.data) ? (res.data[0] || null) : res.data, error: res.error };
      },
      maybeSingle: async () => {
        const res = await execute();
        return { data: Array.isArray(res.data) ? (res.data[0] || null) : res.data, error: res.error };
      },
      then: (resolvePromise, rejectPromise) => execute().then(resolvePromise, rejectPromise),
    };
    return builder;
  };

  return { from, tables, ops };
}

describe("Blindagem de Prontuários em Nuvem, Imutabilidade COFFITO e Correções P0/P1", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("gera SHA-256 determinístico e detecta qualquer alteração clínica", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    const h1 = computeClinicalRecordHash({ patientId: 7, eva: 5, queixa: "Lombalgia", mods: ["ortopedica"] });
    const h2 = computeClinicalRecordHash({ mods: ["ortopedica"], queixa: "Lombalgia", eva: 5, patientId: 7 });
    const tampered = computeClinicalRecordHash({ patientId: 7, eva: 6, queixa: "Lombalgia", mods: ["ortopedica"] });

    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(tampered).not.toBe(h1);
    expect(formatShortHash(h1, 8)).toBe(h1.slice(0, 8).toUpperCase());
  });

  it("savePatient faz INSERT para IDs temporários (Date.now / _tempId) e archivePatient preserva registros sem DELETE", async () => {
    const client = createCloudTestClient();
    const created = await savePatient("u-1", { id: Date.now(), nome: "João Silva", _tempId: true }, { client });
    expect(created.id).toBe(100);
    expect(client.ops.some((o) => o.table === "patients" && o.action === "insert")).toBe(true);

    const updated = await savePatient("u-1", { id: 100, nome: "João da Silva" }, { client });
    expect(updated.nome).toBe("João da Silva");
    expect(client.ops.some((o) => o.table === "patients" && o.action === "update")).toBe(true);

    const arch = await archivePatient("u-1", 100, { client });
    expect(arch.ok).toBe(true);
    expect(client.ops.some((o) => o.table === "patients" && o.action === "delete")).toBe(false);
    expect(client.tables.patients[0].archived_at).toBeTruthy();
  });

  it("saveAssessment e saveLog gravam append-only com SHA-256 e bloqueiam exclusão destrutiva", async () => {
    const client = createCloudTestClient();
    const assessment = await saveAssessment(
      "u-1",
      { patientId: 100, queixa: "Ombro doloroso", evaMov: 7, recordedBy: { nome: "Dra. Helena", crefito: "CREFITO-3/999888-F" } },
      { client }
    );
    expect(assessment.id).toBe(100);
    expect(assessment.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(assessment.isLocked).toBe(true);

    const log = await saveLog(
      "u-1",
      { patientId: 100, moduleId: "neurologica", data: "2026-12-15", eva: 4, evolucao: "Melhora na marcha", recordedBy: { nome: "Dra. Helena", crefito: "CREFITO-3/999888-F" } },
      { client }
    );
    expect(log.id).toBe(101);
    expect(log.moduleId).toBe("neurologica");
    expect(log.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(client.ops.filter((o) => o.action === "update" || o.action === "delete")).toHaveLength(0);

    expect(await deleteAssessment("u-1", 100)).toEqual({ ok: false, immutable: true });
    expect(await deleteLog("u-1", 101)).toEqual({ ok: false, immutable: true });
  });

  it("resolve id temporário de paciente (Date.now) antes de gravar avaliação/evolução, evitando FK por corrida", async () => {
    const client = createCloudTestClient();
    const tempId = Date.now();

    const created = await savePatient("u-1", { id: tempId, nome: "Paciente Recém-criado", _tempId: true }, { client });
    expect(created.id).toBe(100);

    const assessment = await saveAssessment(
      "u-1",
      { patientId: tempId, queixa: "Ombro doloroso", evaMov: 7 },
      { client }
    );
    expect(assessment.patientId).toBe(100);
    expect(client.ops.some((o) => o.table === "assessments" && o.action === "insert" && o.record.patient_id === 100)).toBe(true);

    const log = await saveLog(
      "u-1",
      { patientId: tempId, moduleId: "ortopedica", data: "2026-12-15", eva: 4, evolucao: "Evolução inicial" },
      { client }
    );
    expect(log.patientId).toBe(100);
    expect(client.ops.some((o) => o.table === "logs" && o.action === "insert" && o.record.patient_id === 100)).toBe(true);
  });

  it("resgata 100% dos prontuários da nuvem mesmo com localStorage vazio após cancelamento (COFFITO 5 anos)", async () => {
    const client = createCloudTestClient({
      patients: [
        { id: 1, user_id: "u-1", nome: "Maria Arquivada", data_nasc: "1975-02-10", sexo: "Feminino", archived_at: "2026-12-10T10:00:00Z" },
      ],
      assessments: [
        {
          id: 11, user_id: "u-1", patient_id: 1, data: "2026-12-01",
          queixa: "Lombalgia crônica", hda: "Dor há 6 meses", eva_mov: 6, eva_rep: 2,
          content_hash: "a".repeat(64),
        },
      ],
      logs: [
        {
          id: 21, user_id: "u-1", patient_id: 1, module_id: "ortopedica",
          data: "2026-12-05", eva: 4, evolucao: "Evolução ortopédica preservada",
          recorded_at: "2026-12-05T14:30:00Z",
          recorded_by: { nome: "Dra. Helena Silva", crefito: "CREFITO-3/999888-F" },
          content_hash: "b".repeat(64),
        },
      ],
      module_data: [
        {
          user_id: "u-1", patient_id: 1, module: "cardio", updated_at: "2026-12-06T11:00:00Z",
          data: { queixaCardio: "Dispneia aos médios esforços", savedScales: [{ shortName: "NYHA", score: "Classe II" }] },
        },
      ],
      ai_analyses: [
        {
          id: 31, user_id: "u-1", patient_id: 1, module_id: "ortopedica", specialty_id: "ortopedica",
          response_text: "Plano terapêutico sugerido com metas SMART.", created_at: "2026-12-01T12:00:00Z",
        },
      ],
    });

    localStorage.clear(); // Simula dispositivo novo / cache 100% limpo
    const bundle = await collectAllClinicalRecordsFromCloud({
      userId: "u-1",
      fetchCloudFn: (uid) => fetchAllCloudClinicalData(uid, { client }),
    });

    expect(bundle.totalPatients).toBe(1);
    expect(bundle.totalAssessments).toBe(2);
    expect(bundle.totalEvolutions).toBe(1);
    expect(bundle.bundleIntegrityHash).toMatch(/^[a-f0-9]{64}$/);

    const html = buildCompleteDossierHTML(bundle);
    expect(html).toContain("Maria Arquivada");
    expect(html).toContain("Arquivado em");
    expect(html).toContain("Lombalgia crônica");
    expect(html).toContain("Evolução ortopédica preservada");
    expect(html).toContain("Dispneia aos médios esforços");
    expect(html).toContain("CREFITO-3/999888-F");
    expect(html).toContain("Selo SHA-256 do Dossiê");
  });

  it("bloqueia geração de IA para conta cancelada e corrige /api/tokens + auth obrigatória no checkout", async () => {
    const canceledSupabase = {
      auth: { getUser: async () => ({ data: { user: { id: "u-canceled", email: "c@sasyra.com" } }, error: null }) },
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { plan: "all_access", ai_analyses_used: 1, ai_period_start: "2026-12", billing_status: "canceled" },
              error: null,
            }),
          }),
        }),
      }),
    };

    const quotaRes = await verifyAuthAndQuota({
      authHeader: "Bearer jwt-ok",
      supabaseClient: canceledSupabase,
      now: new Date("2026-12-15T12:00:00Z"),
    });
    expect(quotaRes.ok).toBe(false);
    expect(quotaRes.status).toBe(403);
    expect(quotaRes.error).toMatch(/cancelada/i);

    const workerSupabase = {
      auth: { getUser: async () => ({ data: { user: { id: "u-1", email: "u@sasyra.com" } }, error: null }) },
      from: (table) => ({
        select: () => ({
          eq: async () => ({
            data: table === "ai_analyses"
              ? [{ input_tokens: 1000, output_tokens: 500, created_at: "2026-12-10T10:00:00Z" }]
              : [],
            error: null,
          }),
        }),
      }),
    };

    const tokRes = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/tokens", {
        method: "GET",
        headers: { Authorization: "Bearer valid-jwt" },
      }),
      {},
      null,
      { supabaseClient: workerSupabase }
    );
    expect(tokRes.status).toBe(200);
    const tokJson = await tokRes.json();
    expect(tokJson.allTime.totalTokens).toBe(1500);
    expect(tokJson.allTime.totalAnalyses).toBe(1);
    expect(tokJson.months[0].totalTokens).toBe(1500);

    const checkoutNoAuth = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planKey: "all_access", userId: "spoofed-id" }),
      }),
      { BILLING_PROVIDER: "asaas", BILLING_MODE: "sandbox" },
      null,
      { supabaseClient: workerSupabase }
    );
    expect(checkoutNoAuth.status).toBe(401);
  });

  it("garante ausência de Trocar Rápido, chaves de API em produção, reset de módulos e trigger SQL de imutabilidade", () => {
    const subSettings = readFileSync(resolve(ROOT, "src/screens/SubscriptionSettings.jsx"), "utf8");
    const neuro = readFileSync(resolve(ROOT, "src/screens/Neuro.jsx"), "utf8");
    const cardio = readFileSync(resolve(ROOT, "src/screens/CardioRespiratory.jsx"), "utf8");
    const prodApp = readFileSync(resolve(ROOT, "src/ProductionApp.jsx"), "utf8");
    const sqlMigration = readFileSync(resolve(ROOT, "supabase/migrations/20261215_clinical_records_immutability.sql"), "utf8");

    expect(subSettings).not.toContain("Trocar Rápido");
    expect(subSettings).not.toContain("Chaves de API — IA Direta");
    expect(subSettings).toContain("collectAllClinicalRecordsFromCloud");

    expect(neuro).toContain("resetNeuroState");
    expect(cardio).toContain("resetCardioState");
    expect(cardio).toContain("saveModuleJsonData");

    expect(prodApp).toContain("supabase.auth.signOut()");
    expect(prodApp).toContain("Modo Portabilidade (Assinatura Cancelada)");

    expect(sqlMigration).toContain("prevent_clinical_record_mutation");
    expect(sqlMigration).toContain("CREATE TABLE IF NOT EXISTS public.clinical_addenda");
    expect(sqlMigration).toContain("REVOKE UPDATE, DELETE ON");
    expect(sqlMigration).toContain("REVOKE DELETE ON public.patients FROM authenticated");
  });
});
