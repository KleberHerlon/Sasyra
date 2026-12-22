import { describe, it, expect, beforeEach, vi } from "vitest";

const mockStore = {};
const mockLocalStorage = {
  getItem: (key) => mockStore[key] ?? null,
  setItem: (key, val) => { mockStore[key] = String(val); },
  removeItem: (key) => { delete mockStore[key]; },
  clear: () => { Object.keys(mockStore).forEach((k) => delete mockStore[k]); },
  get length() { return Object.keys(mockStore).length; },
  key: (i) => Object.keys(mockStore)[i] ?? null,
};
vi.stubGlobal("localStorage", mockLocalStorage);

import { analyzeClinicalSnapshot } from "../ai/aiService.js";
import { isValidAiText, stripRawUrls, runAIAnalysis, fetchLatestSavedAnalysis } from "../../lib/aiClient.js";
import { parseClinicalAiBlocks, cleanMarkdownAndLatex, renderClinicalAiToHtml, sanitizeAiForReport } from "../reports/reportSanitizer.js";

const VALID_GEMINI_BODY = {
  candidates: [
    {
      content: {
        parts: [
          {
            text:
              "# Resumo do caso\n- Paciente com lombalgia crônica, dor EVA 7/10, limitação em flexão.\n\n" +
              "# Achados principais\n- EVA 7/10, ADM reduzida, Lasègue positivo.\n\n" +
              "# Alertas de segurança\n- Sem red flags agudas.\n\n" +
              "# Evidência científica\n- PEDro, Cochrane, PubMed/MEDLINE.\n\n" +
              "# Conduta e plano de tratamento\n- Fase 1: modulação álgica e ganho de ADM.\n\n" +
              "# Prognóstico e pontos de atenção\n- Favorável com adesão.\n\n" +
              "# Próximos passos\n- Reavaliar em 2 semanas.",
          },
        ],
      },
    },
  ],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
};

const VALID_DEEPSEEK_BODY = {
  choices: [
    {
      message: {
        content:
          "# Resumo do caso\n- Quadro funcional em avaliação, dor moderada.\n\n" +
          "# Conduta e plano de tratamento\n- Fase 1: analgesia e controle de carga.\n\n" +
          "# Próximos passos\n- Evolução em 1 semana.",
      },
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 20 },
};

function stubFetchRoutes(routes) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      if (url.includes("/api/anthropic")) {
        const r = routes.proxy || { ok: false, status: 503, json: async () => ({ error: "unavailable" }) };
        return r;
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        const r = routes.gemini || { ok: false, status: 503, json: async () => ({}) };
        return r;
      }
      if (url.includes("api.deepseek.com")) {
        const r = routes.deepseek || { ok: false, status: 503, json: async () => ({}) };
        return r;
      }
      return { ok: false, status: 500, json: async () => ({}) };
    })
  );
}

function makeQuotaHandler(counters) {
  return ({ phase, result }) => {
    if (phase === "check") {
      counters.check += 1;
      return { allowed: true, deferredCommit: true };
    }
    if (phase === "commit") {
      counters.commit += 1;
      counters.fallbackCommit += result?.fallback ? 1 : 0;
      return { allowed: true };
    }
    return { allowed: true };
  };
}

describe("Segurança de crédito do Trial — falha nunca consome crédito", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal("localStorage", mockLocalStorage);
    localStorage.setItem("sasyra_ai_config", JSON.stringify({ geminiKey: "test", deepseekKey: "test" }));
  });

  it("ambos provedores falham (HTTP 503) → contingência rotulada e NENHUM crédito descontado", async () => {
    stubFetchRoutes({});
    const counters = { check: 0, commit: 0, fallbackCommit: 0 };

    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-safe-1",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica EVA 7/10",
      summaryText: "Queixa: Lombalgia crônica EVA 7/10",
      recoveryPollTimeoutMs: 0,
      quotaHandler: makeQuotaHandler(counters),
    });

    expect(res.fallback).toBe(true);
    expect(counters.check).toBe(1);
    expect(counters.commit).toBe(0);
    expect(counters.fallbackCommit).toBe(0);
    expect(res.text).toContain("MODO DE CONTINGÊNCIA");
    expect(res.text).not.toMatch(/\/api\/anthropic|api\.deepseek\.com|generativelanguage/i);
  });

  it("provedor retorna conteúdo VAZIO → não é tratado como sucesso, cai em contingência sem descontar crédito", async () => {
    stubFetchRoutes({
      gemini: { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "" }] } }] }) },
      deepseek: { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "" } }] }) },
    });
    const counters = { check: 0, commit: 0, fallbackCommit: 0 };

    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-safe-2",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
      recoveryPollTimeoutMs: 0,
      quotaHandler: makeQuotaHandler(counters),
    });

    expect(res.fallback).toBe(true);
    expect(counters.commit).toBe(0);
  });

  it("Gemini falha e DeepSeek responde válido → desconta exatamente 1 crédito e mantém formatação em tópicos", async () => {
    stubFetchRoutes({
      gemini: { ok: false, status: 503, json: async () => ({}) },
      deepseek: { ok: true, status: 200, json: async () => VALID_DEEPSEEK_BODY },
    });
    const counters = { check: 0, commit: 0, fallbackCommit: 0 };

    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-safe-3",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
      recoveryPollTimeoutMs: 0,
      quotaHandler: makeQuotaHandler(counters),
    });

    expect(res.fallback).toBeFalsy();
    expect(counters.commit).toBe(1);
    expect(counters.fallbackCommit).toBe(0);
    expect(res.text).toContain("Conduta e plano de tratamento");
  });

  it("sucesso válido desconta exatamente UMA vez (sem consumo duplicado)", async () => {
    stubFetchRoutes({
      gemini: { ok: true, status: 200, json: async () => VALID_GEMINI_BODY },
    });
    const counters = { check: 0, commit: 0, fallbackCommit: 0 };

    await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-safe-4",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
      recoveryPollTimeoutMs: 0,
      quotaHandler: makeQuotaHandler(counters),
    });

    expect(counters.commit).toBe(1);
  });

  it("stripRawUrls remove URL crua do texto e isValidAiText rejeita payload vazio/de erro", () => {
    expect(stripRawUrls("Veja https://exemplo.com/artigo e www.site.com.br para mais.")).toBe("Veja e para mais.");
    expect(stripRawUrls("veja https://x.com/a")).toBe("veja");
    expect(isValidAiText("")).toBe(false);
    expect(isValidAiText("   ")).toBe(false);
    expect(isValidAiText('{"error":"rate limited"}')).toBe(false);
    expect(isValidAiText("ok")).toBe(false);
    expect(isValidAiText(VALID_GEMINI_BODY.candidates[0].content.parts[0].text)).toBe(true);
  });

  it("proxy falha (500) → recupera última análise salva no servidor (sem re-gerar)", async () => {
    const recoveredText =
      "# Resumo do caso\n- Lombalgia crônica com dor EVA 6/10 e limitação funcional.\n\n" +
      "# Conduta e plano de tratamento\n- Fase 1: modulação álgica e ganho de ADM; Fase 2: fortalecimento.";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (url.includes("/api/anthropic")) {
          return { ok: false, status: 500, json: async () => ({ error: "erro interno" }) };
        }
        if (url.includes("/api/ai/latest")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              found: true,
              responseText: recoveredText,
              model: "gemini-3.5-flash-lite",
              createdAt: new Date().toISOString(),
            }),
          };
        }
        return { ok: false, status: 500, json: async () => ({}) };
      })
    );

    const result = await runAIAnalysis({
      specialty: "ortopedica",
      language: "pt-BR",
      _patientName: "Paciente",
      messages: [{ role: "user", content: "Lombalgia crônica" }],
    });

    expect(result.recovered).toBe(true);
    expect(result.text).toContain("Resumo do caso");
    expect(result.model).toBe("gemini-3.5-flash-lite");
  });

  it("timeout proxy + recuperação: exibe análise salva e atualiza saldo (commit 1, sem fallback)", async () => {
    const recoveredText =
      "# Resumo do caso\n- Lombalgia crônica com dor EVA 6/10 e limitação funcional.\n\n" +
      "# Conduta e plano de tratamento\n- Fase 1: modulação álgica e ganho de ADM; Fase 2: fortalecimento.";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (url.includes("/api/anthropic")) {
          return { ok: false, status: 500, json: async () => ({ error: "erro interno" }) };
        }
        if (url.includes("/api/ai/latest")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              found: true,
              responseText: recoveredText,
              model: "gemini-3.5-flash-lite",
              createdAt: new Date().toISOString(),
            }),
          };
        }
        return { ok: false, status: 500, json: async () => ({}) };
      })
    );

    const counters = { check: 0, commit: 0, fallbackCommit: 0 };
    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-recover-balance",
      patientName: "Paciente",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
      quotaHandler: makeQuotaHandler(counters),
    });

    expect(res.recovered).toBe(true);
    expect(res.text).toContain("Conduta e plano de tratamento");
    expect(counters.commit).toBe(1);
    expect(counters.fallbackCommit).toBe(0);
  });

  it("carrega última análise salva do servidor ao abrir avaliação (sem gerar/consumir), mesmo antiga", async () => {
    const savedText =
      "# Resumo do caso\n- Entorse em MID com suspeita de LCA, EVA 7/10 e limitação funcional.\n\n" +
      "# Conduta e plano de tratamento\n- Fase 1: controle álgico e ganho de ADM; Fase 2: fortalecimento.";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (url.includes("/api/ai/latest")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              found: true,
              responseText: savedText,
              model: "gemini-3.5-flash-lite",
              createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), // 3h atrás
            }),
          };
        }
        return { ok: false, status: 500, json: async () => ({}) };
      })
    );

    const saved = await fetchLatestSavedAnalysis({ moduleId: "ortopedica", patientId: "123" });
    expect(saved.recovered).toBe(true);
    expect(saved.text).toContain("Resumo do caso");
    expect(saved.text).toContain("Conduta e plano de tratamento");
  });

  it("remove '#' literal dos títulos (inclusive títulos em negrito '**# Título**')", () => {
    const text = "# Resumo do caso\n- Dor lombar.\n\n**# Alertas de segurança**\n- Sem red flags.\n\n**# Conduta e plano de tratamento**\n- Fase 1.\n\n# Próximos passos\n- Reavaliar.";

    const blocks = parseClinicalAiBlocks(text);
    const headings = blocks.filter((b) => b.type === "h3" || b.type === "h4").map((b) => b.runs[0].text);
    expect(headings).toContain("Resumo do caso");
    expect(headings).toContain("Alertas de segurança");
    expect(headings).toContain("Sugestão de Conduta e Plano de Tratamento");
    expect(headings).toContain("Próximos passos");
    expect(headings.some((h) => h.includes("#"))).toBe(false);

    const plain = cleanMarkdownAndLatex(text);
    expect(plain).not.toContain("# Resumo");
    expect(plain).not.toContain("# Alertas");
    expect(plain).not.toContain("# Conduta");
    expect(plain).not.toContain("# Próximos");
  });

  it("falha de IA + reload: saldo permanece coerente (nenhum crédito consumido)", async () => {
    // trial01 em 2/5 usadas → 3 restantes. Falha total não pode alterar isso.
    const { evaluateTrialStatus } = await import("../licensing/moduleEntitlements.js");
    const sub = { plan: "trial", startDate: new Date().toISOString(), trialEvaluationsUsed: 2, aiAnalysesUsed: 2, aiPeriodStart: "2026-12" };

    stubFetchRoutes({}); // proxy + gemini + deepseek → 503
    const counters = { check: 0, commit: 0, fallbackCommit: 0 };

    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-safe-reload",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
      recoveryPollTimeoutMs: 0,
      quotaHandler: makeQuotaHandler(counters),
    });

    expect(res.fallback).toBe(true);
    expect(counters.commit).toBe(0);

    // "Reload": o sub não mudou (frontend não commitou; Worker não grava em vazio).
    expect(evaluateTrialStatus(sub).evaluationsUsed).toBe(2);
    expect(evaluateTrialStatus(sub).evaluationsRemaining).toBe(3);
  });

  it("integração real: atraso na gravação + clock skew -> polling conclui, saldo 3/5->2/5 sem reload e remove '# Conduta e Próximos passos'", async () => {
    // Simula trial02 com saldo inicial 3/5 (aiAnalysesUsed = 2 de 5).
    const storageMap = new Map([
      [
        "sasyra_subscription",
        JSON.stringify({
          plan: "trial",
          aiAnalysesUsed: 2,
          trialEvaluationsUsed: 2,
          aiPeriodStart: "2026-12",
        }),
      ],
    ]);
    const dispatchedEvents = [];
    vi.stubGlobal("localStorage", {
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    });
    vi.stubGlobal("window", {
      dispatchEvent: (ev) => dispatchedEvents.push(ev?.type || ev),
    });

    const aiOutput =
      "# Resumo do caso\n- Dor lombar crônica, EVA 7/10.\n\n" +
      "# Conduta e Próximos passos\n- Controle álgico e fortalecimento progressivo.\n\n" +
      "**# Alertas de segurança**\n- Sem bandeiras vermelhas.\n\n" +
      "### # Critérios de alta\n- EVA <= 2/10.\n\n" +
      "> # Observação clínica\n- Reavaliar em 2 semanas.";

    let latestCalls = 0;
    const latestUrls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (url.includes("/api/anthropic")) {
          // Simula proxy caindo/timeout antes da resposta voltar.
          return { ok: false, status: 524, json: async () => ({ error: "timeout" }) };
        }
        if (url.includes("/api/ai/latest")) {
          latestCalls += 1;
          latestUrls.push(url);
          if (latestCalls < 3) {
            // Primeiras 2 tentativas: Worker ainda gravando no banco.
            return {
              ok: true,
              status: 200,
              json: async () => ({ found: false, serverNow: new Date().toISOString() }),
            };
          }
          // 3ª tentativa: Worker gravou; createdAt está 5s à frente do relógio local (clock skew negativo!).
          const serverNowMs = Date.now() + 5000;
          return {
            ok: true,
            status: 200,
            json: async () => ({
              found: true,
              responseText: aiOutput,
              model: "gemini-3.5-flash-lite",
              createdAt: new Date(serverNowMs - 1000).toISOString(),
              serverNow: new Date(serverNowMs).toISOString(),
              quota: {
                plan: "trial",
                used: 3,
                limit: 5,
                remaining: 2,
                currentMonth: "2026-12",
              },
            }),
          };
        }
        return { ok: false, status: 500, json: async () => ({}) };
      })
    );

    const recoveringStates = [];
    const counters = { check: 0, commit: 0, fallbackCommit: 0 };
    const result = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "456",
      patientName: "Paciente Trial02",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
      onRecovering: (v) => recoveringStates.push(v),
      recoveryPollTimeoutMs: 5000,
      recoveryPollIntervalMs: 5,
      quotaHandler: ({ phase, result: aiResult }) => {
        if (phase === "check") {
          counters.check += 1;
          return { allowed: true, deferredCommit: true };
        }
        if (phase === "commit") {
          if (aiResult?.quota && typeof aiResult.quota.used === "number") {
            return { allowed: true, synced: true };
          }
          counters.commit += 1;
          return { allowed: true };
        }
        return { allowed: true };
      },
    });

    // 1. Polling concluiu com a análise recuperada e exibiu estado 'verificando'
    expect(latestCalls).toBe(3);
    expect(latestUrls[0]).toContain("moduleId=ortopedica");
    expect(latestUrls[0]).toContain("patientId=456");
    expect(recoveringStates).toEqual([true, false]);
    expect(result.recovered).toBe(true);
    expect(result.fallback).toBeUndefined();
    expect(result.text).toContain("Conduta e Próximos passos");

    // 2. Saldo na UI (localStorage + evento sasyra-sub-changed) atualizou 3/5 -> 2/5 sem reload e sem double-commit
    const updatedSub = JSON.parse(storageMap.get("sasyra_subscription"));
    expect(updatedSub.aiAnalysesUsed).toBe(3);
    expect(updatedSub.trialEvaluationsUsed).toBe(3);
    expect(dispatchedEvents).toContain("sasyra-sub-changed");
    expect(counters.commit).toBe(0);

    // 3. '#' é removido em TODOS os renderizadores (avaliação e relatório)
    const blocks = parseClinicalAiBlocks(result.text);
    const headings = blocks.filter((b) => b.type === "h3" || b.type === "h4").map((b) => b.runs[0].text);
    expect(headings).toContain("Conduta e Próximos passos");
    expect(headings).toContain("Alertas de segurança");
    expect(headings).toContain("Critérios de alta");
    expect(headings).toContain("Observação clínica");
    expect(headings.some((h) => h.includes("#"))).toBe(false);

    const html = renderClinicalAiToHtml(result.text);
    expect(html).toContain("<h3><strong>Conduta e Próximos passos</strong></h3>");
    expect(html).not.toContain("# Conduta");

    const plain = cleanMarkdownAndLatex(result.text);
    expect(plain).not.toContain("# Conduta");
    expect(plain).not.toContain("# Alertas");
    expect(plain).not.toContain("# Critérios");
    expect(plain).not.toContain("# Observação");

    const reportPlain = sanitizeAiForReport(result.text);
    expect(reportPlain).toContain("Conduta e Próximos passos");
    expect(reportPlain).not.toContain("#");
  });
});
