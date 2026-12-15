import { useState, useCallback, useEffect } from "react";
import { supabase } from "../lib/supabase";

const API_BASE = "";
const EMPTY_TOKEN_SUMMARY = {
  currentMonth: { inputTokens: 0, outputTokens: 0, analyses: 0 },
  allTime: { inputTokens: 0, outputTokens: 0, analyses: 0 },
  months: [],
};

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
      setSummary(data || EMPTY_TOKEN_SUMMARY);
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
