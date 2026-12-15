import { getSystemPromptForSpecialty } from "../core/ai/promptRegistry";
import { anonymizeClinicalText, anonymizeMessagesForExternalAI } from "../core/ai/lgpdAnonymizer";
import { supabase } from "./supabase";

export const CLINICAL_AI_UNAVAILABLE_MSG =
  "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";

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
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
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
    model: "gemini-3.8-flash",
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
  };
}

export async function runAIAnalysis(payload, signal) {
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
    model: payload.model?.startsWith("gemini") ? payload.model : "gemini-3.8-flash",
    max_tokens: maxTokens,
    messages: anonymizedMsgs,
  };

  let lastStatus = null;
  let lastCode = null;

  try {
    return await callProxy(proxyPayload, signal);
  } catch (proxyErr) {
    if (
      proxyErr.name === "AbortError" ||
      proxyErr.status === 401 ||
      proxyErr.status === 403 ||
      proxyErr.status === 429
    ) {
      throw proxyErr;
    }
    lastStatus = proxyErr.status || null;
    lastCode = proxyErr.code || null;
    console.warn("Serviço principal de IA indisponível, tentando fallback:", proxyErr.message);
  }

  try {
    return await callGeminiDirect(anonymizedMsgs, maxTokens, systemExtra, specialty, signal, language, knownPii);
  } catch (gmErr) {
    if (gmErr.name === "AbortError" || gmErr.status === 429) throw gmErr;
    if (gmErr.message !== "GEMINI_KEY_MISSING") {
      lastStatus = lastStatus || gmErr.status || null;
      lastCode = lastCode || gmErr.code || null;
      console.warn("Gemini direto falhou:", gmErr.message);
    }
  }

  try {
    return await callDeepSeekDirect(anonymizedMsgs, maxTokens, systemExtra, specialty, signal, language);
  } catch (dsErr) {
    if (dsErr.name === "AbortError") throw dsErr;
    if (dsErr.message !== "DEEPSEEK_KEY_MISSING") {
      console.warn("DeepSeek direto falhou:", dsErr.message);
    }
  }

  const unavailableErr = new Error(CLINICAL_AI_UNAVAILABLE_MSG);
  unavailableErr.status = lastStatus || 503;
  unavailableErr.code = lastCode || "AI_PROVIDER_UNAVAILABLE";
  throw unavailableErr;
}
