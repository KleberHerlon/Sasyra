/**
 * Deduplicação apenas de exibição para evoluções clínicas (append-only COFFITO nº 414/2012).
 * Quando uma sessão é editada dentro da janela de 1h, ou quando o mesmo registro existe
 * com formatos distintos de timestamp (ex.: "...Z" local vs "...+00:00" do Postgres) ou
 * duplicata legada de conteúdo idêntico, este helper colapsa para a versão mais recente
 * sem apagar nenhum registro do banco.
 */
function normalizeTimestampKey(ts) {
  if (!ts) return "";
  const ms = new Date(ts).getTime();
  return Number.isFinite(ms) ? String(ms) : String(ts).trim();
}

export function deduplicateLogsForDisplay(logs = []) {
  if (!Array.isArray(logs) || logs.length === 0) return [];
  const scoreLog = (l) => {
    const ts = l?.editedAt || l?.updatedAt || l?.createdAt || l?.recordedAt || "";
    const ms = ts ? new Date(ts).getTime() : 0;
    const idNum = Number(l?.id) || 0;
    const hasEdit = l?.editedAt || (Array.isArray(l?.auditTrail) && l.auditTrail.length > 0) ? 1 : 0;
    const isDbId = idNum > 0 && idNum < 1_000_000_000_000 ? 1 : 0;
    return [hasEdit, isDbId, Number.isFinite(ms) ? ms : 0, idNum];
  };
  const isBetter = (candidate, current) => {
    const a = scoreLog(candidate);
    const b = scoreLog(current);
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  };

  // Passo 1: colapsa edições append-only que compartilham o mesmo recordedAt (normalizado em ms)
  const bySession = new Map();
  for (const l of logs) {
    if (!l || typeof l !== "object") continue;
    const pid = l.patientId ?? l.patient_id ?? "";
    const mod = String(l.moduleId || l.module_id || "ortopedica").toLowerCase();
    const recKey = normalizeTimestampKey(l.recordedAt || l.recorded_at || "");
    const sessionKey = recKey
      ? `rec:${pid}|${mod}|${recKey}`
      : (l.contentHash ? `hash:${pid}|${mod}|${l.contentHash}` : (l.id != null ? `id:${l.id}` : `fallback:${pid}|${mod}|${l.data || l.date || ""}|${l.eva ?? ""}|${l.evolucao || ""}`));

    const existing = bySession.get(sessionKey);
    if (!existing || isBetter(l, existing)) {
      bySession.set(sessionKey, l);
    }
  }

  // Passo 2: colapsa registros com mesmo id real
  const byId = new Map();
  for (const l of bySession.values()) {
    const idKey = l.id != null ? `id:${l.id}` : `obj:${byId.size}`;
    const existing = byId.get(idKey);
    if (!existing || isBetter(l, existing)) {
      byId.set(idKey, l);
    }
  }

  // Passo 3: colapsa pares idênticos no mesmo dia/conteúdo (ex.: cópia local + nuvem com recordedAt distinto)
  const byContent = new Map();
  for (const l of byId.values()) {
    const pid = l.patientId ?? l.patient_id ?? "";
    const mod = String(l.moduleId || l.module_id || "ortopedica").toLowerCase();
    const day = String(l.data || l.date || "").slice(0, 10);
    const procs = Array.isArray(l.procedimentos) ? l.procedimentos.join(",") : "";
    const sd = l.structuredDetails && typeof l.structuredDetails === "object"
      ? `${l.structuredDetails.exercicio || ""}|${l.structuredDetails.series || ""}|${l.structuredDetails.repeticoes || ""}|${l.structuredDetails.carga || ""}|${l.structuredDetails.dorDurante ?? ""}`
      : "";
    const contentKey = `cnt:${pid}|${mod}|${day}|${l.eva ?? ""}|${l.resposta || ""}|${String(l.evolucao || "").trim()}|${procs}|${sd}`;
    const existing = byContent.get(contentKey);
    if (!existing || isBetter(l, existing)) {
      byContent.set(contentKey, l);
    }
  }

  return Array.from(byContent.values());
}
