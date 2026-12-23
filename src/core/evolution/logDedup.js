/**
 * Deduplicação apenas de exibição para evoluções clínicas (append-only COFFITO nº 414/2012).
 * Quando uma sessão é editada dentro da janela de 1h, uma nova versão é gravada mantendo
 * o mesmo `recordedAt` (e novo `id`/`contentHash`). Este helper colapsa versões da mesma
 * sessão mantendo a edição mais recente, sem apagar nenhum registro do banco.
 */
export function deduplicateLogsForDisplay(logs = []) {
  if (!Array.isArray(logs) || logs.length === 0) return [];
  const scoreLog = (l) => {
    const ts = l?.editedAt || l?.updatedAt || l?.createdAt || l?.recordedAt || "";
    const ms = ts ? new Date(ts).getTime() : 0;
    const idNum = Number(l?.id) || 0;
    const hasEdit = l?.editedAt || (Array.isArray(l?.auditTrail) && l.auditTrail.length > 0) ? 1 : 0;
    return [hasEdit, Number.isFinite(ms) ? ms : 0, idNum];
  };
  const isBetter = (candidate, current) => {
    const a = scoreLog(candidate);
    const b = scoreLog(current);
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  };

  const bySession = new Map();
  const byId = new Map();

  for (const l of logs) {
    if (!l || typeof l !== "object") continue;
    const pid = l.patientId ?? l.patient_id ?? "";
    const mod = String(l.moduleId || l.module_id || "ortopedica").toLowerCase();
    const recAt = l.recordedAt || l.recorded_at || "";
    const sessionKey = recAt
      ? `rec:${pid}|${mod}|${recAt}`
      : (l.contentHash ? `hash:${pid}|${mod}|${l.contentHash}` : (l.id != null ? `id:${l.id}` : `fallback:${pid}|${mod}|${l.data || l.date || ""}|${l.eva ?? ""}|${l.evolucao || ""}`));

    const existing = bySession.get(sessionKey);
    if (!existing || isBetter(l, existing)) {
      bySession.set(sessionKey, l);
    }
  }

  // Segundo passo por id real caso dois registros sem recordedAt compartilhem o mesmo id
  for (const l of bySession.values()) {
    const idKey = l.id != null ? `id:${l.id}` : `obj:${byId.size}`;
    const existing = byId.get(idKey);
    if (!existing || isBetter(l, existing)) {
      byId.set(idKey, l);
    }
  }

  return Array.from(byId.values());
}
