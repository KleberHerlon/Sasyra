import { getSystemPromptForSpecialty } from "../core/ai/promptRegistry";
import { anonymizeClinicalText, anonymizeMessagesForExternalAI } from "../core/ai/lgpdAnonymizer";
import { isValidAiText, stripRawUrls } from "../core/ai/aiValidation";
import { supabase } from "./supabase";

export const CLINICAL_AI_UNAVAILABLE_MSG =
  "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";

// Re-export para retrocompatibilidade (testes/consumidores já importam daqui).
export { isValidAiText, stripRawUrls };

const GEMINI_DIRECT_TIMEOUT_MS = 20000;
const DEEPSEEK_DIRECT_TIMEOUT_MS = 30000;
const PROXY_TIMEOUT_MS = 95000;
const RECOVERY_WINDOW_MS = 300000;
const RECOVERY_POLL_TIMEOUT_MS = 300000;
const RECOVERY_POLL_INTERVAL_MS = 2000;

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const err = new Error(`${label} demorou mais de ${Math.round(ms / 1000)}s.`);
      err.name = "TimeoutError";
      err.code = "AI_TIMEOUT";
      reject(err);
    }, ms);
    promise.then(
      (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } },
      (e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } },
    );
  });
}

/**
 * Cliente de IA isolado do motor do prontuário.
 * - Nenhuma chave secreta hardcoded no bundle do frontend.
 * - Prioriza o endpoint seguro do servidor e só usa chamada direta se configurada em ambiente dev.
 */

export function getAIConfig() {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem("sasyra_ai_config");
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export function saveAIConfig(config) {
  const current = getAIConfig();
  const merged = { ...current, ...config };
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem("sasyra_ai_config", JSON.stringify(merged)); } catch {}
  }
  return merged;
}

function resolveEnvKey(name) {
  try {
    return (typeof import.meta !== "undefined" && import.meta.env && import.meta.env[name]) || "";
  } catch {
    return "";
  }
}

async function callGeminiDirect(messages, maxTokens, systemExtra, specialty, signal, language = "pt-BR", knownPii = {}) {
  const config = getAIConfig();
  const apiKey = config.geminiKey || resolveEnvKey("VITE_GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_KEY_MISSING");

  const basePrompt = getSystemPromptForSpecialty(specialty, language);
  const cleanExtra = anonymizeClinicalText(systemExtra, knownPii);
  const fullSystem = basePrompt + (cleanExtra ? "\n\n" + cleanExtra : "");

  const anonymizedMsgs = anonymizeMessagesForExternalAI(messages || [], knownPii);
  const contents = anonymizedMsgs.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: fullSystem }] },
        contents,
        generationConfig: {
          maxOutputTokens: Math.min(Math.max(maxTokens, 4096), 6144),
          temperature: 0.15,
          topP: 0.85,
          thinkingConfig: { thinkingLevel: "LOW" },
        },
      }),
    },
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(
      res.status === 429
        ? "Limite temporário de requisições da IA atingido (HTTP 429). Aguarde alguns segundos e tente novamente — nenhuma avaliação do seu Trial foi descontada."
        : `Gemini erro ${res.status}: ${JSON.stringify(err)}`
    );
    error.status = res.status;
    error.code = res.status === 429 ? "AI_RATE_LIMIT" : "GEMINI_ERROR";
    throw error;
  }

  const data = await res.json();
  const text =
    data.candidates?.[0]?.content?.parts
      ?.filter(p => !p.thought && typeof p.text === "string")
      .map(p => p.text)
      .join("") || "";

  return {
    text,
    inputTokens: data.usageMetadata?.promptTokenCount || 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
    model: "gemini-3.5-flash-lite",
  };
}

async function callDeepSeekDirect(messages, maxTokens, systemExtra, specialty, signal, language = "pt-BR") {
  const config = getAIConfig();
  const apiKey = config.deepseekKey || resolveEnvKey("VITE_DEEPSEEK_API_KEY");
  if (!apiKey) throw new Error("DEEPSEEK_KEY_MISSING");

  const basePrompt = getSystemPromptForSpecialty(specialty, language);
  const fullSystem = basePrompt + (systemExtra ? "\n\n" + systemExtra : "");

  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal,
    body: JSON.stringify({
      model: "deepseek-chat",
      max_tokens: Math.min(maxTokens, 4000),
      messages: [
        { role: "system", content: fullSystem },
        ...(messages || []),
      ],
      temperature: 0.3,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`DeepSeek erro ${res.status}: ${JSON.stringify(err)}`);
  }

  const data = await res.json();

  return {
    text: data.choices?.[0]?.message?.content || "",
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0,
    model: "deepseek-chat",
  };
}

async function getSupabaseAccessToken() {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

async function callProxy(payload, signal) {
  const headers = { "Content-Type": "application/json" };
  const token = await getSupabaseAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch("/api/anthropic", {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const rawDetail = err.error || JSON.stringify(err);
    const error = new Error(rawDetail || CLINICAL_AI_UNAVAILABLE_MSG);
    error.status = res.status;
    error.code = err.code || null;
    throw error;
  }

  const d = await res.json();
  return {
    text: d.content?.map(c => c.text || "").join("\n") || "",
    inputTokens: d.usage?.input_tokens || 0,
    outputTokens: d.usage?.output_tokens || 0,
    model: d.model || "proxy",
    quota: d.quota || null,
  };
}

/**
 * Busca no servidor (ai_analyses) a última análise gravada para o usuário,
 * opcionalmente filtrada por módulo/paciente. SEM gerar de novo e SEM consumir
 * crédito. Usada (a) na recuperação pós-falha e (b) ao ABRIR avaliação/relatório
 * para exibir a análise já existente.
 */
export async function fetchLatestSavedAnalysis({ moduleId = null, patientId = null, assessmentId = null, signal = null, maxAgeMs = null } = {}) {
  try {
    const token = await getSupabaseAccessToken();
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const params = new URLSearchParams();
    if (moduleId) params.set("moduleId", moduleId);
    if (patientId != null && patientId !== "") params.set("patientId", String(patientId));
    if (assessmentId != null && assessmentId !== "") params.set("assessmentId", String(assessmentId));
    const qs = params.toString();
    const res = await fetch(`/api/ai/latest${qs ? `?${qs}` : ""}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal,
    });
    if (!res.ok) return null;
    const d = await res.json().catch(() => ({}));
    if (!d?.found || !isValidAiText(d.responseText)) return null;
    // Sem limite de idade por padrão (exibir histórico do paciente ao abrir).
    // Callers de recuperação pós-falha passam maxAgeMs para aceitar só o recente.
    // Usa serverNow quando disponível e tolera até 60s de clock skew negativo.
    if (maxAgeMs != null) {
      const refNowMs = d.serverNow ? new Date(d.serverNow).getTime() : Date.now();
      const createdMs = d.createdAt ? new Date(d.createdAt).getTime() : NaN;
      const ageMs = Number.isFinite(createdMs) ? refNowMs - createdMs : Infinity;
      if (ageMs < -60000 || ageMs > maxAgeMs) return null;
    }
    return {
      text: stripRawUrls(d.responseText),
      inputTokens: 0,
      outputTokens: 0,
      model: d.model || "recovered",
      recovered: true,
      patientId: d.patientId ?? null,
      assessmentId: d.assessmentId ?? null,
      quota: d.quota || null,
      createdAt: d.createdAt || null,
      serverNow: d.serverNow || null,
    };
  } catch {
    return null;
  }
}

async function recoverLatestAnalysis(
  signal,
  onRecovering,
  timeoutMs = RECOVERY_POLL_TIMEOUT_MS,
  intervalMs = RECOVERY_POLL_INTERVAL_MS,
  { moduleId = null, patientId = null } = {},
) {
  // O Worker pode gravar a análise DEPOIS de o proxy ter respondido/timeout.
  // Faz polling de /api/ai/latest por até 5 minutos para exibir a análise recém-gravada
  // sem re-gerar e sem consumir outro crédito.
  if (typeof onRecovering === "function") onRecovering(true);
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      if (signal?.aborted) return null;
      const saved = await fetchLatestSavedAnalysis({
        moduleId,
        patientId,
        signal,
        maxAgeMs: RECOVERY_WINDOW_MS,
      });
      if (saved) return saved;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  } finally {
    if (typeof onRecovering === "function") onRecovering(false);
  }
  return null;
}

export async function runAIAnalysis(payload, signal, onRecovering, poll = {}) {
  const pollTimeoutMs = poll.pollTimeoutMs ?? RECOVERY_POLL_TIMEOUT_MS;
  const pollIntervalMs = poll.pollIntervalMs ?? RECOVERY_POLL_INTERVAL_MS;
  const m = (payload.messages || []).map(msg => ({
    role: msg.role === "assistant" ? "assistant" : "user",
    content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
  }));
  const maxTokens = Math.min(Math.max(payload.max_tokens || 4096, 4096), 6144);
  const systemExtra = payload.system || "";
  const specialty = payload.specialty || payload.domain || "fisioterapia";
  const language = payload.language || "pt-BR";
  const knownPii = { patientName: payload._patientName };
  const anonymizedMsgs = anonymizeMessagesForExternalAI(m, knownPii);

  const proxyPayload = {
    ...payload,
    specialty,
    language,
    _patientName: "Paciente Anonimizado",
    model: payload.model?.startsWith("gemini") ? payload.model : "gemini-3.5-flash-lite",
    max_tokens: maxTokens,
    messages: anonymizedMsgs,
  };

  let lastStatus = null;
  let lastCode = null;
  let lastDiagnostics = null;
  let shouldPoll = false;

  const classifyClientErr = (err, provider, model) => {
    const isTimeout = err?.name === "TimeoutError" || err?.code === "AI_TIMEOUT" || err?.status === 504;
    const category = isTimeout
      ? "timeout"
      : err?.status === 429
        ? "rate_limit"
        : err?.code === "AI_PROVIDER_INSUFFICIENT_BALANCE"
          ? "insufficient_balance"
          : (err?.status >= 500 ? "provider_5xx" : "network_or_client");
    return {
      provider,
      model,
      timeout: isTimeout,
      errorCategory: category,
      status: err?.status || (isTimeout ? 504 : 503),
    };
  };

  const settle = (res) => {
    if (!res) return null;
    const valid = isValidAiText(res.text);
    if (!valid) return null;
    return { ...res, text: stripRawUrls(res.text) };
  };

  try {
    const proxyStartedAt = Date.now();
    const res = await withTimeout(callProxy(proxyPayload, signal), PROXY_TIMEOUT_MS, "Servidor de IA");
    const settled = settle(res);
    if (settled) return settled;
    // Resposta vazia/inválida: o Worker pode ter gravado antes de perder a resposta.
    shouldPoll = true;
    lastDiagnostics = { provider: "worker_proxy", model: proxyPayload.model, timeout: false, errorCategory: "empty_response", status: 200, elapsedMs: Date.now() - proxyStartedAt };
    console.warn("Serviço principal de IA retornou conteúdo vazio/inválido, tentando recuperação/fallback.", lastDiagnostics);
  } catch (proxyErr) {
    if (
      proxyErr.name === "AbortError" ||
      proxyErr.status === 401 ||
      proxyErr.status === 403 ||
      proxyErr.status === 429
    ) {
      throw proxyErr;
    }
    const definitiveFailure =
      proxyErr.code === "AI_PROVIDER_UNAVAILABLE" ||
      proxyErr.code === "AI_PROVIDER_INSUFFICIENT_BALANCE";
    shouldPoll = !definitiveFailure;
    lastStatus = proxyErr.status || null;
    lastCode = proxyErr.code || null;
    lastDiagnostics = proxyErr.diagnostics || classifyClientErr(proxyErr, "worker_proxy", proxyPayload.model);
    console.warn("Serviço principal de IA indisponível, tentando recuperação/fallback:", { message: proxyErr.message, ...lastDiagnostics });
  }

  // Recuperação: se o servidor já gravou uma análise válida (mas a resposta se
  // perdeu por timeout), exibe essa análise em vez de re-gerar / consumir de novo.
  if (shouldPoll) {
    try {
      const recovered = await recoverLatestAnalysis(signal, onRecovering, pollTimeoutMs, pollIntervalMs, {
        moduleId: payload._moduleId || payload.specialty || null,
        patientId: payload._patientId ?? null,
      });
      if (recovered) {
        console.warn("Análise recuperada do servidor (sem re-gerar, sem novo crédito).");
        return recovered;
      }
    } catch { /* segue para fallback */ }
  }

  try {
    const res = await withTimeout(
      callGeminiDirect(anonymizedMsgs, maxTokens, systemExtra, specialty, signal, language, knownPii),
      GEMINI_DIRECT_TIMEOUT_MS,
      "Gemini"
    );
    const settled = settle(res);
    if (settled) return settled;
    console.warn("Gemini direto retornou conteúdo vazio/inválido, tentando DeepSeek.");
  } catch (gmErr) {
    if (gmErr.name === "AbortError" || gmErr.status === 429) throw gmErr;
    if (gmErr.message !== "GEMINI_KEY_MISSING") {
      lastStatus = lastStatus || gmErr.status || null;
      lastCode = lastCode || gmErr.code || null;
      console.warn("Gemini direto falhou:", gmErr.message);
    }
  }

  try {
    const res = await withTimeout(
      callDeepSeekDirect(anonymizedMsgs, maxTokens, systemExtra, specialty, signal, language),
      DEEPSEEK_DIRECT_TIMEOUT_MS,
      "DeepSeek"
    );
    const settled = settle(res);
    if (settled) return settled;
    console.warn("DeepSeek direto retornou conteúdo vazio/inválido.");
  } catch (dsErr) {
    if (dsErr.name === "AbortError") throw dsErr;
    if (dsErr.message !== "DEEPSEEK_KEY_MISSING") {
      lastStatus = lastStatus || dsErr.status || null;
      lastCode = lastCode || dsErr.code || null;
      console.warn("DeepSeek direto falhou:", dsErr.message);
    }
  }

  const unavailableErr = new Error(CLINICAL_AI_UNAVAILABLE_MSG);
  unavailableErr.status = lastStatus || 503;
  unavailableErr.code = lastCode || "AI_PROVIDER_UNAVAILABLE";
  unavailableErr.diagnostics = lastDiagnostics;
  throw unavailableErr;
}
