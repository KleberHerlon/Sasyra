import { createClient } from "@supabase/supabase-js";
import { getSystemPromptForSpecialty } from "../src/core/ai/promptRegistry.js";
import { anonymizeClinicalText, anonymizeMessagesForExternalAI } from "../src/core/ai/lgpdAnonymizer.js";
import { verifyAuthAndQuota, recordAIUsage } from "../server/authQuotaService.js";
import { createCheckoutSession, processBillingWebhook, getBillingConfig } from "../server/billingService.js";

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
  return getSystemPromptForSpecialty(
    patientInfo?.specialty || "fisioterapia",
    patientInfo?.language || "pt-BR"
  );
}

async function callGemini({ apiKey, model, messages, maxTokens, patientInfo, fetchImpl }) {
  const geminiModel = model?.startsWith("gemini") ? model : "gemini-3.5-flash-lite";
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

  const res = await fetchImpl(
    `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: fullSystem }] },
        contents,
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature: 0.15,
          topP: 0.85,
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

async function callDeepSeek({ apiKey, model, messages, maxTokens, patientInfo, fetchImpl }) {
  const knownPii = { patientName: patientInfo?._patientName };
  const rawExtra = patientInfo?.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";
  const systemExtra = anonymizeClinicalText(rawExtra, knownPii);
  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? `\n\n${systemExtra}` : "");
  const anonymizedMessages = anonymizeMessagesForExternalAI(messages || [], knownPii);

  const deepseekModel = model || "deepseek-chat";
  const res = await fetchImpl("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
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

export async function handleWorkerRequest(request, env = {}, _ctx = null, deps = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const fetchImpl = deps.fetchImpl || fetch;
  const supabaseAdmin = deps.supabaseClient !== undefined ? deps.supabaseClient : createSupabaseAdmin(env);

  if (path.startsWith("/api/")) {
    const corsHeaders = buildCorsHeaders(request, env);

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (method === "GET" && path === "/api/health") {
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
          provider: primary.provider,
          keyConfigured: providers.length > 0,
          supabaseAuthConfigured: Boolean(supabaseAdmin),
          supabaseConnected,
          modulesCount,
          billingProvider: billingCfg.provider,
          billingMode: billingCfg.mode,
        },
        200,
        corsHeaders
      );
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
        return jsonResponse(
          { error: "Nenhuma chave de IA configurada. Defina GEMINI_API_KEY via wrangler secret." },
          500,
          corsHeaders
        );
      }

      const body = parsed.body;
      const maxTokens = Math.min(body.max_tokens || 2800, 4000);
      const normalizedMessages = (body.messages || []).map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
      }));

      let result = null;
      let lastErr = null;
      for (const candidate of providers) {
        const model =
          candidate.provider === "gemini"
            ? (body.model?.startsWith("gemini") ? body.model : "gemini-3.5-flash-lite")
            : (body.model || "deepseek-chat");
        try {
          result =
            candidate.provider === "gemini"
              ? await callGemini({
                  apiKey: candidate.key,
                  model,
                  messages: normalizedMessages,
                  maxTokens,
                  patientInfo: body,
                  fetchImpl,
                })
              : await callDeepSeek({
                  apiKey: candidate.key,
                  model,
                  messages: normalizedMessages,
                  maxTokens,
                  patientInfo: body,
                  fetchImpl,
                });
          break;
        } catch (err) {
          lastErr = err;
          if (err.status === 429 && providers.length === 1) break;
        }
      }

      if (!result) {
        const errMsg = lastErr?.message || "Erro ao comunicar com API de IA.";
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
        return jsonResponse(
          {
            error: errMsg,
            code: isInsufficientBalance ? "AI_PROVIDER_INSUFFICIENT_BALANCE" : "AI_PROVIDER_UNAVAILABLE",
          },
          isInsufficientBalance ? 502 : 503,
          corsHeaders
        );
      }

      await recordAIUsage({
        supabaseClient: supabaseAdmin,
        userId: authQuota.user.id,
        quota: authQuota.quota,
        payload: body,
        result,
      });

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
          quota: authQuota.quota,
          stop_reason: "stop",
        },
        200,
        corsHeaders
      );
    }

    if (method === "POST" && path === "/api/billing/checkout") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
        return jsonResponse({ error: "Corpo JSON inválido." }, 400, corsHeaders);
      }
      try {
        const { planKey, billing } = parsed.body;
        let user = { id: parsed.body?.userId || null, email: parsed.body?.email || null };

        const authHeader = request.headers.get("authorization");
        if (supabaseAdmin && authHeader) {
          const token = authHeader.replace(/^Bearer\s+/i, "").trim();
          if (token) {
            const { data } = await supabaseAdmin.auth.getUser(token);
            if (data?.user) {
              user = { id: data.user.id, email: data.user.email };
            }
          }
        }

        const origin = request.headers.get("origin") || url.origin;
        const session = await createCheckoutSession({
          planKey,
          billing,
          user,
          origin,
          config: getBillingConfig(env),
          fetchImpl,
        });
        return jsonResponse(session, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Erro ao iniciar checkout." }, err?.status || 502, corsHeaders);
      }
    }

    if (method === "POST" && path === "/api/billing/webhook") {
      const parsed = await readJsonBody(request);
      if (!parsed.ok || !parsed.body) {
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
        return jsonResponse(result, result.status || 200, corsHeaders);
      } catch (err) {
        console.error(JSON.stringify({ event: "billing_webhook_error", message: err?.message }));
        return jsonResponse({ error: err?.message || "Erro ao processar webhook de pagamento." }, 500, corsHeaders);
      }
    }

    return jsonResponse({ error: "Endpoint de API não encontrado." }, 404, corsHeaders);
  }

  if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
    return env.ASSETS.fetch(request);
  }

  return new Response("Not Found", { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    return handleWorkerRequest(request, env, ctx);
  },
};
