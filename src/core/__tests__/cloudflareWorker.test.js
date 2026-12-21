import { describe, it, expect, vi } from "vitest";
import { handleWorkerRequest } from "../../../worker/index.js";

function createMockSupabase({ modulesCount = 14, userId = "user-cf-1", plan = "trial", aiAnalysesRows = [] } = {}) {
  const aiInserts = [];
  const subUpdates = [];
  const billingEvents = [];
  const subUpserts = [];
  const invoices = [];

  const client = {
    aiInserts,
    subUpdates,
    billingEvents,
    subUpserts,
    invoices,
    auth: {
      getUser: vi.fn(async (token) => {
        if (token === "valid-jwt") {
          return { data: { user: { id: userId, email: "fisio@sasyra.com.br" } }, error: null };
        }
        return { data: { user: null }, error: { message: "Invalid JWT" } };
      }),
    },
    from: vi.fn((table) => {
      if (table === "specialty_modules") {
        return {
          select: vi.fn(async () => ({ count: modulesCount, error: null })),
        };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: {
                  plan,
                  ai_analyses_used: 1,
                  ai_period_start: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`,
                  ai_expansion: {},
                  start_date: new Date().toISOString(),
                },
                error: null,
              })),
            })),
          })),
          update: vi.fn((payload) => ({
            eq: vi.fn(async () => {
              subUpdates.push(payload);
              return { error: null };
            }),
          })),
          upsert: vi.fn(async (payload) => {
            subUpserts.push(payload);
            return { error: null };
          }),
        };
      }
      if (table === "ai_analyses") {
        const filters = [];
        const builder = {
          eq: (col, val) => { filters.push([col, val]); return builder; },
          order: () => builder,
          limit: () => builder,
          then: (resolve) => {
            const filtered = aiAnalysesRows.filter((r) =>
              filters.every(([col, val]) => col === "user_id" || r[col] === val)
            );
            return resolve({ data: filtered, error: null });
          },
        };
        return {
          insert: vi.fn(async (payload) => {
            aiInserts.push(payload);
            return { error: null };
          }),
          select: vi.fn(() => builder),
        };
      }
      if (table === "billing_events") {
        return {
          insert: vi.fn(async (payload) => {
            billingEvents.push(payload);
            return { error: null };
          }),
        };
      }
      if (table === "invoices") {
        return {
          insert: vi.fn(async (payload) => {
            invoices.push(payload);
            return { error: null };
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  };

  return client;
}

describe("Cloudflare Worker Entrypoint (/api/* & Static Assets SPA)", () => {
  it("responde GET /api/health confirmando runtime Cloudflare Workers e Supabase ativo", async () => {
    const supabaseClient = createMockSupabase({ modulesCount: 14 });
    const req = new Request("https://sasyra-app.workers.dev/api/health", { method: "GET" });
    const res = await handleWorkerRequest(
      req,
      { GEMINI_API_KEY: "AIza-fake-key", BILLING_PROVIDER: "asaas", BILLING_MODE: "sandbox" },
      null,
      { supabaseClient }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      status: "ok",
      runtime: "cloudflare-workers",
      provider: "gemini",
      keyConfigured: true,
      supabaseAuthConfigured: true,
      supabaseConnected: true,
      modulesCount: 14,
      billingProvider: "asaas",
      billingMode: "sandbox",
    });
  });

  it("bloqueia POST /api/anthropic sem JWT (401) e executa análise LGPD + Gemini com JWT válido", async () => {
    const supabaseClient = createMockSupabase();
    const unauthRes = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "Teste" }] }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient }
    );
    expect(unauthRes.status).toBe(401);

    let capturedGeminiBody = null;
    const fetchMock = vi.fn(async (_url, opts) => {
      capturedGeminiBody = JSON.parse(opts.body);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Raciocínio clínico estruturado com base em evidências: diagnóstico funcional de entorse de LCA, dor EVA 7/10, com CIF b28016.3 e plano de reabilitação em fases progressivas de controle motor e fortalecimento." }] } }],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const authRes = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: JSON.stringify({
          specialty: "fisioterapia",
          language: "pt-BR",
          _patientName: "Maria Silva Souza",
          _patientId: 42,
          _moduleId: "ortopedica",
          messages: [
            {
              role: "user",
              content: "Paciente: Maria Silva Souza, CPF 123.456.789-00. Dor no MID pós LCA EVA 7/10.",
            },
          ],
        }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient, fetchImpl: fetchMock }
    );

    expect(authRes.status).toBe(200);
    const body = await authRes.json();
    expect(body.content[0].text).toContain("b28016.3");
    expect(body.quota.limit).toBe(5);
    expect(supabaseClient.aiInserts).toHaveLength(1);

    const sentText = JSON.stringify(capturedGeminiBody);
    expect(sentText).not.toContain("Maria Silva Souza");
    expect(sentText).not.toContain("123.456.789-00");
    expect(sentText).toContain("LCA");
  });

  it("atende /api/billing/checkout e /api/billing/webhook e delega rotas SPA para env.ASSETS", async () => {
    const supabaseClient = createMockSupabase();
    const env = {
      BILLING_PROVIDER: "asaas",
      BILLING_MODE: "sandbox",
      ASAAS_WEBHOOK_TOKEN: "tok-cf-123",
      ASSETS: {
        fetch: vi.fn(async (req) => new Response(`SPA:${new URL(req.url).pathname}`, { status: 200 })),
      },
    };

    const checkoutRes = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid-jwt" },
        body: JSON.stringify({ planKey: "all_access", billing: "monthly" }),
      }),
      env,
      null,
      { supabaseClient }
    );
    expect(checkoutRes.status).toBe(200);
    const checkoutData = await checkoutRes.json();
    expect(checkoutData.ok).toBe(true);
    expect(checkoutData.amount).toBe(149.9);

    const statusDenied = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/billing/status?paymentId=pay_1", { method: "GET" }),
      env,
      null,
      { supabaseClient }
    );
    expect(statusDenied.status).toBe(401);

    const statusOk = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/billing/status?paymentId=pay_1", {
        method: "GET",
        headers: { Authorization: "Bearer valid-jwt" },
      }),
      env,
      null,
      { supabaseClient }
    );
    expect(statusOk.status).toBe(200);
    expect(await statusOk.json()).toMatchObject({ ok: true, confirmed: false, status: "PENDING" });

    const webhookRes = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/billing/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "asaas-access-token": "tok-cf-123" },
        body: JSON.stringify({
          id: "evt-cf-1",
          event: "PAYMENT_CONFIRMED",
          payment: {
            id: "pay-cf-1",
            value: 149.9,
            externalReference: JSON.stringify({ userId: "user-cf-1", planKey: "all_access", billing: "monthly" }),
          },
        }),
      }),
      env,
      null,
      { supabaseClient }
    );
    expect(webhookRes.status).toBe(200);
    expect(supabaseClient.subUpserts).toHaveLength(1);

    const spaRes = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/dashboard", { method: "GET" }),
      env,
      null,
      { supabaseClient }
    );
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toBe("SPA:/dashboard");
  });

  it("aplica Cache-Control no-store em HTML/SPA e immutable em /assets/* (sem depender do _headers)", async () => {
    const env = {
      ASSETS: {
        fetch: vi.fn(async (req) => {
          const path = new URL(req.url).pathname;
          if (path.startsWith("/assets/")) {
            return new Response("console.log(1)", { status: 200, headers: { "Content-Type": "application/javascript" } });
          }
          return new Response("<!doctype html><html><body>plans</body></html>", { status: 200, headers: { "Content-Type": "text/html" } });
        }),
      },
    };

    const spaRes = await handleWorkerRequest(
      new Request("https://sasyra.com.br/plans", { method: "GET" }),
      env,
      null,
      {}
    );
    expect(spaRes.status).toBe(200);
    expect(spaRes.headers.get("Content-Type")).toContain("text/html");
    expect(spaRes.headers.get("Cache-Control")).toBe("no-cache, no-store, must-revalidate");
    expect(spaRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(spaRes.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");

    const assetRes = await handleWorkerRequest(
      new Request("https://sasyra.com.br/assets/index.js", { method: "GET" }),
      env,
      null,
      {}
    );
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  });

  it("faz retry com backoff de 1s no modelo primário quando Gemini retorna HTTP 503 transitório", async () => {
    const supabaseClient = createMockSupabase();
    const calledUrls = [];
    const sleepCalls = [];
    const sleepMock = vi.fn(async (ms) => {
      sleepCalls.push(ms);
    });

    let attempt = 0;
    const fetchMock = vi.fn(async (url) => {
      calledUrls.push(url);
      attempt += 1;
      if (attempt === 1) {
        return new Response(
          JSON.stringify({ error: { code: 503, message: "High demand", status: "UNAVAILABLE" } }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Plano clínico fallback OK — conduta baseada em evidências com fases de reabilitação: Fase 1 controle álgico e ganho de ADM, Fase 2 fortalecimento progressivo e treino funcional, Fase 3 retorno à atividade." }] } }],
          usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 40 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: JSON.stringify({
          specialty: "fisioterapia",
          language: "pt-BR",
          messages: [{ role: "user", content: "Paciente com lombalgia EVA 6/10." }],
        }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.model).toBe("gemini-3.5-flash-lite");
    expect(body.content[0].text).toContain("Plano clínico fallback OK");
    expect(calledUrls).toHaveLength(2); // 2 tentativas do mesmo modelo
    expect(sleepCalls).toEqual([1000]);
    expect(supabaseClient.aiInserts).toHaveLength(1);
  });

  it("retorna mensagem limpa e não desconta uso quando todos os modelos Gemini falham com HTTP 503", async () => {
    const supabaseClient = createMockSupabase();
    const sleepCalls = [];
    const sleepMock = vi.fn(async (ms) => {
      sleepCalls.push(ms);
    });

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: { code: 503, message: "Model overloaded", status: "UNAVAILABLE" } }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: JSON.stringify({
          specialty: "fisioterapia",
          language: "pt-BR",
          messages: [{ role: "user", content: "Paciente pós-AVC." }],
        }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe(
      "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado."
    );
    expect(body.error).not.toMatch(/\/api\/anthropic|wrangler|chave|gemini/i);
    expect(sleepCalls).toEqual([1000]);
    expect(supabaseClient.aiInserts).toHaveLength(0);
  });

  it("não desconta cota quando Gemini responde HTTP 200 com texto vazio/inválido", async () => {
    const supabaseClient = createMockSupabase();
    const sleepMock = vi.fn(async () => {});

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "" }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 0 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid-jwt" },
        body: JSON.stringify({
          specialty: "fisioterapia",
          language: "pt-BR",
          messages: [{ role: "user", content: "Paciente com lombalgia EVA 6/10." }],
        }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(503);
    expect(supabaseClient.aiInserts).toHaveLength(0);
    expect(supabaseClient.subUpdates).toHaveLength(0);
  });

  it("Gemini falha (503) → DeepSeek sucesso: consome exatamente 1 via DeepSeek", async () => {
    const supabaseClient = createMockSupabase();
    const sleepMock = vi.fn(async () => {});

    const fetchMock = vi.fn(async (url) => {
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({ error: { code: 503, message: "Model overloaded", status: "UNAVAILABLE" } }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      // deepseek
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "# Resumo do caso\n- Lombalgia crônica EVA 6/10 com limitação funcional e restrição de ADM.\n\n# Conduta e plano de tratamento\n- Fase 1: modulação álgica e ganho de ADM; Fase 2: fortalecimento." } }],
          usage: { prompt_tokens: 60, completion_tokens: 35 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid-jwt" },
        body: JSON.stringify({ specialty: "fisioterapia", language: "pt-BR", messages: [{ role: "user", content: "Lombalgia crônica." }] }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key", DEEPSEEK_API_KEY: "sk-mock" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.model).toBe("deepseek-chat");
    expect(supabaseClient.aiInserts).toHaveLength(1);
    expect(supabaseClient.subUpdates).toHaveLength(1);
  });

  it("Gemini vazio (200 sem texto) → DeepSeek sucesso: não interrompe no vazio", async () => {
    const supabaseClient = createMockSupabase();
    const sleepMock = vi.fn(async () => {});

    const fetchMock = vi.fn(async (url) => {
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "" }] } }], usageMetadata: {} }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "# Resumo do caso\n- Entorse de tornozelo com dor EVA 5/10 e edema.\n\n# Conduta e plano de tratamento\n- Fase 1: controle de edema e carga parcial." } }],
          usage: { prompt_tokens: 50, completion_tokens: 30 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid-jwt" },
        body: JSON.stringify({ specialty: "fisioterapia", language: "pt-BR", messages: [{ role: "user", content: "Entorse de tornozelo." }] }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key", DEEPSEEK_API_KEY: "sk-mock" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.model).toBe("deepseek-chat");
    expect(supabaseClient.aiInserts).toHaveLength(1);
  });

  it("desconta cota normalmente quando Gemini responde texto clínico válido", async () => {
    const supabaseClient = createMockSupabase();
    const sleepMock = vi.fn(async () => {});

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "# Resumo do caso\n- Lombalgia crônica EVA 6/10 com limitação funcional.\n\n# Conduta e plano de tratamento\n- Fase 1: modulação álgica e ganho de ADM." }] } }],
          usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 35 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid-jwt" },
        body: JSON.stringify({
          specialty: "fisioterapia",
          language: "pt-BR",
          messages: [{ role: "user", content: "Paciente com lombalgia EVA 6/10." }],
        }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(200);
    expect(supabaseClient.aiInserts).toHaveLength(1);
    expect(supabaseClient.subUpdates).toHaveLength(1);
  });

  it("GET /api/ai/latest devolve a última análise gravada (moduleId/patientId) e nunca vaza análise de outro paciente", async () => {
    const savedText =
      "# Resumo do caso\n- Entorse em MID com suspeita de LCA, EVA 7/10 e limitação funcional.\n\n" +
      "# Conduta e plano de tratamento\n- Fase 1: controle álgico e ganho de ADM; Fase 2: fortalecimento.";
    const supabaseClient = createMockSupabase({
      aiAnalysesRows: [
        {
          id: 1,
          patient_id: 123,
          module_id: "ortopedica",
          model: "gemini-3.5-flash-lite",
          response_text: savedText,
          created_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        },
      ],
    });

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/ai/latest?moduleId=ortopedica&patientId=123", {
        method: "GET",
        headers: { Authorization: "Bearer valid-jwt" },
      }),
      {},
      null,
      { supabaseClient }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.found).toBe(true);
    expect(body.responseText).toContain("Resumo do caso");
    expect(body.moduleId).toBe("ortopedica");

    const resNewPatient = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/ai/latest?moduleId=ortopedica&patientId=999", {
        method: "GET",
        headers: { Authorization: "Bearer valid-jwt" },
      }),
      {},
      null,
      { supabaseClient }
    );
    expect(resNewPatient.status).toBe(200);
    const bodyNew = await resNewPatient.json();
    expect(bodyNew.found).toBe(false);
  });

  it("responde GET /api/tokens com HTTP 200 e resumo estruturado sem retornar 404", async () => {
    const supabaseClient = createMockSupabase();
    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/tokens", { method: "GET" }),
      {},
      null,
      { supabaseClient }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      currentMonth: { inputTokens: 0, outputTokens: 0, totalTokens: 0, analyses: 0, totalAnalyses: 0 },
      allTime: { inputTokens: 0, outputTokens: 0, totalTokens: 0, analyses: 0, totalAnalyses: 0 },
      months: [],
    });
  });

  it("aplica AbortSignal.timeout(15000) e, em TimeoutError, NÃO desconta cota", async () => {
    const supabaseClient = createMockSupabase();
    const calledModels = [];
    const seenSignals = [];
    const sleepCalls = [];
    const sleepMock = vi.fn(async (ms) => sleepCalls.push(ms));

    const fetchMock = vi.fn(async (url, opts) => {
      calledModels.push(url);
      seenSignals.push(Boolean(opts?.signal));
      const err = new Error("The operation timed out");
      err.name = "TimeoutError";
      throw err;
    });

    const res = await handleWorkerRequest(
      new Request("https://sasyra-app.workers.dev/api/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer valid-jwt" },
        body: JSON.stringify({
          specialty: "fisioterapia",
          language: "pt-BR",
          messages: [{ role: "user", content: "Lombalgia crônica." }],
        }),
      }),
      { GEMINI_API_KEY: "gemini-mock-key" },
      null,
      { supabaseClient, fetchImpl: fetchMock, sleepImpl: sleepMock }
    );

    expect(res.status).toBe(503);
    expect(seenSignals.every(Boolean)).toBe(true);
    expect(calledModels).toHaveLength(1);
    expect(sleepCalls).toHaveLength(0);
    expect(supabaseClient.aiInserts).toHaveLength(0);
    expect(supabaseClient.subUpdates).toHaveLength(0);
  });
});
