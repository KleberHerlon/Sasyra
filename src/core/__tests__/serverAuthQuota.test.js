import { describe, it, expect, vi } from "vitest";
import {
  extractBearerToken,
  verifyAuthAndQuota,
  recordAIUsage,
} from "../../../server/authQuotaService";

function createMockSupabase({ user = { id: "user-123" }, authError = null, subRow = null, subError = null } = {}) {
  const updates = [];
  const inserts = [];

  return {
    updates,
    inserts,
    auth: {
      getUser: vi.fn(async (token) => {
        if (authError || token !== "valid-jwt") {
          return { data: { user: null }, error: authError || new Error("invalid jwt") };
        }
        return { data: { user }, error: null };
      }),
    },
    from: vi.fn((table) => {
      if (table === "subscriptions") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({ data: subRow, error: subError }),
            }),
          }),
          update: (payload) => ({
            eq: async (col, val) => {
              updates.push({ payload, col, val });
              return { error: null };
            },
          }),
        };
      }
      if (table === "ai_analyses") {
        return {
          insert: async (payload) => {
            inserts.push(payload);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  };
}

describe("Segurança Server-Side de IA (JWT + Cota Postgres)", () => {
  it("extrai Bearer token do header Authorization corretamente", () => {
    expect(extractBearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(extractBearerToken("bearer token123")).toBe("token123");
    expect(extractBearerToken(null)).toBeNull();
    expect(extractBearerToken("Basic xyz")).toBeNull();
  });

  it("rejeita com 401 quando header Authorization falta ou JWT é inválido", async () => {
    const supabase = createMockSupabase();
    const missing = await verifyAuthAndQuota({ authHeader: "", supabaseClient: supabase });
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe(401);

    const invalid = await verifyAuthAndQuota({ authHeader: "Bearer forged-jwt", supabaseClient: supabase });
    expect(invalid.ok).toBe(false);
    expect(invalid.status).toBe(401);
  });

  it("retorna 503 se Supabase server-side não estiver configurado", async () => {
    const res = await verifyAuthAndQuota({ authHeader: "Bearer valid-jwt", supabaseClient: null });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(503);
  });

  it("ignora plano enviado pelo cliente e bloqueia 403 quando Trial expira (>7 dias) ou cota estoura", async () => {
    const now = new Date("2026-06-15T12:00:00Z");
    const monthKey = "2026-06";

    const expiredClient = createMockSupabase({
      subRow: {
        plan: "trial",
        ai_analyses_used: 1,
        ai_period_start: monthKey,
        ai_expansion: {},
        start_date: "2026-06-01T12:00:00Z", // 14 dias atrás
      },
    });
    const expRes = await verifyAuthAndQuota({ authHeader: "Bearer valid-jwt", supabaseClient: expiredClient, now });
    expect(expRes.ok).toBe(false);
    expect(expRes.status).toBe(403);
    expect(expRes.error).toContain("7 dias");

    const overQuotaClient = createMockSupabase({
      subRow: {
        plan: "especialidade_1",
        ai_analyses_used: 30,
        ai_period_start: monthKey,
        ai_expansion: { analyses: 0 },
        start_date: "2026-06-10T12:00:00Z",
      },
    });
    const overRes = await verifyAuthAndQuota({ authHeader: "Bearer valid-jwt", supabaseClient: overQuotaClient, now });
    expect(overRes.ok).toBe(false);
    expect(overRes.status).toBe(403);
    expect(overRes.error).toContain("Cota");
  });

  it("autoriza usuário válido dentro da cota e persiste consumo em subscriptions e ai_analyses", async () => {
    const now = new Date("2026-06-12T12:00:00Z");
    const supabase = createMockSupabase({
      subRow: {
        plan: "combo_2",
        ai_analyses_used: 10,
        ai_period_start: "2026-06",
        ai_expansion: { analyses: 5 },
        start_date: "2026-06-01T12:00:00Z",
      },
    });

    const auth = await verifyAuthAndQuota({ authHeader: "Bearer valid-jwt", supabaseClient: supabase, now });
    expect(auth.ok).toBe(true);
    expect(auth.quota.plan).toBe("combo_2");
    expect(auth.quota.used).toBe(10);
    expect(auth.quota.limit).toBe(65); // 60 + 5

    await recordAIUsage({
      supabaseClient: supabase,
      userId: auth.user.id,
      quota: auth.quota,
      payload: {
        specialty: "fisioterapia",
        _moduleId: "ortopedica",
        _patientId: "42",
      },
      result: {
        model: "deepseek-chat",
        inputTokens: 320,
        outputTokens: 630,
        text: "Plano clínico estruturado",
      },
    });

    expect(supabase.updates).toHaveLength(1);
    expect(supabase.updates[0].payload.ai_analyses_used).toBe(11);
    expect(supabase.updates[0].val).toBe("user-123");
    expect(supabase.inserts).toHaveLength(1);
    expect(supabase.inserts[0].module_id).toBe("ortopedica");
    expect(supabase.inserts[0].patient_id).toBe(42);
    expect(supabase.inserts[0].input_tokens).toBe(320);
    expect(supabase.inserts[0].output_tokens).toBe(630);
  });
});
