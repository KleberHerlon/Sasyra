import { useState, useCallback, useEffect } from "react";
import { supabase } from "../lib/supabase";

const API_BASE = "";
const EMPTY_BUCKET = { inputTokens: 0, outputTokens: 0, totalTokens: 0, analyses: 0, totalAnalyses: 0 };
const EMPTY_TOKEN_SUMMARY = {
  currentMonth: { ...EMPTY_BUCKET },
  allTime: { ...EMPTY_BUCKET },
  months: [],
};

function normalizeBucket(bucket = {}) {
  const inputTokens = Number(bucket?.inputTokens || 0);
  const outputTokens = Number(bucket?.outputTokens || 0);
  const totalTokens = bucket?.totalTokens != null ? Number(bucket.totalTokens) : (inputTokens + outputTokens);
  const analyses = Number(bucket?.analyses ?? bucket?.totalAnalyses ?? 0);
  const totalAnalyses = bucket?.totalAnalyses != null ? Number(bucket.totalAnalyses) : analyses;
  return {
    ...(bucket && typeof bucket === "object" ? bucket : {}),
    inputTokens,
    outputTokens,
    totalTokens,
    analyses,
    totalAnalyses,
  };
}

function normalizeTokenSummary(raw) {
  if (!raw || typeof raw !== "object") return EMPTY_TOKEN_SUMMARY;
  return {
    currentMonth: normalizeBucket(raw.currentMonth),
    allTime: normalizeBucket(raw.allTime),
    months: Array.isArray(raw.months) ? raw.months.map(normalizeBucket) : [],
  };
}

export function useTokens() {
  const [summary, setSummary] = useState(EMPTY_TOKEN_SUMMARY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = {};
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session?.access_token) {
          headers.Authorization = `Bearer ${data.session.access_token}`;
        }
      } catch {}

      const res = await fetch(`${API_BASE}/api/tokens`, { headers });
      if (res.status === 404 || !res.ok) {
        setSummary(EMPTY_TOKEN_SUMMARY);
        return;
      }
      const data = await res.json();
      setSummary(normalizeTokenSummary(data));
    } catch {
      setSummary(EMPTY_TOKEN_SUMMARY);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSummary(); }, []);

  const estimatedCost = useCallback((inputTokens, outputTokens) => {
    const INPUT_COST_PER_M = 0.27;
    const OUTPUT_COST_PER_M = 1.10;
    return (inputTokens / 1_000_000 * INPUT_COST_PER_M) + (outputTokens / 1_000_000 * OUTPUT_COST_PER_M);
  }, []);

  return { summary, loading, error, fetchSummary, estimatedCost };
}
