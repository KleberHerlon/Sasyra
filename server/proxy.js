import dotenv from "dotenv";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, ".env") });

import express from "express";
import cors from "cors";
import { existsSync } from "fs";
import { createClient } from "@supabase/supabase-js";
import { saveAnalysis, listAnalyses, getTokenSummary } from "./memoryStore.js";
import { getSystemPromptForSpecialty } from "../src/core/ai/promptRegistry.js";
import { verifyAuthAndQuota, recordAIUsage } from "./authQuotaService.js";

const PORT = process.env.PORT || 3001;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN?.split(",") || ["http://localhost:5173"];

const supabaseAdmin =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null;

const app = express();

app.use(cors({ origin: ALLOWED_ORIGIN, credentials: true }));
app.use(express.json({ limit: "200kb" }));

function resolveBasePrompt(patientInfo) {
  return getSystemPromptForSpecialty(patientInfo?.specialty || "fisioterapia");
}

function getProvider() {
  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  if (deepseekKey && deepseekKey !== "sk-placeholder") return { provider: "deepseek", key: deepseekKey };
  if (geminiKey && geminiKey !== "sk-placeholder") return { provider: "gemini", key: geminiKey };
  return { provider: null, key: null };
}

async function callDeepSeek(model, messages, maxTokens, patientInfo) {
  const apiKey = process.env.DEEPSEEK_API_KEY;

  const systemExtra = patientInfo.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";

  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? "\n\n" + systemExtra : "");

  const body = {
    model: model || "deepseek-chat",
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

async function callGemini(model, messages, maxTokens, patientInfo) {
  const apiKey = process.env.GEMINI_API_KEY;
  const geminiModel = model?.startsWith("gemini") ? model : "gemini-2.0-flash";

  const systemExtra = patientInfo.system
    ? (Array.isArray(patientInfo.system) ? patientInfo.system.join("\n") : patientInfo.system)
    : "";

  const fullSystem = resolveBasePrompt(patientInfo) + (systemExtra ? "\n\n" + systemExtra : "");

  const contents = (messages || []).map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));

  const body = {
    systemInstruction: { parts: [{ text: fullSystem }] },
    contents,
    generationConfig: {
      maxOutputTokens: maxTokens,
      temperature: 0.3,
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(`Gemini erro ${res.status}: ${JSON.stringify(data)}`);
  }

  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text).join("") || "";

  return {
    text,
    inputTokens: data.usageMetadata?.promptTokenCount || 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
    model: geminiModel,
  };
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

    const provider = getProvider();
    if (!provider.provider) {
      return res.status(500).json({
        error: "Nenhuma chave de IA configurada. Defina DEEPSEEK_API_KEY ou GEMINI_API_KEY no server/.env.",
      });
    }

    const { _patientName, _queixa } = req.body;
    const maxTokens = Math.min(req.body.max_tokens || 2000, 4000);
    const model = req.body.model || (provider.provider === "gemini" ? "gemini-2.0-flash" : "deepseek-chat");
    const messages = (req.body.messages || []).map(m => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
    }));

    let result;
    if (provider.provider === "deepseek") {
      result = await callDeepSeek(model, messages, maxTokens, req.body);
    } else {
      result = await callGemini(model, messages, maxTokens, req.body);
    }

    await recordAIUsage({
      supabaseClient: supabaseAdmin,
      userId: authQuota.user.id,
      quota: authQuota.quota,
      payload: req.body,
      result,
    });

    const lastMsg = req.body.messages?.[req.body.messages.length - 1];
    const promptText = typeof lastMsg?.content === "string" ? lastMsg.content : "";
    saveAnalysis({
      patientName: _patientName,
      queixa: _queixa,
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
    res.status(502).json({ error: err.message || "Erro ao comunicar com API de IA." });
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
  res.json({
    status: "ok",
    provider: provider.provider || "none",
    keyConfigured: !!provider.provider,
    supabaseAuthConfigured: Boolean(supabaseAdmin),
  });
});

const distPath = join(__dirname, "..", "dist");
if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((_req, res) => {
    res.sendFile(join(distPath, "index.html"));
  });
}

app.listen(PORT, () => {
  const provider = getProvider();
  console.log(`Sasyra proxy rodando em http://localhost:${PORT} (provedor: ${provider.provider || "nenhum"}, auth: ${supabaseAdmin ? "JWT ativo" : "pendente SUPABASE_URL/SERVICE_ROLE_KEY"})`);
});
