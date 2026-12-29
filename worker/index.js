import { createClient } from "@supabase/supabase-js";
import { getSystemPromptForSpecialty } from "../src/core/ai/promptRegistry.js";
import { anonymizeClinicalText, anonymizeMessagesForExternalAI } from "../src/core/ai/lgpdAnonymizer.js";
import { isValidAiText, stripRawUrls } from "../src/core/ai/aiValidation.js";
import { verifyAuthAndQuota, recordAIUsage, readUserQuota } from "../server/authQuotaService.js";
import {
  createCheckoutSession,
  checkBillingPaymentStatus,
  processBillingWebhook,
  cancelSubscriptionInGateway,
  getBillingConfig,
} from "../server/billingService.js";
import {
  getModuleEntitlementStatus,
  activateModuleServer,
  deactivateModuleServer,
} from "../server/moduleEntitlementService.js";
import { executeLiveEvidenceSearch } from "../src/core/evidence/liveEvidenceSearch.js";

const LIVE_EVIDENCE_EDGE_CACHE = new Map();
const LIVE_EVIDENCE_TTL_MS = 15 * 60 * 1000;

function isValidKey(val) {
  return Boolean(val && String(val).trim() && !/placeholder|cole_sua/i.test(String(val)));
}

function getAvailableProviders(env) {
  const providers = [];
  if (isValidKey(env?.GEMINI_API_KEY)) {
    providers.push({ provider: "gemini", key: String(env.GEMINI_API_KEY).trim() });
  }
  if (isValidKey(env?.DEEPSEEK_API_KEY) && String(env.DEEPSEEK_API_KEY).trim() !== "sk-placeholder") {
    providers.push({ provider: "deepseek", key: String(env.DEEPSEEK_API_KEY).trim() });
  }
  return providers;
}

function buildCorsHeaders(request, env) {
  const reqUrl = new URL(request.url);
  const reqOrigin = request.headers.get("Origin");
  const allowedList = String(env?.ALLOWED_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!allowedList.includes(reqUrl.origin)) {
    allowedList.push(reqUrl.origin);
  }

  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, asaas-access-token, stripe-signature",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  };

  if (reqOrigin && allowedList.includes(reqOrigin)) {
    headers["Access-Control-Allow-Origin"] = reqOrigin;
  } else if (!reqOrigin) {
    headers["Access-Control-Allow-Origin"] = reqUrl.origin;
  }

  return headers;
}

function jsonResponse(data, status = 200, corsHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders,
    },
  });
}

function createSupabaseAdmin(env) {
  if (!env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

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

// Modelo comprovadamente disponível (validado em staging): gemini-3.5-flash-lite.
// Os nomes gemini-3.8-flash / gemini-3.6-flash retornam 404 e estouravam o wall-time
// do Worker (2 timeouts de 15s antes do fallback), derrubando a resposta após o
// servidor já ter gravado a cota — causando "erro" no frontend com crédito descontado.
const GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODELS = ["gemini-3.5-flash-lite"];
const GEMINI_TIMEOUT_MS = 30000;
const CLINICAL_AI_UNAVAILABLE_MSG =
  "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";

async function callGemini({ apiKey, model, messages, maxTokens, patientInfo, fetchImpl, timeoutMs = GEMINI_TIMEOUT_MS }) {
  const geminiModel = model?.startsWith("gemini") ? model : GEMINI_PRIMARY_MODEL;
  const knownPii = { patientName: patientInfo?._patientName };

  const rawExtra = patientInfo?.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";
  const systemExtra = anonymizeClinicalText(rawExtra, knownPii);
  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? `\n\n${systemExtra}` : "");

  const anonymizedMessages = anonymizeMessagesForExternalAI(messages || [], knownPii);
  const contents = anonymizedMessages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));

  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  const res = await fetchImpl(
    `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      ...(signal ? { signal } : {}),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: fullSystem }] },
        contents,
        generationConfig: {
          maxOutputTokens: Math.max(maxTokens, 4096),
          temperature: 0.15,
          topP: 0.85,
          thinkingConfig: { thinkingLevel: "LOW" },
        },
      }),
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Gemini erro ${res.status}: ${JSON.stringify(data)}`);
    err.status = res.status;
    err.code = res.status === 429 ? "AI_RATE_LIMIT" : "GEMINI_ERROR";
    throw err;
  }

  const text =
    data.candidates?.[0]?.content?.parts
      ?.filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("") || "";
  return {
    text,
    inputTokens: data.usageMetadata?.promptTokenCount || 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
    model: geminiModel,
  };
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithResilience({
  apiKey,
  model,
  messages,
  maxTokens,
  patientInfo,
  fetchImpl,
  sleepImpl = defaultSleep,
  maxRetries = 2,
  backoffMs = 1000,
}) {
  const primaryModel = model?.startsWith("gemini") ? model : GEMINI_PRIMARY_MODEL;
  const modelsToTry = [
    primaryModel,
    ...GEMINI_FALLBACK_MODELS.filter((candidate) => candidate !== primaryModel),
  ];

  let lastErr = null;
  for (const candidateModel of modelsToTry) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await callGemini({
          apiKey,
          model: candidateModel,
          messages,
          maxTokens,
          patientInfo,
          fetchImpl,
        });
      } catch (err) {
        lastErr = err;
        const isTimeout =
          err?.name === "TimeoutError" ||
          err?.name === "AbortError" ||
          err?.status === 524 ||
          err?.status === 504;
        const isTransient503 = err?.status === 503;
        const isMissingModel = err?.status === 404;

        console.warn(
          JSON.stringify({
            event: "ai_gemini_attempt_failed",
            model: candidateModel,
            attempt,
            status: err?.status || (isTimeout ? 504 : 500),
            timeout: isTimeout,
          })
        );

        if (isTimeout || isMissingModel) {
          break; // Immediately advance to fallback model without waiting another timeout
        }
        if (isTransient503 && attempt < maxRetries) {
          await sleepImpl(backoffMs);
          continue;
        }
        if (isTransient503) {
          break; // Move on to fallback model
        }
        throw err; // Non-retryable error (e.g. 400, 401, 403, 429)
      }
    }
  }
  throw lastErr || new Error(CLINICAL_AI_UNAVAILABLE_MSG);
}

async function callDeepSeek({ apiKey, model, messages, maxTokens, patientInfo, fetchImpl }) {
  const knownPii = { patientName: patientInfo?._patientName };
  const rawExtra = patientInfo?.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";
  const systemExtra = anonymizeClinicalText(rawExtra, knownPii);
  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? `\n\n${systemExtra}` : "");
  const anonymizedMessages = anonymizeMessagesForExternalAI(messages || [], knownPii);

  const deepseekModel = model || "deepseek-chat";
  const signal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(60000)
      : undefined;
  const res = await fetchImpl("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    ...(signal ? { signal } : {}),
    body: JSON.stringify({
      model: deepseekModel,
      max_tokens: maxTokens,
      messages: [{ role: "system", content: fullSystem }, ...anonymizedMessages],
      temperature: 0.3,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`DeepSeek erro ${res.status}: ${JSON.stringify(data)}`);
    err.status = res.status;
    throw err;
  }

  return {
    text: data.choices?.[0]?.message?.content || "",
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0,
    model: deepseekModel,
  };
}

async function readJsonBody(request) {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false, body: null };
  }
}

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), geolocation=()",
};

// Garante os headers de segurança e o Cache-Control dos assets mesmo quando o
// Cloudflare dropa o arquivo `_headers` (workers-sdk#17192: deploys sem asset
// novo logam "No updated asset files to upload" e revertem o `_headers`). Como
// o Worker roda primeiro (run_worker_first = true), aplicamos aqui de forma
// idempotente — HTML nunca é cacheado; /assets/* (hasheado) é imutável.
function applyAssetHeaders(request, res) {
  const path = new URL(request.url).pathname;
  const headers = new Headers(res.headers);

  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }

  const contentType = headers.get("content-type") || "";
  if (contentType.includes("text/html") || path === "/sw.js") {
    headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
  } else if (path.startsWith("/assets/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  }

  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export async function handleWorkerRequest(request, env = {}, _ctx = null, deps = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const fetchImpl = deps.fetchImpl || fetch;
  const sleepImpl = deps.sleepImpl || defaultSleep;
  const supabaseAdmin = deps.supabaseClient !== undefined ? deps.supabaseClient : createSupabaseAdmin(env);

  // Sessão única no Supabase: redireciona www.sasyra.com.br -> sasyra.com.br (apex).
  // A sessão (access_token) do Supabase fica no localStorage por origem; manter dois
  // domínios fazia o login em www carregar sem dados (lista de pacientes travada).
  if (url.hostname === "www.sasyra.com.br") {
    const target = `https://sasyra.com.br${url.pathname}${url.search}`;
    return new Response(null, {
      status: 301,
      headers: {
        Location: target,
        "Cache-Control": "max-age=3600",
        ...buildCorsHeaders(request, env),
      },
    });
  }

  if (path.startsWith("/api/")) {
    const corsHeaders = buildCorsHeaders(request, env);

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (method === "GET" && (path === "/api/health" || path === "/api/health/")) {
      const providers = getAvailableProviders(env);
      const primary = providers[0] || { provider: "none" };
      const billingCfg = getBillingConfig(env);

      let supabaseConnected = false;
      let modulesCount = null;
      if (supabaseAdmin) {
        try {
          const { count, error } = await supabaseAdmin
            .from("specialty_modules")
            .select("id", { count: "exact", head: true });
          supabaseConnected = !error;
          modulesCount = count ?? null;
        } catch {
          supabaseConnected = false;
        }
      }

      console.log(JSON.stringify({ event: "health_check", supabaseConnected, provider: primary.provider }));

      return jsonResponse(
        {
          status: "ok",
          runtime: "cloudflare-workers",
          codeVersion: "trial-credit-fix-v10",
          provider: primary.provider,
          keyConfigured: providers.length > 0,
          supabaseAuthConfigured: Boolean(supabaseAdmin),
          supabaseConnected,
          modulesCount,
          billingProvider: billingCfg.provider,
          billingMode: billingCfg.mode,
        },
        200,
        { ...corsHeaders, "Cache-Control": "no-store" }
      );
    }

    if (method === "POST" && path === "/api/evidence/search") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }
      const {
        moduleId = "ortopedica",
        queixa = "",
        contextText = "",
        appliedScales = [],
        redFlags = [],
      } = parsed.body;
      const cacheKey = `${moduleId}::${String(queixa || "").trim().toLowerCase().slice(0, 120)}`;
      const cached = LIVE_EVIDENCE_EDGE_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.ts < LIVE_EVIDENCE_TTL_MS) {
        return jsonResponse({ ...cached.data, edgeCached: true }, 200, corsHeaders);
      }
      try {
        const result = await executeLiveEvidenceSearch({
          moduleId,
          queixa,
          contextText,
          appliedScales,
          redFlags,
          timeoutMs: 4200,
          maxPerSource: 5,
        });
        if (LIVE_EVIDENCE_EDGE_CACHE.size > 100) {
          const oldest = LIVE_EVIDENCE_EDGE_CACHE.keys().next().value;
          if (oldest) LIVE_EVIDENCE_EDGE_CACHE.delete(oldest);
        }
        LIVE_EVIDENCE_EDGE_CACHE.set(cacheKey, { ts: Date.now(), data: result });
        return jsonResponse({ ...result, edgeCached: false }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse(
          {
            queryInfo: null,
            approvedRecords: [],
            excludedRecords: [],
            basesQueried: [],
            errors: [String(err?.message || "live_search_error")],
          },
          200,
          corsHeaders
        );
      }
    }

    if (method === "POST" && path === "/api/anthropic") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }

      const authQuota = await verifyAuthAndQuota({
        authHeader: request.headers.get("authorization"),
        supabaseClient: supabaseAdmin,
      });
      if (!authQuota.ok) {
        return jsonResponse({ error: authQuota.error }, authQuota.status, corsHeaders);
      }

      const providers = getAvailableProviders(env);
      if (providers.length === 0) {
        console.error(JSON.stringify({ event: "ai_provider_missing", path }));
        return jsonResponse(
          { error: CLINICAL_AI_UNAVAILABLE_MSG, code: "AI_PROVIDER_UNAVAILABLE", retryable: true },
          503,
          corsHeaders
        );
      }

      const body = parsed.body;
      const maxTokens = Math.min(Math.max(body.max_tokens || 4096, 4096), 6144);
      const normalizedMessages = (body.messages || []).map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
      }));

      let result = null;
      let lastErr = null;
      for (const candidate of providers) {
        const model =
          candidate.provider === "gemini"
            ? (body.model?.startsWith("gemini") ? body.model : GEMINI_PRIMARY_MODEL)
            : "deepseek-chat";
        const providerStartedAt = Date.now();
        try {
          const res =
            candidate.provider === "gemini"
              ? await callGeminiWithResilience({
                  apiKey: candidate.key,
                  model,
                  messages: normalizedMessages,
                  maxTokens,
                  patientInfo: body,
                  fetchImpl,
                  sleepImpl,
                })
              : await callDeepSeek({
                  apiKey: candidate.key,
                  model,
                  messages: normalizedMessages,
                  maxTokens,
                  patientInfo: body,
                  fetchImpl,
                });
          if (isValidAiText(res?.text)) {
            result = res;
            break;
          }
          lastErr = new Error(`${candidate.provider} retornou conteúdo vazio/inválido`);
          lastErr.provider = candidate.provider;
          lastErr.model = model;
          lastErr.errorCategory = "empty_response";
          console.warn(JSON.stringify({ event: "ai_provider_empty", provider: candidate.provider, model, errorCategory: "empty_response", specialty: body?.specialty || null, elapsedMs: Date.now() - providerStartedAt, textLength: res?.text?.length || 0 }));
        } catch (err) {
          const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError" || err?.status === 504;
          const errorCategory = isTimeout ? "timeout" : err?.status === 429 ? "rate_limit" : /402|insufficient_balance/i.test(err?.message || "") ? "insufficient_balance" : err?.status >= 500 ? "provider_5xx" : "provider_error";
          err.provider = err.provider || candidate.provider;
          err.model = err.model || model;
          err.timeout = isTimeout;
          err.errorCategory = err.errorCategory || errorCategory;
          lastErr = err;
          console.warn(JSON.stringify({ event: "ai_provider_error", provider: candidate.provider, model, errorCategory: err.errorCategory, specialty: body?.specialty || null, moduleId: body?._moduleId || null, elapsedMs: Date.now() - providerStartedAt, status: err?.status || null, timeout: isTimeout, message: err?.message || "" }));
          if (err.status === 429 && providers.length === 1) break;
        }
      }

      if (!result || !isValidAiText(result.text)) {
        const errMsg = lastErr?.message || CLINICAL_AI_UNAVAILABLE_MSG;
        if (lastErr?.status === 429 || /\b429\b|RESOURCE_EXHAUSTED|rate.?limit/i.test(errMsg)) {
          return jsonResponse(
            {
              error:
                "Limite temporário de requisições da camada gratuita da IA atingido (HTTP 429). Aguarde alguns segundos e tente novamente — nenhuma avaliação do seu Trial foi descontada.",
              code: "AI_RATE_LIMIT",
              retryable: true,
            },
            429,
            corsHeaders
          );
        }
        const isInsufficientBalance = /402|insufficient_balance/i.test(errMsg);
        const diagnostics = {
          provider: lastErr?.provider || null,
          model: lastErr?.model || null,
          timeout: Boolean(lastErr?.timeout),
          errorCategory: lastErr?.errorCategory || (isInsufficientBalance ? "insufficient_balance" : "provider_unavailable"),
          status: lastErr?.status || 503,
        };
        console.error(JSON.stringify({ event: "ai_provider_failed", specialty: body?.specialty || null, moduleId: body?._moduleId || null, ...diagnostics, invalidResult: !result, resultTextLength: result?.text?.length ?? 0, message: errMsg }));
        return jsonResponse(
          {
            error: CLINICAL_AI_UNAVAILABLE_MSG,
            code: isInsufficientBalance ? "AI_PROVIDER_INSUFFICIENT_BALANCE" : "AI_PROVIDER_UNAVAILABLE",
            retryable: true,
            diagnostics,
          },
          isInsufficientBalance ? 502 : 503,
          corsHeaders
        );
      }

      // Nunca descontar crédito de resposta vazia/inválida; e remover URLs cruas.
      result = { ...result, text: stripRawUrls(result.text) };

      const updatedQuota =
        (await recordAIUsage({
          supabaseClient: supabaseAdmin,
          userId: authQuota.user.id,
          quota: authQuota.quota,
          payload: body,
          result,
        })) || authQuota.quota;

      console.log(
        JSON.stringify({
          event: "ai_analysis_ok",
          model: result.model,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
        })
      );

      return jsonResponse(
        {
          content: result.text ? [{ text: result.text }] : [],
          model: result.model,
          usage: {
            input_tokens: result.inputTokens,
            output_tokens: result.outputTokens,
          },
          quota: updatedQuota,
          stop_reason: "stop",
        },
        200,
        { ...corsHeaders, "Cache-Control": "no-store" }
      );
    }

    // Recupera a última análise gravada para o usuário (sem gerar de novo).
    // Usado pelo frontend para exibir uma análise que o servidor já gravou,
    // mesmo que a resposta original tenha se perdido (timeout de rede).
    if (method === "GET" && path === "/api/ai/latest") {
      try {
        const authHeader = request.headers.get("authorization");
        const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
        if (!token) {
          return jsonResponse({ error: "Autenticação obrigatória." }, 401, corsHeaders);
        }
        if (!supabaseAdmin) {
          return jsonResponse({ found: false, reason: "Supabase admin não configurado." }, 200, corsHeaders);
        }
        const { data: userData } = await supabaseAdmin.auth.getUser(token);
        if (!userData?.user) {
          return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
        }
        const patientId = url.searchParams.get("patientId");
        const moduleId = url.searchParams.get("moduleId");
        const assessmentId = url.searchParams.get("assessmentId");
        const hasPatientParam = patientId != null && String(patientId).trim() !== "";
        const numericPid = hasPatientParam ? Number(patientId) : null;
        const hasAssessmentParam = assessmentId != null && String(assessmentId).trim() !== "";
        const noStoreHeaders = { ...corsHeaders, "Cache-Control": "no-store" };

        if (hasPatientParam && (!Number.isInteger(numericPid) || numericPid <= 0)) {
          return jsonResponse({ found: false, serverNow: new Date().toISOString() }, 200, noStoreHeaders);
        }

        const runLatestQuery = async (withAssessmentFilter) => {
          let query = supabaseAdmin
            .from("ai_analyses")
            .select("id, patient_id, module_id, model, response_text, created_at")
            .eq("user_id", userData.user.id)
            .order("created_at", { ascending: false })
            .limit(1);
          if (moduleId) query = query.eq("module_id", moduleId);
          if (hasPatientParam) query = query.eq("patient_id", numericPid);
          if (withAssessmentFilter && hasAssessmentParam) {
            query = query.eq("assessment_id", String(assessmentId));
          }
          return await query;
        };

        let { data: rows, error } = await runLatestQuery(hasAssessmentParam);
        // Se a coluna assessment_id ainda não existir no schema, repete mantendo patient_id + module_id.
        if (error && hasAssessmentParam) {
          ({ data: rows, error } = await runLatestQuery(false));
        }
        if (error || !Array.isArray(rows) || rows.length === 0) {
          return jsonResponse({ found: false, serverNow: new Date().toISOString() }, 200, noStoreHeaders);
        }
        const row = rows[0];
        const quota = await readUserQuota({ supabaseClient: supabaseAdmin, userId: userData.user.id }).catch(() => null);
        return jsonResponse(
          {
            found: true,
            responseText: row.response_text || "",
            model: row.model || null,
            moduleId: row.module_id || null,
            patientId: row.patient_id ?? null,
            assessmentId: row.assessment_id ?? null,
            createdAt: row.created_at || null,
            serverNow: new Date().toISOString(),
            quota,
          },
          200,
          noStoreHeaders
        );
      } catch (err) {
        return jsonResponse({ found: false, reason: err?.message || "erro" }, 200, { ...corsHeaders, "Cache-Control": "no-store" });
      }
    }

    if (method === "POST" && path === "/api/billing/checkout") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }
      try {
        const {
          planKey,
          billing,
          paymentMethod,
          customer,
          creditCard,
          creditCardHolderInfo,
        } = parsed.body;
        const authHeader = request.headers.get("authorization");
        let user = {
          id: null,
          email: customer?.email || null,
          name: customer?.name || null,
        };
        if (supabaseAdmin) {
          const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
          if (!token) {
            return jsonResponse({ error: "Autenticação obrigatória para iniciar assinatura." }, 401, corsHeaders);
          }
          const { data } = await supabaseAdmin.auth.getUser(token);
          if (!data?.user) {
            return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
          }
          user = {
            id: data.user.id,
            email: data.user.email,
            name: data.user.user_metadata?.nome || customer?.name || null,
          };
        } else {
          user = {
            id: parsed.body?.userId || null,
            email: parsed.body?.email || customer?.email || null,
            name: customer?.name || null,
          };
        }

        const remoteIp =
          request.headers.get("cf-connecting-ip") ||
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          "127.0.0.1";
        const origin = request.headers.get("origin") || url.origin;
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
          config: getBillingConfig(env),
          supabaseClient: supabaseAdmin,
          fetchImpl,
        });
        return jsonResponse(session, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao iniciar checkout." }, err?.status || 502, corsHeaders);
      }
    }

    if (method === "GET" && path === "/api/billing/status") {
      try {
        let userId = url.searchParams.get("userId") || null;
        const authHeader = request.headers.get("authorization");

        if (supabaseAdmin) {
          const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
          if (!token) {
            return jsonResponse({ error: "Autenticação obrigatória para consultar status do pagamento." }, 401, corsHeaders);
          }
          const { data } = await supabaseAdmin.auth.getUser(token);
          if (!data?.user) {
            return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
          }
          userId = data.user.id;
        }

        const statusRes = await checkBillingPaymentStatus({
          paymentId: url.searchParams.get("paymentId"),
          subscriptionId: url.searchParams.get("subscriptionId"),
          planKey: url.searchParams.get("planKey"),
          billing: url.searchParams.get("billing") || "monthly",
          userId,
          supabaseClient: supabaseAdmin,
          config: getBillingConfig(env),
          fetchImpl,
        });
        return jsonResponse(statusRes, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao verificar pagamento." }, err?.status || 502, corsHeaders);
      }
    }

    if (method === "POST" && path === "/api/billing/cancel") {
      const parsed = await readJsonBody(request);
      try {
        const authHeader = request.headers.get("authorization");
        const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
        if (!token) {
          return jsonResponse({ error: "Autenticação obrigatória para cancelar assinatura." }, 401, corsHeaders);
        }
        if (!supabaseAdmin) {
          return jsonResponse({ error: "Supabase admin não configurado no servidor." }, 500, corsHeaders);
        }
        const { data } = await supabaseAdmin.auth.getUser(token);
        if (!data?.user) {
          return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
        }
        const cancelRes = await cancelSubscriptionInGateway({
          supabaseClient: supabaseAdmin,
          userId: data.user.id,
          reason: parsed.body?.reason,
          config: getBillingConfig(env),
          fetchImpl,
        });
        return jsonResponse(cancelRes, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao cancelar assinatura." }, err?.status || 502, corsHeaders);
      }
    }

    if (method === "POST" && path === "/api/billing/webhook") {
      const startedAt = Date.now();
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        console.error(JSON.stringify({ event: "billing_webhook_invalid_json", elapsedMs: Date.now() - startedAt }));
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }
      try {
        const headerObj = {};
        request.headers.forEach((val, key) => {
          headerObj[key.toLowerCase()] = val;
        });
        const result = await processBillingWebhook({
          headers: headerObj,
          body: parsed.body,
          supabaseClient: supabaseAdmin,
          config: getBillingConfig(env),
        });
        const elapsedMs = Date.now() - startedAt;
        if (result.status === 401) {
          const cfg = getBillingConfig(env);
          console.error(JSON.stringify({
            event: "billing_webhook_unauthorized",
            provider: result.provider || cfg.provider || "asaas",
            billingMode: cfg.mode,
            authReason: result.authReason || "unauthorized",
            hasAsaasHeader: Boolean(headerObj["asaas-access-token"]),
            incomingTokenLen: result.incomingTokenLen ?? 0,
            configuredTokenLen: result.configuredTokenLen ?? 0,
            hasStripeHeader: Boolean(headerObj["stripe-signature"]),
            eventType: parsed.body?.event || parsed.body?.type || "unknown",
            elapsedMs,
          }));
        } else if (result.warning) {
          console.error(JSON.stringify({
            event: "billing_webhook_warning",
            provider: result.provider,
            eventType: result.eventType,
            externalEventId: result.externalEventId,
            warning: result.warning,
            elapsedMs,
          }));
        } else {
          console.log(JSON.stringify({
            event: result.duplicate ? "billing_webhook_duplicate" : "billing_webhook_processed",
            provider: result.provider,
            eventType: result.eventType,
            externalEventId: result.externalEventId,
            action: result.action,
            elapsedMs,
          }));
        }
        return jsonResponse(result, result.status || 200, corsHeaders);
      } catch (err) {
        console.error(JSON.stringify({ event: "billing_webhook_error", message: err?.message, elapsedMs: Date.now() - startedAt }));
        return jsonResponse({ error: err?.message || "Erro ao processar webhook de pagamento." }, 500, corsHeaders);
      }
    }

    if (method === "GET" && path === "/api/billing/webhook-health") {
      const authHeader = request.headers.get("authorization");
      const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
      if (!token || !supabaseAdmin) {
        return jsonResponse({ error: "Autenticação obrigatória." }, 401, corsHeaders);
      }
      const { data } = await supabaseAdmin.auth.getUser(token);
      if (!data?.user) {
        return jsonResponse({ error: "Sessão inválida." }, 401, corsHeaders);
      }
      const sinceIso = new Date(Date.now() - 7 * 86400000).toISOString();
      const { data: recentEvents, error: evErr } = await supabaseAdmin
        .from("billing_events")
        .select("id, provider, event_type, external_event_id, processed_at")
        .gte("processed_at", sinceIso)
        .order("processed_at", { ascending: false })
        .limit(50);
      const billingCfg = getBillingConfig(env);
      return jsonResponse({
        ok: !evErr,
        provider: billingCfg.provider,
        mode: billingCfg.mode,
        webhookAuthConfigured: Boolean(billingCfg.asaasWebhookToken || billingCfg.stripeWebhookSecret),
        eventsLast7Days: Array.isArray(recentEvents) ? recentEvents.length : 0,
        lastEventAt: recentEvents?.[0]?.processed_at || null,
      }, 200, corsHeaders);
    }

    if (method === "GET" && path === "/api/modules/status") {
      try {
        const authHeader = request.headers.get("authorization");
        const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
        if (!token) {
          return jsonResponse({ error: "Autenticação obrigatória." }, 401, corsHeaders);
        }
        if (!supabaseAdmin) {
          return jsonResponse({ error: "Supabase admin não configurado no servidor." }, 500, corsHeaders);
        }
        const { data } = await supabaseAdmin.auth.getUser(token);
        if (!data?.user) {
          return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
        }
        const result = await getModuleEntitlementStatus({
          supabaseClient: supabaseAdmin,
          userId: data.user.id,
        });
        return jsonResponse(result, result.status || 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao consultar módulos ativos." }, err?.status || 500, corsHeaders);
      }
    }

    if (method === "POST" && path === "/api/modules/activate") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }
      try {
        const authHeader = request.headers.get("authorization");
        const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
        if (!token) {
          return jsonResponse({ error: "Autenticação obrigatória." }, 401, corsHeaders);
        }
        if (!supabaseAdmin) {
          return jsonResponse({ error: "Supabase admin não configurado no servidor." }, 500, corsHeaders);
        }
        const { data } = await supabaseAdmin.auth.getUser(token);
        if (!data?.user) {
          return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
        }
        const result = await activateModuleServer({
          supabaseClient: supabaseAdmin,
          userId: data.user.id,
          moduleId: parsed.body.moduleId,
        });
        return jsonResponse(result, result.status || 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao ativar especialidade." }, err?.status || 500, corsHeaders);
      }
    }

    if (method === "POST" && path === "/api/modules/deactivate") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }
      try {
        const authHeader = request.headers.get("authorization");
        const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
        if (!token) {
          return jsonResponse({ error: "Autenticação obrigatória." }, 401, corsHeaders);
        }
        if (!supabaseAdmin) {
          return jsonResponse({ error: "Supabase admin não configurado no servidor." }, 500, corsHeaders);
        }
        const { data } = await supabaseAdmin.auth.getUser(token);
        if (!data?.user) {
          return jsonResponse({ error: "Token inválido ou expirado." }, 401, corsHeaders);
        }
        const result = await deactivateModuleServer({
          supabaseClient: supabaseAdmin,
          userId: data.user.id,
          moduleId: parsed.body.moduleId,
        });
        return jsonResponse(result, result.status || 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao desativar especialidade." }, err?.status || 500, corsHeaders);
      }
    }

    if (method === "GET" && path === "/api/tokens") {
      const now = new Date();
      const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const emptyBucket = { inputTokens: 0, outputTokens: 0, totalTokens: 0, analyses: 0, totalAnalyses: 0 };
      const emptySummary = {
        currentMonth: { ...emptyBucket },
        allTime: { ...emptyBucket },
        months: [],
      };
      try {
        const authHeader = request.headers.get("authorization");
        const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
        if (!supabaseAdmin || !token) {
          return jsonResponse(emptySummary, 200, corsHeaders);
        }
        const { data: userData } = await supabaseAdmin.auth.getUser(token);
        if (!userData?.user) {
          return jsonResponse(emptySummary, 200, corsHeaders);
        }
        const { data: rows, error } = await supabaseAdmin
          .from("ai_analyses")
          .select("input_tokens, output_tokens, created_at")
          .eq("user_id", userData.user.id);
        if (error || !Array.isArray(rows)) {
          return jsonResponse(emptySummary, 200, corsHeaders);
        }

        const byMonth = {};
        const allTime = { inputTokens: 0, outputTokens: 0, totalTokens: 0, analyses: 0, totalAnalyses: 0 };
        for (const r of rows) {
          const inpTok = Number(r.input_tokens || 0);
          const outTok = Number(r.output_tokens || 0);
          const totTok = inpTok + outTok;
          const mk = String(r.created_at || "").slice(0, 7) || currentMonthKey;
          allTime.inputTokens += inpTok;
          allTime.outputTokens += outTok;
          allTime.totalTokens += totTok;
          allTime.analyses += 1;
          allTime.totalAnalyses += 1;
          if (!byMonth[mk]) {
            byMonth[mk] = { month: mk, inputTokens: 0, outputTokens: 0, totalTokens: 0, analyses: 0, totalAnalyses: 0 };
          }
          byMonth[mk].inputTokens += inpTok;
          byMonth[mk].outputTokens += outTok;
          byMonth[mk].totalTokens += totTok;
          byMonth[mk].analyses += 1;
          byMonth[mk].totalAnalyses += 1;
        }
        return jsonResponse(
          {
            currentMonth: byMonth[currentMonthKey] || { ...emptyBucket },
            allTime,
            months: Object.values(byMonth).sort((a, b) => b.month.localeCompare(a.month)),
          },
          200,
          corsHeaders
        );
      } catch {
        return jsonResponse(emptySummary, 200, corsHeaders);
      }
    }

    return jsonResponse({ error: "Endpoint de API não encontrado." }, 404, corsHeaders);
  }

  if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
    const assetRes = await env.ASSETS.fetch(request);
    if (
      assetRes.status === 404 &&
      method === "GET" &&
      !path.startsWith("/assets/") &&
      !/\.[a-zA-Z0-9]{1,8}$/.test(path)
    ) {
      const indexReq = new Request(new URL("/index.html", request.url), {
        method: "GET",
        headers: request.headers,
      });
      const fallbackRes = await env.ASSETS.fetch(indexReq);
      return applyAssetHeaders(request, fallbackRes);
    }
    return applyAssetHeaders(request, assetRes);
  }

  return new Response("Not Found", { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    return handleWorkerRequest(request, env, ctx);
  },
};
