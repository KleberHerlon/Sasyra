import { getSystemPromptForSpecialty } from "../core/ai/promptRegistry";
import { supabase } from "./supabase";

/**
 * Cliente de IA isolado do motor do prontuário.
 * - Nenhuma chave secreta hardcoded no bundle do frontend.
 * - Prioriza o backend proxy (/api/anthropic) e só usa chamada direta se o usuário
 *   configurar chaves explicitamente em Configurações (sasyra_ai_config) ou env Vite dev.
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

async function callGeminiDirect(messages, maxTokens, systemExtra, specialty, signal) {
  const config = getAIConfig();
  const apiKey = config.geminiKey || resolveEnvKey("VITE_GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_KEY_MISSING");

  const basePrompt = getSystemPromptForSpecialty(specialty);
  const fullSystem = basePrompt + (systemExtra ? "\n\n" + systemExtra : "");

  const contents = (messages || []).map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: fullSystem }] },
        contents,
        generationConfig: { maxOutputTokens: Math.min(maxTokens, 4000), temperature: 0.3 },
      }),
    },
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Gemini erro ${res.status}: ${JSON.stringify(err)}`);
  }

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text).join("") || "";

  return {
    text,
    inputTokens: data.usageMetadata?.promptTokenCount || 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
    model: "gemini-2.0-flash",
  };
}

async function callDeepSeekDirect(messages, maxTokens, systemExtra, specialty, signal) {
  const config = getAIConfig();
  const apiKey = config.deepseekKey || resolveEnvKey("VITE_DEEPSEEK_API_KEY");
  if (!apiKey) throw new Error("DEEPSEEK_KEY_MISSING");

  const basePrompt = getSystemPromptForSpecialty(specialty);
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
    throw new Error(`Proxy erro ${res.status}: ${JSON.stringify(err)}`);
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
  const maxTokens = Math.min(payload.max_tokens || 2800, 4000);
  const systemExtra = payload.system || "";
  const specialty = payload.specialty || payload.domain || "fisioterapia";

  const proxyPayload = {
    ...payload,
    specialty,
    model: payload.model || "deepseek-chat",
    max_tokens: maxTokens,
    messages: m,
  };

  try {
    return await callProxy(proxyPayload, signal);
  } catch (proxyErr) {
    if (proxyErr.name === "AbortError") throw proxyErr;
    console.warn("Proxy indisponível, tentando APIs configuradas:", proxyErr.message);
  }

  try {
    return await callDeepSeekDirect(m, maxTokens, systemExtra, specialty, signal);
  } catch (dsErr) {
    if (dsErr.name === "AbortError") throw dsErr;
    if (dsErr.message !== "DEEPSEEK_KEY_MISSING") {
      console.warn("DeepSeek direto falhou:", dsErr.message);
    }
  }

  try {
    return await callGeminiDirect(m, maxTokens, systemExtra, specialty, signal);
  } catch (gmErr) {
    if (gmErr.name === "AbortError") throw gmErr;
    if (gmErr.message !== "GEMINI_KEY_MISSING") {
      console.warn("Gemini direto falhou:", gmErr.message);
    }
  }

  throw new Error(
    "Nenhum provedor de IA disponível. Configure o servidor proxy (/api/anthropic) ou informe uma chave de API nas configurações da conta."
  );
}
