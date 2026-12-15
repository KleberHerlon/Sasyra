import { useState, useEffect, useCallback, useRef } from "react";
import {
  DEFAULT_PAIN,
  readModuleEHR,
  writeModuleEHR,
  appendCentralEvent,
  normalizeEHRModuleKey,
} from "./clinicalRecordStore";

/**
 * Hook React puro do Prontuário Clínico (EHR) por módulo/paciente.
 * Gerencia dor, logs de evolução e red flags em estrutura atômica versionada,
 * sem qualquer dependência do motor de IA ou regras de assinatura.
 */
export function useClinicalEnhancer(moduleKey, studentId, legacyStorageKey) {
  const canonicalModule = normalizeEHRModuleKey(moduleKey);
  const [record, setRecord] = useState(() => readModuleEHR(canonicalModule, studentId, legacyStorageKey));
  const recordRef = useRef(record);
  recordRef.current = record;

  useEffect(() => {
    const loaded = readModuleEHR(canonicalModule, studentId, legacyStorageKey);
    setRecord(loaded);
    recordRef.current = loaded;
  }, [canonicalModule, studentId, legacyStorageKey]);

  const commitField = useCallback((field, updater) => {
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
      }
      recordRef.current = nextRecord;
      return nextRecord;
    });
  }, [canonicalModule, studentId, legacyStorageKey]);

  const setPain = useCallback((updater) => commitField("pain", updater), [commitField]);
  const setLogs = useCallback((updater) => commitField("logs", updater), [commitField]);
  const setRedFlags = useCallback((updater) => commitField("redFlags", updater), [commitField]);

  const addLog = useCallback((entry) => {
    const nowIso = new Date().toISOString();
    let authorMeta = null;
    try {
      const savedAuth = JSON.parse(localStorage.getItem("sasyra_auth_user") || "{}");
      if (savedAuth?.nome || savedAuth?.crefito) {
        authorMeta = {
          nome: savedAuth.nome || "Fisioterapeuta",
          crefito: savedAuth.crefito || "",
        };
      }
    } catch {}
    const log = {
      id: Date.now(),
      date: nowIso.slice(0, 10),
      recordedAt: nowIso,
      ...(authorMeta ? { recordedBy: authorMeta } : {}),
      immutableNotice: true,
      ...entry,
    };
    commitField("logs", prev => [log, ...(Array.isArray(prev) ? prev : [])]);
    if (studentId) {
      appendCentralEvent(studentId, {
        moduleId: canonicalModule,
        type: "session",
        occurredAt: log.data || log.date || new Date().toISOString(),
        summary: log.evolucao || log.resposta || `Sessão (${canonicalModule})`,
        data: {
          eva: log.eva ?? null,
          procedimentos: log.procedimentos || [],
          metas: log.metas || "",
        },
      });
    }
    return log;
  }, [commitField, studentId, canonicalModule]);

  return {
    moduleId: canonicalModule,
    pain: record.pain || DEFAULT_PAIN,
    setPain,
    logs: record.logs || [],
    setLogs,
    addLog,
    redFlags: record.redFlags || [],
    setRedFlags,
  };
}
