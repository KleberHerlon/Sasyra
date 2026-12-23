import { useState, useEffect, useCallback, useRef } from "react";
import {
  DEFAULT_PAIN,
  readModuleEHR,
  writeModuleEHR,
  appendCentralEvent,
  normalizeEHRModuleKey,
} from "./clinicalRecordStore";
import { fetchModuleJsonData, saveModuleJsonData, saveLog, fetchLogsByPatient } from "../../data/supabaseService";
import { computeClinicalRecordHash } from "../../utils/integrityHash";
import { assertTrialWritable, notifyTrialReadOnlyBlocked } from "../licensing/trialWriteGuard";
import { todayBR } from "../reports/reportSanitizer";

function readStoredUser() {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem("sasyra_auth_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function mergeLogsByIdentity(localLogs = [], remoteLogs = []) {
  const seen = new Set();
  const combined = [];
  for (const item of [...(remoteLogs || []), ...(localLogs || [])]) {
    if (!item || typeof item !== "object") continue;
    const key = String(item.contentHash || item.id || `${item.recordedAt || ""}:${item.data || item.date || ""}:${item.evolucao || ""}`);
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }
  return combined.sort((a, b) => String(b.recordedAt || b.data || b.date || "").localeCompare(String(a.recordedAt || a.data || a.date || "")));
}

/**
 * Hook React puro do Prontuário Clínico (EHR) por módulo/paciente.
 * Gerencia dor, logs de evolução e red flags em estrutura atômica versionada,
 * com sincronização automática no Supabase (`module_data` + `logs` imutável),
 * sem qualquer dependência do motor de IA ou regras de assinatura.
 */
export function useClinicalEnhancer(moduleKey, studentId, legacyStorageKey) {
  const canonicalModule = normalizeEHRModuleKey(moduleKey);
  const [record, setRecord] = useState(() => readModuleEHR(canonicalModule, studentId, legacyStorageKey));
  const recordRef = useRef(record);
  recordRef.current = record;
  const syncTimerRef = useRef(null);

  const syncEhrToCloud = useCallback((nextRecord) => {
    const authUser = readStoredUser();
    const userId = authUser?.id;
    if (!userId || !studentId) return;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      saveModuleJsonData(userId, studentId, `ehr_${canonicalModule}`, {
        pain: nextRecord.pain || DEFAULT_PAIN,
        logs: Array.isArray(nextRecord.logs) ? nextRecord.logs : [],
        redFlags: Array.isArray(nextRecord.redFlags) ? nextRecord.redFlags : [],
        updatedAt: nextRecord.updatedAt || new Date().toISOString(),
      }).catch(() => {});
    }, 350);
  }, [canonicalModule, studentId]);

  useEffect(() => () => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
  }, []);

  useEffect(() => {
    let active = true;
    const loaded = readModuleEHR(canonicalModule, studentId, legacyStorageKey);
    setRecord(loaded);
    recordRef.current = loaded;

    const authUser = readStoredUser();
    const userId = authUser?.id;
    if (userId && studentId) {
      fetchModuleJsonData(userId, studentId, `ehr_${canonicalModule}`)
        .then((remote) => {
          if (!active || !remote || typeof remote !== "object" || Object.keys(remote).length === 0) return;
          const currentLocal = readModuleEHR(canonicalModule, studentId, legacyStorageKey);
          const mergedLogs = mergeLogsByIdentity(currentLocal.logs, remote.logs);
          const mergedRedFlags = Array.from(new Set([
            ...(Array.isArray(currentLocal.redFlags) ? currentLocal.redFlags : []),
            ...(Array.isArray(remote.redFlags) ? remote.redFlags : []),
          ]));
          const remoteTs = Date.parse(remote.updatedAt || "") || 0;
          const localTs = Date.parse(currentLocal.updatedAt || "") || 0;
          const mergedPain = remoteTs >= localTs && remote.pain
            ? { ...DEFAULT_PAIN, ...remote.pain }
            : (currentLocal.pain || DEFAULT_PAIN);

          const saved = writeModuleEHR(
            canonicalModule,
            studentId,
            { pain: mergedPain, logs: mergedLogs, redFlags: mergedRedFlags },
            legacyStorageKey
          );
          if (active && saved) {
            setRecord(saved);
            recordRef.current = saved;
          }
        })
        .catch(() => {});

      // Fallback de resgate: as evoluções imutáveis também são gravadas na tabela
      // `logs` (via saveLog). Se o blob `ehr_<module>` do `module_data` estiver
      // vazio/ausente (migração pendente ou upsert falhou silenciosamente),
      // restaura o histórico diretamente da `logs` — evitando que as sessões
      // "sumam" do prontuário após recarregar com cache limpo.
      fetchLogsByPatient(userId, studentId)
        .then((res) => {
          if (!active) return;
          const remoteLogs = (Array.isArray(res?.data) ? res.data : []).filter(
            (l) => !l?.moduleId || normalizeEHRModuleKey(l.moduleId) === canonicalModule
          );
          if (remoteLogs.length === 0) return;
          const currentLocal = readModuleEHR(canonicalModule, studentId, legacyStorageKey);
          const mergedLogs = mergeLogsByIdentity(remoteLogs, currentLocal.logs);
          const saved = writeModuleEHR(
            canonicalModule,
            studentId,
            { logs: mergedLogs },
            legacyStorageKey
          );
          if (active && saved) {
            setRecord(saved);
            recordRef.current = saved;
          }
        })
        .catch(() => {});
    }

    return () => { active = false; };
  }, [canonicalModule, studentId, legacyStorageKey]);

  const commitField = useCallback((field, updater) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return; }
    setRecord(prev => {
      const currentVal = prev[field];
      const nextVal = typeof updater === "function" ? updater(currentVal) : updater;
      const nextRecord = {
        ...prev,
        [field]: nextVal,
        updatedAt: new Date().toISOString(),
      };
      if (studentId) {
        writeModuleEHR(canonicalModule, studentId, { [field]: nextVal }, legacyStorageKey);
        syncEhrToCloud(nextRecord);
      }
      recordRef.current = nextRecord;
      return nextRecord;
    });
  }, [canonicalModule, studentId, legacyStorageKey, syncEhrToCloud]);

  const setPain = useCallback((updater) => commitField("pain", updater), [commitField]);
  const setLogs = useCallback((updater) => commitField("logs", updater), [commitField]);
  const setRedFlags = useCallback((updater) => commitField("redFlags", updater), [commitField]);

  const addLog = useCallback(async (entry) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return null; }
    const nowIso = new Date().toISOString();
    const localDate = todayBR();
    const savedAuth = readStoredUser() || {};
    const authorMeta = (savedAuth?.nome || savedAuth?.crefito)
      ? {
          nome: savedAuth.nome || "Fisioterapeuta",
          crefito: savedAuth.crefito || "",
        }
      : { nome: "Fisioterapeuta", crefito: "" };

    const logBase = {
      id: Date.now(),
      moduleId: canonicalModule,
      date: localDate,
      data: entry?.data || localDate,
      recordedAt: nowIso,
      recordedBy: authorMeta,
      immutableNotice: true,
      isLocked: true,
      ...entry,
    };
    const contentHash = computeClinicalRecordHash({
      patientId: studentId,
      moduleId: canonicalModule,
      data: logBase.data,
      eva: logBase.eva ?? null,
      procedimentos: logBase.procedimentos || [],
      resposta: logBase.resposta || "",
      evolucao: logBase.evolucao || "",
      metas: logBase.metas || "",
      recordedAt: logBase.recordedAt,
      recordedBy: logBase.recordedBy,
    });
    const log = { ...logBase, contentHash };

    if (studentId && savedAuth?.id) {
      try {
        await saveLog(savedAuth.id, {
          ...log,
          patientId: studentId,
          moduleId: canonicalModule,
          extraData: {
            fadiga: log.fadiga ?? null,
            tonusHoje: log.tonusHoje || null,
            toleranciaOrtostatica: log.toleranciaOrtostatica || null,
            fadigaCentral: log.fadigaCentral || [],
            masSession: log.masSession || null,
            structuredDetails: log.structuredDetails || null,
            guidedChecklist: Array.isArray(log.guidedChecklist) ? log.guidedChecklist : null,
            phaseWorked: log.phaseWorked || null,
            photos: log.photos || null,
          },
        });
      } catch (err) {
        console.error("[useClinicalEnhancer.addLog] Falha ao sincronizar:", err?.message || err);
        return null;
      }
    }
    commitField("logs", prev => [log, ...(Array.isArray(prev) ? prev : [])]);
    if (studentId) {
      appendCentralEvent(studentId, {
        moduleId: canonicalModule,
        type: "session",
        occurredAt: log.data || log.date || nowIso,
        summary: log.evolucao || log.resposta || `Sessão (${canonicalModule})`,
        data: {
          eva: log.eva ?? null,
          procedimentos: log.procedimentos || [],
          metas: log.metas || "",
          contentHash,
        },
      });
    }
    return log;
  }, [commitField, studentId, canonicalModule]);

  const updateLog = useCallback(async (logId, updates = {}) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return null; }
    const savedAuth = readStoredUser() || {};
    const existing = (recordRef.current?.logs || []).find((l) => l.id === logId);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const auditEntry = {
      action: "edited",
      at: nowIso,
      by: savedAuth?.nome || "Fisioterapeuta",
      crefito: savedAuth?.crefito || "",
    };
    const merged = {
      ...existing,
      ...updates,
      id: existing.id,
      moduleId: existing.moduleId || canonicalModule,
      recordedAt: existing.recordedAt || nowIso,
      recordedBy: existing.recordedBy || { nome: savedAuth?.nome || "Fisioterapeuta", crefito: savedAuth?.crefito || "" },
      updatedAt: nowIso,
      auditTrail: [...(Array.isArray(existing.auditTrail) ? existing.auditTrail : []).slice(-19), auditEntry],
    };
    const contentHash = computeClinicalRecordHash({
      patientId: studentId,
      moduleId: canonicalModule,
      data: merged.data || merged.date,
      eva: merged.eva ?? null,
      procedimentos: merged.procedimentos || [],
      resposta: merged.resposta || "",
      evolucao: merged.evolucao || "",
      metas: merged.metas || "",
      recordedAt: merged.recordedAt,
      recordedBy: merged.recordedBy,
      updatedAt: nowIso,
    });
    const updatedLog = { ...merged, contentHash };
    if (studentId && savedAuth?.id) {
      try {
        await saveLog(savedAuth.id, {
          ...updatedLog,
          patientId: studentId,
          moduleId: canonicalModule,
          extraData: {
            fadiga: updatedLog.fadiga ?? null,
            tonusHoje: updatedLog.tonusHoje || null,
            toleranciaOrtostatica: updatedLog.toleranciaOrtostatica || null,
            fadigaCentral: updatedLog.fadigaCentral || [],
            masSession: updatedLog.masSession || null,
            structuredDetails: updatedLog.structuredDetails || null,
            guidedChecklist: Array.isArray(updatedLog.guidedChecklist) ? updatedLog.guidedChecklist : null,
            phaseWorked: updatedLog.phaseWorked || null,
            photos: updatedLog.photos || null,
          },
        });
      } catch (err) {
        console.error("[useClinicalEnhancer.updateLog] Falha ao sincronizar edição:", err?.message || err);
        return null;
      }
    }
    commitField("logs", (prev) => (Array.isArray(prev) ? prev.map((l) => (l.id === logId ? updatedLog : l)) : [updatedLog]));
    return updatedLog;
  }, [commitField, studentId, canonicalModule]);

  return {
    moduleId: canonicalModule,
    pain: record.pain || DEFAULT_PAIN,
    setPain,
    logs: record.logs || [],
    setLogs,
    addLog,
    updateLog,
    redFlags: record.redFlags || [],
    setRedFlags,
  };
}
