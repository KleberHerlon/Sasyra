import dotenv from "dotenv";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
// Carrega .env da raiz do repositório e depois server/.env (sem expor chaves)
dotenv.config({ path: join(__dirname, "..", ".env") });
dotenv.config({ path: join(__dirname, ".env"), override: false });

import express from "express";
import cors from "cors";
import { existsSync } from "fs";
import { createClient } from "@supabase/supabase-js";
import { saveAnalysis, listAnalyses, getTokenSummary } from "./memoryStore.js";
import { getSystemPromptForSpecialty } from "../src/core/ai/promptRegistry.js";
import { anonymizeClinicalText, anonymizeMessagesForExternalAI } from "../src/core/ai/lgpdAnonymizer.js";
import { isValidAiText, stripRawUrls } from "../src/core/ai/aiValidation.js";
import { verifyAuthAndQuota, recordAIUsage } from "./authQuotaService.js";
import {
  createCheckoutSession,
  checkBillingPaymentStatus,
  processBillingWebhook,
  cancelSubscriptionInGateway,
  getBillingConfig,
} from "./billingService.js";
import {
  getModuleEntitlementStatus,
  activateModuleServer,
  deactivateModuleServer,
} from "./moduleEntitlementService.js";

const PORT = process.env.PORT || 3001;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN?.split(",") || ["http://localhost:5173", "http://localhost:5174"];

const supabaseAdmin =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null;

const app = express();

app.use(cors({ origin: ALLOWED_ORIGIN, credentials: true }));
app.use(express.json({ limit: "200kb" }));

function resolveBasePrompt(patientInfo) {
  const base = getSystemPromptForSpecialty(
    patientInfo?.specialty || "fisioterapia",
    patientInfo?.language || "pt-BR"
  );
  const isEnglish = typeof patientInfo?.language === "string" && patientInfo.language.toLowerCase().startsWith("en");
  const cifGuardrail = isEnglish
    ? "\n\nICF REFINEMENT GUARDRAIL: Apply strict hierarchical deduplication (omit parent b280/s760/e120 when specific child b28013/s76002/e1201 is present), select 6 to 10 prioritized codes balanced across b, s, d, e, and group them explicitly by domain."
    : "\n\nDIRETRIZ DE REFINAMENTO CIF (OMS): Aplique deduplicação hierárquica (remova código pai genérico como b280/s760/e120 quando houver filho específico como b28013/s76002/e1201), selecione de 6 a 10 códigos principais equilibrados nos 4 domínios (b, s, d, e) e apresente-os agrupados por domínio.";
  const promptWithCif = `${base}${cifGuardrail}`;
  if (Array.isArray(patientInfo?.escalas_aplicadas) && patientInfo.escalas_aplicadas.length > 0) {
    return `${promptWithCif}\n\nESCALAS JÁ APLICADAS NO PRONTUÁRIO (escalas_aplicadas — não sugerir aplicar novamente; utilize os escores abaixo para metas SMART e alertas de segurança):\n${JSON.stringify(patientInfo.escalas_aplicadas)}`;
  }
  return promptWithCif;
}

function getAvailableProviders() {
  const providers = [];
  const geminiKey = process.env.GEMINI_API_KEY;
  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  if (geminiKey && geminiKey.trim() && !/placeholder|cole_sua/i.test(geminiKey)) {
    providers.push({ provider: "gemini", key: geminiKey.trim() });
  }
  if (deepseekKey && deepseekKey.trim() && deepseekKey !== "sk-placeholder") {
    providers.push({ provider: "deepseek", key: deepseekKey.trim() });
  }
  return providers;
}

function getProvider() {
  return getAvailableProviders()[0] || { provider: null, key: null };
}

async function callDeepSeek(model, messages, maxTokens, patientInfo) {
  const apiKey = process.env.DEEPSEEK_API_KEY;

  const systemExtra = patientInfo.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";

  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? "\n\n" + systemExtra : "");

  const deepseekModel = model || "deepseek-chat";
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(60000)
      : undefined;

  const body = {
    model: deepseekModel,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: fullSystem },
      ...(messages || [])
    ],
    temperature: 0.3,
  };

  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    ...(signal ? { signal } : {}),
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(`DeepSeek erro ${res.status}: ${JSON.stringify(data)}`);
  }

  return {
    text: data.choices?.[0]?.message?.content || "",
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0,
    model: body.model,
  };
}

// Modelo comprovadamente disponível (validado em staging): gemini-3.5-flash-lite.
const GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODELS = ["gemini-3.5-flash-lite"];
const GEMINI_TIMEOUT_MS = 30000;
const CLINICAL_AI_UNAVAILABLE_MSG =
  "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function callGemini(model, messages, maxTokens, patientInfo, timeoutMs = GEMINI_TIMEOUT_MS) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const geminiModel = model?.startsWith("gemini") ? model : GEMINI_PRIMARY_MODEL;
  const knownPii = { patientName: patientInfo?._patientName };

  const rawExtra = patientInfo.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";
  const systemExtra = anonymizeClinicalText(rawExtra, knownPii);
  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? "\n\n" + systemExtra : "");

  const anonymizedMessages = anonymizeMessagesForExternalAI(messages || [], knownPii);
  const contents = anonymizedMessages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));

  const body = {
    systemInstruction: { parts: [{ text: fullSystem }] },
    contents,
    generationConfig: {
      maxOutputTokens: Math.max(maxTokens, 4096),
      temperature: 0.15,
      topP: 0.85,
      thinkingConfig: { thinkingLevel: "LOW" },
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;

  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...(signal ? { signal } : {}),
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (!res.ok) {
    const err = new Error(`Gemini erro ${res.status}: ${JSON.stringify(data)}`);
    err.status = res.status;
    err.code = res.status === 429 ? "AI_RATE_LIMIT" : "GEMINI_ERROR";
    throw err;
  }

  const text =
    data.candidates?.[0]?.content?.parts
      ?.filter(p => !p.thought && typeof p.text === "string")
      .map(p => p.text)
      .join("") || "";

  return {
    text,
    inputTokens: data.usageMetadata?.promptTokenCount || 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
    model: geminiModel,
  };
}

async function callGeminiWithResilience(model, messages, maxTokens, patientInfo, maxRetries = 2, backoffMs = 1000) {
  const primaryModel = model?.startsWith("gemini") ? model : GEMINI_PRIMARY_MODEL;
  const modelsToTry = [
    primaryModel,
    ...GEMINI_FALLBACK_MODELS.filter((candidate) => candidate !== primaryModel),
  ];

  let lastErr = null;
  for (const candidateModel of modelsToTry) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await callGemini(candidateModel, messages, maxTokens, patientInfo);
      } catch (err) {
        lastErr = err;
        const isTimeout =
          err?.name === "TimeoutError" ||
          err?.name === "AbortError" ||
          err?.status === 524 ||
          err?.status === 504;
        const isTransient503 = err?.status === 503;
        const isMissingModel = err?.status === 404;
        console.warn(`Gemini (${candidateModel}, tentativa ${attempt}/${maxRetries}) falhou:`, err.message);
        if (isTimeout || isMissingModel) {
          break;
        }
        if (isTransient503 && attempt < maxRetries) {
          await sleep(backoffMs);
          continue;
        }
        if (isTransient503) {
          break;
        }
        throw err;
      }
    }
  }
  throw lastErr || new Error(CLINICAL_AI_UNAVAILABLE_MSG);
}

app.post("/api/anthropic", async (req, res) => {
  try {
    // Validação obrigatória de JWT Supabase + consulta real de assinatura no Postgres
    // (ignora _plan e _aiAnalysesUsed enviados pelo cliente)
    const authQuota = await verifyAuthAndQuota({
      authHeader: req.headers.authorization,
      supabaseClient: supabaseAdmin,
    });
    if (!authQuota.ok) {
      return res.status(authQuota.status).json({ error: authQuota.error });
    }

    const providers = getAvailableProviders();
    if (providers.length === 0) {
      console.error("Nenhuma chave de IA configurada no servidor.");
      return res.status(503).json({
        error: CLINICAL_AI_UNAVAILABLE_MSG,
        code: "AI_PROVIDER_UNAVAILABLE",
        retryable: true,
      });
    }

    const { _patientName, _queixa } = req.body;
    const maxTokens = Math.min(Math.max(req.body.max_tokens || 4096, 4096), 6144);
    const anonymizedMsgs = anonymizeMessagesForExternalAI(
      (req.body.messages || []).map(m => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
      })),
      { patientName: _patientName }
    );

    let result = null;
    let lastErr = null;
    for (const candidate of providers) {
      const model = candidate.provider === "gemini"
        ? (req.body.model?.startsWith("gemini") ? req.body.model : GEMINI_PRIMARY_MODEL)
        : "deepseek-chat";
      const providerStartedAt = Date.now();
      try {
        result = candidate.provider === "gemini"
          ? await callGeminiWithResilience(model, anonymizedMsgs, maxTokens, req.body)
          : await callDeepSeek(model, anonymizedMsgs, maxTokens, req.body);
        break;
      } catch (err) {
        lastErr = err;
        console.warn(JSON.stringify({ event: "ai_provider_error", provider: candidate.provider, model, specialty: req.body?.specialty || null, elapsedMs: Date.now() - providerStartedAt, status: err?.status || null, timeout: err?.name === "TimeoutError" || err?.name === "AbortError", message: err?.message || "" }));
        if (err.status === 429 && providers.length === 1) {
          break;
        }
      }
    }

    if (!result || !isValidAiText(result.text)) {
      const errMsg = lastErr?.message || CLINICAL_AI_UNAVAILABLE_MSG;
      if (lastErr?.status === 429 || /\b429\b|RESOURCE_EXHAUSTED|rate.?limit/i.test(errMsg)) {
        return res.status(429).json({
          error: "Limite temporário de requisições da camada gratuita da IA atingido (HTTP 429). Aguarde alguns segundos e tente novamente — nenhuma avaliação do seu Trial foi descontada.",
          code: "AI_RATE_LIMIT",
          retryable: true,
        });
      }
      const isInsufficientBalance = /402|insufficient_balance/i.test(errMsg);
      console.error(JSON.stringify({ event: "ai_provider_failed", specialty: req.body?.specialty || null, moduleId: req.body?._moduleId || null, status: lastErr?.status || 503, invalidResult: !result, resultTextLength: result?.text?.length ?? 0, message: errMsg }));
      return res.status(isInsufficientBalance ? 502 : 503).json({
        error: CLINICAL_AI_UNAVAILABLE_MSG,
        code: isInsufficientBalance ? "AI_PROVIDER_INSUFFICIENT_BALANCE" : "AI_PROVIDER_UNAVAILABLE",
        retryable: true,
      });
    }

    // Nunca descontar crédito de resposta vazia/inválida; e remover URLs cruas.
    result = { ...result, text: stripRawUrls(result.text) };

    await recordAIUsage({
      supabaseClient: supabaseAdmin,
      userId: authQuota.user.id,
      quota: authQuota.quota,
      payload: req.body,
      result,
    });

    const lastMsg = anonymizedMsgs[anonymizedMsgs.length - 1];
    const promptText = typeof lastMsg?.content === "string" ? lastMsg.content : "";
    saveAnalysis({
      patientName: "Paciente Anonimizado",
      queixa: anonymizeClinicalText(_queixa || "", { patientName: _patientName }),
      prompt: promptText,
      response: result.text,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      model: result.model,
    });

    const responseData = {
      content: result.text ? [{ text: result.text }] : [],
      model: result.model,
      usage: {
        input_tokens: result.inputTokens,
        output_tokens: result.outputTokens,
      },
      quota: authQuota.quota,
      stop_reason: "stop",
    };

    res.status(200).json(responseData);
  } catch (err) {
    console.error("Proxy error:", err);
    res.status(502).json({ error: CLINICAL_AI_UNAVAILABLE_MSG, code: "AI_PROVIDER_UNAVAILABLE" });
  }
});

app.post("/api/memory/save", (req, res) => {
  const { patientName, queixa, prompt, response, inputTokens, outputTokens, model } = req.body;
  if (!prompt || !response) return res.status(400).json({ error: "prompt e response são obrigatórios." });
  const entry = saveAnalysis({ patientName, queixa, prompt, response, inputTokens, outputTokens, model });
  res.json({ ok: true, entry });
});

app.get("/api/memory", (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  const analyses = listAnalyses(limit);
  res.json({ analyses });
});

app.get("/api/tokens", (_req, res) => {
  const summary = getTokenSummary();
  res.json(summary);
});

app.get("/api/health", (_req, res) => {
  const provider = getProvider();
  const billingCfg = getBillingConfig();
  res.json({
    status: "ok",
    provider: provider.provider || "none",
    keyConfigured: !!provider.provider,
    supabaseAuthConfigured: Boolean(supabaseAdmin),
    billingProvider: billingCfg.provider,
    billingMode: billingCfg.mode,
  });
});

app.post("/api/billing/checkout", async (req, res) => {
  try {
    const {
      planKey,
      billing,
      paymentMethod,
      customer,
      creditCard,
      creditCardHolderInfo,
    } = req.body || {};
    let user = {
      id: req.body?.userId || null,
      email: req.body?.email || customer?.email || null,
      name: customer?.name || null,
    };

    if (supabaseAdmin && req.headers.authorization) {
      const token = req.headers.authorization.replace(/^Bearer\s+/i, "").trim();
      if (token) {
        const { data } = await supabaseAdmin.auth.getUser(token);
        if (data?.user) {
          user = {
            id: data.user.id,
            email: data.user.email,
            name: data.user.user_metadata?.nome || customer?.name || null,
          };
        }
      }
    }

    const remoteIp =
      req.headers["cf-connecting-ip"] ||
      req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
      req.ip ||
      "127.0.0.1";
    const origin = req.headers.origin || ALLOWED_ORIGIN[0] || "http://localhost:5174";
    const session = await createCheckoutSession({
      planKey,
      billing,
      paymentMethod,
      customer,
      creditCard,
      creditCardHolderInfo,
      remoteIp,
      user,
      origin,
      supabaseClient: supabaseAdmin,
    });
    return res.status(200).json(session);
  } catch (err) {
    const status = err?.status || 502;
    return res.status(status).json({ error: err.message || "Erro ao iniciar checkout." });
  }
});

app.get("/api/billing/status", async (req, res) => {
  try {
    let userId = req.query.userId || null;
    if (supabaseAdmin) {
      const token = req.headers.authorization ? req.headers.authorization.replace(/^Bearer\s+/i, "").trim() : "";
      if (!token) {
        return res.status(401).json({ error: "Autenticação obrigatória para consultar status do pagamento." });
      }
      const { data } = await supabaseAdmin.auth.getUser(token);
      if (!data?.user) {
        return res.status(401).json({ error: "Token inválido ou expirado." });
      }
      userId = data.user.id;
    }

    const statusRes = await checkBillingPaymentStatus({
      paymentId: req.query.paymentId,
      subscriptionId: req.query.subscriptionId,
      planKey: req.query.planKey,
      billing: req.query.billing || "monthly",
      userId,
      supabaseClient: supabaseAdmin,
    });
    return res.status(200).json(statusRes);
  } catch (err) {
    return res.status(err?.status || 502).json({ error: err.message || "Erro ao verificar pagamento." });
  }
});

app.post("/api/billing/cancel", async (req, res) => {
  try {
    const user = await requireExpressAuthUser(req, res);
    if (!user) return;
    const cancelRes = await cancelSubscriptionInGateway({
      supabaseClient: supabaseAdmin,
      userId: user.id,
      reason: req.body?.reason,
    });
    return res.status(200).json(cancelRes);
  } catch (err) {
    return res.status(err?.status || 502).json({ error: err.message || "Erro ao cancelar assinatura." });
  }
});

app.post("/api/billing/webhook", async (req, res) => {
  try {
    const result = await processBillingWebhook({
      headers: req.headers,
      body: req.body,
      supabaseClient: supabaseAdmin,
    });
    return res.status(result.status || 200).json(result);
  } catch (err) {
    console.error("Billing webhook error:", err);
    return res.status(500).json({ error: err.message || "Erro ao processar webhook de pagamento." });
  }
});

async function requireExpressAuthUser(req, res) {
  const token = req.headers.authorization ? req.headers.authorization.replace(/^Bearer\s+/i, "").trim() : "";
  if (!token) {
    res.status(401).json({ error: "Autenticação obrigatória." });
    return null;
  }
  if (!supabaseAdmin) {
    res.status(500).json({ error: "Supabase admin não configurado no servidor." });
    return null;
  }
  const { data } = await supabaseAdmin.auth.getUser(token);
  if (!data?.user) {
    res.status(401).json({ error: "Token inválido ou expirado." });
    return null;
  }
  return data.user;
}

app.get("/api/modules/status", async (req, res) => {
  try {
    const user = await requireExpressAuthUser(req, res);
    if (!user) return;
    const result = await getModuleEntitlementStatus({
      supabaseClient: supabaseAdmin,
      userId: user.id,
    });
    return res.status(result.status || 200).json(result);
  } catch (err) {
    return res.status(err?.status || 500).json({ error: err.message || "Erro ao consultar módulos ativos." });
  }
});

app.post("/api/modules/activate", async (req, res) => {
  try {
    const user = await requireExpressAuthUser(req, res);
    if (!user) return;
    const result = await activateModuleServer({
      supabaseClient: supabaseAdmin,
      userId: user.id,
      moduleId: req.body?.moduleId,
    });
    return res.status(result.status || 200).json(result);
  } catch (err) {
    return res.status(err?.status || 500).json({ error: err.message || "Erro ao ativar especialidade." });
  }
});

app.post("/api/modules/deactivate", async (req, res) => {
  try {
    const user = await requireExpressAuthUser(req, res);
    if (!user) return;
    const result = await deactivateModuleServer({
      supabaseClient: supabaseAdmin,
      userId: user.id,
      moduleId: req.body?.moduleId,
    });
    return res.status(result.status || 200).json(result);
  } catch (err) {
    return res.status(err?.status || 500).json({ error: err.message || "Erro ao desativar especialidade." });
  }
});

const distPath = join(__dirname, "..", "dist");
if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((_req, res) => {
    res.sendFile(join(distPath, "index.html"));
  });
}

if (!process.env.VERCEL && process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => {
    const provider = getProvider();
    console.log(`Sasyra proxy rodando em http://localhost:${PORT} (provedor: ${provider.provider || "nenhum"}, auth: ${supabaseAdmin ? "JWT ativo" : "pendente SUPABASE_URL/SERVICE_ROLE_KEY"})`);
  });
}

export default app;
