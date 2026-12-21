/**
 * Serviço Server-Side de Autenticação JWT (Supabase) e Validação Real de Cota.
 * Ignora parâmetros de plano/uso enviados pelo cliente (`_plan`, `_aiAnalysesUsed`),
 * consultando a tabela `subscriptions` diretamente no Postgres e gravando em `ai_analyses`.
 */

export const SERVER_AI_LIMITS = Object.freeze({
  trial: 5,
  especialidade_1: 30,
  combo_2: 60,
  all_access: 120,
  avulso: 0,
  start: 0,
  evidencia: 40,
  clinicas: 150,
});

export function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function getCurrentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export async function verifyAuthAndQuota({
  authHeader,
  supabaseClient,
  planLimits = SERVER_AI_LIMITS,
  now = new Date(),
} = {}) {
  const token = extractBearerToken(authHeader);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Token de autenticação ausente no header Authorization (Bearer JWT obrigatório).",
    };
  }

  if (!supabaseClient) {
    return {
      ok: false,
      status: 503,
      error: "Autenticação Supabase não configurada no servidor (defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY).",
    };
  }

  const { data: userData, error: authErr } = await supabaseClient.auth.getUser(token);
  if (authErr || !userData?.user) {
    return {
      ok: false,
      status: 401,
      error: "Token JWT inválido ou expirado.",
    };
  }

  const user = userData.user;
  const { data: subRow, error: subErr } = await supabaseClient
    .from("subscriptions")
    .select("plan, ai_analyses_used, ai_period_start, ai_expansion, start_date, billing_status")
    .eq("user_id", user.id)
    .single();

  if (subErr && subErr.code !== "PGRST116") {
    return {
      ok: false,
      status: 500,
      error: "Erro ao consultar assinatura no banco de dados.",
    };
  }

  const subscription = subRow || {
    plan: "trial",
    ai_analyses_used: 0,
    ai_period_start: getCurrentMonthKey(now),
    ai_expansion: {},
    start_date: now.toISOString(),
    billing_status: "trialing",
  };

  if (subscription.billing_status === "canceled" || subscription.billing_status === "past_due_or_canceled") {
    return {
      ok: false,
      status: 403,
      error: "Sua assinatura está cancelada ou pendente. Seus prontuários permanecem disponíveis para consulta e download integral; reative um plano para gerar novas análises com IA.",
    };
  }

  const plan = subscription.plan || "trial";
  const currentMonth = getCurrentMonthKey(now);
  const used = subscription.ai_period_start === currentMonth ? (subscription.ai_analyses_used || 0) : 0;
  const baseLimit = planLimits[plan] ?? 0;
  const expansionLimit = subscription.ai_expansion?.analyses || 0;
  const totalLimit = baseLimit + expansionLimit;

  if (plan === "trial" && subscription.start_date) {
    const daysElapsed = Math.floor((now.getTime() - new Date(subscription.start_date).getTime()) / 86400000);
    if (daysElapsed >= 7) {
      return {
        ok: false,
        status: 403,
        error: "Período de 7 dias do Trial Gratuito encerrado. Assine um plano para continuar usando a IA.",
      };
    }
  }

  if (used >= totalLimit) {
    return {
      ok: false,
      status: 403,
      error: "Cota de análises de IA excedida para o seu plano atual.",
    };
  }

  return {
    ok: true,
    status: 200,
    user,
    subscription,
    quota: {
      plan,
      used,
      limit: totalLimit,
      remaining: Math.max(0, totalLimit - used),
      currentMonth,
    },
  };
}

export async function readUserQuota({
  supabaseClient,
  userId,
  planLimits = SERVER_AI_LIMITS,
  now = new Date(),
} = {}) {
  if (!supabaseClient || !userId) return null;
  const { data: subRow, error: subErr } = await supabaseClient
    .from("subscriptions")
    .select("plan, ai_analyses_used, ai_period_start, ai_expansion, start_date, billing_status")
    .eq("user_id", userId)
    .single();

  if (subErr && subErr.code !== "PGRST116") return null;

  const subscription = subRow || {
    plan: "trial",
    ai_analyses_used: 0,
    ai_period_start: getCurrentMonthKey(now),
    ai_expansion: {},
    start_date: now.toISOString(),
    billing_status: "trialing",
  };
  const plan = subscription.plan || "trial";
  const currentMonth = getCurrentMonthKey(now);
  const used = subscription.ai_period_start === currentMonth ? (subscription.ai_analyses_used || 0) : 0;
  const baseLimit = planLimits[plan] ?? 0;
  const expansionLimit = subscription.ai_expansion?.analyses || 0;
  const totalLimit = baseLimit + expansionLimit;

  return {
    plan,
    used,
    limit: totalLimit,
    remaining: Math.max(0, totalLimit - used),
    currentMonth,
  };
}

export async function recordAIUsage({
  supabaseClient,
  userId,
  quota,
  payload = {},
  result = {},
}) {
  if (!supabaseClient || !userId || !quota) return null;

  // Ordem intencional: registra a análise PRIMEIRO; só então desconta a cota.
  // Assim, se qualquer gravação falhar, NUNCA há consumo sem registro — e a
  // falha nunca desconta crédito (o catch abaixo impede exceção parcial).
  try {
    const numericPatientId = Number(payload._patientId);
    const validPatientId = Number.isInteger(numericPatientId) && numericPatientId > 0 ? numericPatientId : null;
    const baseRow = {
      user_id: userId,
      patient_id: validPatientId,
      module_id: payload._moduleId || payload.specialty || "fisioterapia",
      specialty_id: payload.specialty || "fisioterapia",
      model: result.model || payload.model || null,
      input_tokens: result.inputTokens || 0,
      output_tokens: result.outputTokens || 0,
      response_text: result.text || "",
      ...(payload._assessmentId != null ? { assessment_id: String(payload._assessmentId) } : {}),
    };

    let insertRes = await supabaseClient.from("ai_analyses").insert(baseRow);
    // Se a coluna assessment_id ainda não existir no schema, tenta novamente sem ela.
    if (insertRes?.error && baseRow.assessment_id !== undefined) {
      const { assessment_id: _ignored, ...rowWithoutAssessment } = baseRow;
      insertRes = await supabaseClient.from("ai_analyses").insert(rowWithoutAssessment);
    }
    // Se o patient_id local ainda não existir na tabela patients (FK 23503),
    // grava com patient_id NULL para não perder a análise nem divergir da cota.
    if (insertRes?.error && validPatientId !== null) {
      const { assessment_id: _ignored, ...rowWithoutAssessment } = baseRow;
      insertRes = await supabaseClient.from("ai_analyses").insert({ ...rowWithoutAssessment, patient_id: null });
    }
    if (insertRes?.error) {
      console.error(
        JSON.stringify({
          event: "ai_analyses_insert_failed",
          message: insertRes.error?.message || "",
          code: insertRes.error?.code || "",
        })
      );
      return null;
    }

    const nextUsed = quota.used + 1;
    await supabaseClient
      .from("subscriptions")
      .update({
        ai_analyses_used: nextUsed,
        ai_period_start: quota.currentMonth,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);

    return {
      ...quota,
      used: nextUsed,
      remaining: Math.max(0, quota.limit - nextUsed),
    };
  } catch (err) {
    console.error(
      JSON.stringify({ event: "ai_usage_record_failed", message: err?.message || "", code: err?.code || "" })
    );
    return null;
  }
}
