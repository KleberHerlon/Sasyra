/**
 * Validação pura do conteúdo gerado por IA (sem dependências de React/Supabase).
 * Usada tanto no frontend (`aiClient`) quanto no Worker/server (`/api/anthropic`)
 * para garantir que UMA MESMA regra decida o que conta como "análise válida" —
 * evitando que o servidor desconte crédito de uma resposta vazia/inválida que o
 * frontend, logo em seguida, trata como falha.
 */

/**
 * Remove URLs cruas (http/https/www) do texto gerado — defesa em profundidade
 * além da regra "REMOVE URLs" já presente no system prompt.
 */
export function stripRawUrls(text = "") {
  return String(text || "")
    .replace(/https?:\/\/[^\s<>"']+/gi, "")
    .replace(/www\.[^\s<>"']+/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Valida se o texto retornado por um provedor é conteúdo clínico real.
 * Rejeita respostas vazias, JSON de erro e respostas minúsculas que não são
 * uma análise clínica — forçando o fallback SEM consumir crédito.
 */
export function isValidAiText(text = "") {
  const t = String(text || "").trim();
  if (!t) return false;
  if (t.length < 60) return false;
  if (/^\s*[{[]\s*["']?(error|code|message|type)\b/i.test(t)) return false;
  return true;
}
