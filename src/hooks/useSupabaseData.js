import { useState, useEffect, useCallback, useRef } from "react";
import {
  fetchPatients, savePatient, archivePatient, findPatient,
  fetchAssessments, saveAssessment, deleteAssessment,
  fetchLogs, saveLog, deleteLog,
  clearCache,
} from "../data/supabaseService";
import { assertTrialWritable, notifyTrialReadOnlyBlocked } from "../core/licensing/trialWriteGuard";
import { deduplicateLogsForDisplay } from "../core/evolution/logDedup";

const LOCAL_PATIENTS = "sasyra_patients";
const LOCAL_ASSESSMENTS = "sasyra_assessments";
const LOCAL_LOGS = "sasyra_logs";

function lsGet(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } }
function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} }

/**
 * Fila/debounce indexado por chave (ex.: patientId), evitando que edições rápidas
 * em pacientes diferentes cancelem o salvamento umas das outras.
 */
export function createKeyedDebouncer(delayMs = 500) {
  const timers = new Map();

  function schedule(key, task) {
    const safeKey = String(key ?? "default");
    if (timers.has(safeKey)) {
      clearTimeout(timers.get(safeKey));
    }
    const timer = setTimeout(() => {
      timers.delete(safeKey);
      task();
    }, delayMs);
    timers.set(safeKey, timer);
  }

  function cancelAll() {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
  }

  function pendingCount() {
    return timers.size;
  }

  return { schedule, cancelAll, pendingCount };
}

// ── PATIENTS (paginated) ───────────────────────────────────

export function useSupabasePatients(userId) {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const debouncerRef = useRef(null);
  if (!debouncerRef.current) debouncerRef.current = createKeyedDebouncer(500);

  useEffect(() => () => debouncerRef.current?.cancelAll(), []);

  const load = useCallback(async (p, s) => {
    setLoading(true);
    try {
      const res = await fetchPatients(userId, { page: p, search: s, all: p === 1 && !s });
      setPatients(res.data || []);
      setTotalPages(res.totalPages || 1);
    } catch {
      setPatients(lsGet(LOCAL_PATIENTS));
      setTotalPages(1);
    }
    setLoading(false);
  }, [userId]);

  const initialLoadRef = useRef(true);

  useEffect(() => {
    if (!userId) { setLoading(false); initialLoadRef.current = true; return; }
    const isFirst = initialLoadRef.current;
    initialLoadRef.current = false;
    const t = setTimeout(() => load(page, search), isFirst ? 0 : 300);
    return () => clearTimeout(t);
  }, [page, search, userId, load]);

  const addPatient = useCallback((p) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return Promise.resolve(null); }
    const tempId = p.id || Date.now();
    const newP = { ...p, id: tempId, _tempId: true, data: p.data || new Date().toISOString().slice(0, 10) };
    setPatients(prev => [newP, ...prev]);

    // Sempre grava no localStorage (fonte durável local, idempotente).
    const clean = { ...newP };
    delete clean._tempId;
    const list = lsGet(LOCAL_PATIENTS);
    const i = list.findIndex(x => String(x.id) === String(tempId));
    if (i >= 0) list[i] = { ...list[i], ...clean };
    else list.push(clean);
    lsSet(LOCAL_PATIENTS, list);

    if (!userId || !import.meta.env.VITE_SUPABASE_URL) return Promise.resolve(clean);
    return savePatient(userId, newP)
      .then((saved) => {
        if (saved && saved.id) {
          setPatients((prev) => {
            const next = prev.map((item) => ((item.id || item.nome) === tempId ? { ...item, ...saved, _tempId: false } : item));
            return next;
          });
          const lst = lsGet(LOCAL_PATIENTS);
          const j = lst.findIndex(x => String(x.id) === String(tempId));
          if (j >= 0) lst[j] = { ...lst[j], ...saved };
          lsSet(LOCAL_PATIENTS, lst);
        }
        return saved;
      })
      .catch((err) => {
        console.error("[useSupabasePatients.addPatient] Falha ao sincronizar (mantido local):", err?.message || err);
        return clean;
      });
  }, [userId]);

  const updatePatient = useCallback((id, updates) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return; }
    setPatients(prev => prev.map(p => (p.id || p.nome) === id ? { ...p, ...updates } : p));
    // Sempre grava no localStorage primeiro.
    const list = lsGet(LOCAL_PATIENTS);
    const idx = list.findIndex(p => (p.id || p.nome) === id);
    if (idx >= 0) { list[idx] = { ...list[idx], ...updates }; lsSet(LOCAL_PATIENTS, list); }
    if (import.meta.env.VITE_SUPABASE_URL) {
      debouncerRef.current.schedule(id, async () => {
        const p = await findPatient(userId, id);
        if (p) savePatient(userId, { ...p, ...updates }).catch((err) => console.error("[useSupabasePatients.updatePatient]", err?.message || err));
      });
    }
  }, [userId]);

  const deleteP = useCallback((id) => {
    setPatients(prev => prev.filter(p => (p.id || p.nome) !== id));
    if (!import.meta.env.VITE_SUPABASE_URL) {
      const list = lsGet(LOCAL_PATIENTS);
      lsSet(LOCAL_PATIENTS, list.map(p => ((p.id || p.nome) === id ? { ...p, archivedAt: new Date().toISOString() } : p)));
    } else {
      archivePatient(userId, id).catch(console.error);
    }
  }, [userId]);

  return { patients, setPatients, addPatient, updatePatient, deletePatient: deleteP, loading, page, setPage, totalPages, search, setSearch };
}

// ── ASSESSMENTS (paginated) ────────────────────────────────

export function useSupabaseAssessments(userId) {
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const debouncerRef = useRef(null);
  if (!debouncerRef.current) debouncerRef.current = createKeyedDebouncer(500);

  useEffect(() => () => debouncerRef.current?.cancelAll(), []);

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    fetchAssessments(userId, { page, all: page === 1 }).then(res => {
      setAssessments(res.data || []);
      setTotalPages(res.totalPages || 1);
      setLoading(false);
    }).catch(() => {
      setAssessments(lsGet(LOCAL_ASSESSMENTS));
      setLoading(false);
    });
  }, [userId, page]);

  const addAssessment = useCallback((a) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return Promise.resolve(null); }
    const clientTempId = a.id || Date.now();
    const optimistic = { ...a, id: clientTempId, _tempId: true };

    if (!userId || !import.meta.env.VITE_SUPABASE_URL) {
      const clean = { ...optimistic };
      delete clean._tempId;
      setAssessments(prev => [clean, ...prev]);
      const list = lsGet(LOCAL_ASSESSMENTS);
      const i = list.findIndex(x => String(x.id) === String(clientTempId));
      if (i >= 0) list[i] = clean;
      else list.unshift(clean);
      lsSet(LOCAL_ASSESSMENTS, list);
      return Promise.resolve(clean);
    }

    return saveAssessment(userId, optimistic)
      .then((saved) => {
        const finalEntry = saved ? { ...saved, _tempId: false } : { ...optimistic, _tempId: false };
        setAssessments((prev) => {
          const exists = prev.some((item) => String(item.id) === String(clientTempId) || (finalEntry.id != null && String(item.id) === String(finalEntry.id)));
          if (exists) {
            return prev.map((item) => (String(item.id) === String(clientTempId) || String(item.id) === String(finalEntry.id) ? finalEntry : item));
          }
          return [finalEntry, ...prev];
        });
        const lst = lsGet(LOCAL_ASSESSMENTS);
        const j = lst.findIndex(x => String(x.id) === String(clientTempId) || (finalEntry.id != null && String(x.id) === String(finalEntry.id)));
        if (j >= 0) lst[j] = finalEntry;
        else lst.unshift(finalEntry);
        lsSet(LOCAL_ASSESSMENTS, lst);
        return finalEntry;
      })
      .catch((err) => {
        console.error("[useSupabaseAssessments.addAssessment] Falha ao sincronizar (rascunho mantido na tela):", err?.message || err);
        throw err;
      });
  }, [userId]);

  const deleteA = useCallback((id) => {
    // Imutabilidade COFFITO nº 414/2012: não remove avaliação do servidor.
    return deleteAssessment(userId, id).catch(console.error);
  }, [userId]);

  return { assessments, setAssessments, addAssessment, deleteAssessment: deleteA, loading, page, setPage, totalPages };
}

// ── LOGS (paginated) ──────────────────────────────────────

export function useSupabaseLogs(userId) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const debouncerRef = useRef(null);
  if (!debouncerRef.current) debouncerRef.current = createKeyedDebouncer(500);

  useEffect(() => () => debouncerRef.current?.cancelAll(), []);

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    fetchLogs(userId, { page, all: page === 1 }).then(res => {
      setLogs(deduplicateLogsForDisplay(res.data || []));
      setTotalPages(res.totalPages || 1);
      setLoading(false);
    }).catch(() => {
      setLogs(deduplicateLogsForDisplay(lsGet(LOCAL_LOGS)));
      setLoading(false);
    });
  }, [userId, page]);

  const addLog = useCallback((l) => {
    try { assertTrialWritable(); } catch { notifyTrialReadOnlyBlocked(); return Promise.resolve(null); }
    const clientTempId = l.id || Date.now();
    const optimistic = { ...l, id: clientTempId, _tempId: true };
    setLogs(prev => {
      const hasMatch = prev.some(
        (x) => String(x.id) === String(clientTempId) || (l.recordedAt && x.recordedAt && x.recordedAt === l.recordedAt && String(x.patientId) === String(l.patientId))
      );
      const next = hasMatch
        ? prev.map((x) => ((String(x.id) === String(clientTempId) || (l.recordedAt && x.recordedAt === l.recordedAt && String(x.patientId) === String(l.patientId))) ? optimistic : x))
        : [optimistic, ...prev];
      return deduplicateLogsForDisplay(next);
    });

    // Sempre grava no localStorage (fonte durável local, idempotente).
    const clean = { ...optimistic };
    delete clean._tempId;
    const list = lsGet(LOCAL_LOGS);
    const i = list.findIndex(x => String(x.id) === String(clientTempId) || (l.recordedAt && x.recordedAt === l.recordedAt && String(x.patientId) === String(l.patientId)));
    if (i >= 0) list[i] = clean;
    else list.unshift(clean);
    lsSet(LOCAL_LOGS, deduplicateLogsForDisplay(list));

    if (!userId || !import.meta.env.VITE_SUPABASE_URL) return Promise.resolve(clean);
    return saveLog(userId, optimistic)
      .then((saved) => {
        if (saved) {
          setLogs((prev) => {
            const next = prev.map((item) => (String(item.id) === String(clientTempId) ? { ...saved, _tempId: false } : item));
            return deduplicateLogsForDisplay(next);
          });
          const lst = lsGet(LOCAL_LOGS);
          const j = lst.findIndex(x => String(x.id) === String(clientTempId) || (saved.recordedAt && x.recordedAt === saved.recordedAt && String(x.patientId) === String(saved.patientId)));
          if (j >= 0) lst[j] = saved;
          lsSet(LOCAL_LOGS, deduplicateLogsForDisplay(lst));
        }
        return saved;
      })
      .catch((err) => {
        console.error("[useSupabaseLogs.addLog] Falha ao sincronizar (rascunho mantido local):", err?.message || err);
        throw err;
      });
  }, [userId]);

  const deleteL = useCallback((id) => {
    // Imutabilidade COFFITO nº 414/2012: evoluções não podem ser apagadas do servidor.
    return deleteLog(userId, id).catch(console.error);
  }, [userId]);

  return { logs, setLogs, addLog, deleteLog: deleteL, loading, page, setPage, totalPages };
}

// ── CACHE CONTROL ─────────────────────────────────────────

export function useClearCache() {
  return clearCache;
}
