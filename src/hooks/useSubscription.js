import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { PLANS, PLAN_LIMITS, PLAN_LABELS, AI_OVERAGE } from "../data/plans";
import {
  evaluateModuleAccess,
  evaluateModuleSwapEligibility,
  evaluateAllModulesSwapStatus,
  evaluateTrialStatus,
  getMaxModulesForPlan,
  isAllAccessPlan,
} from "../core/licensing/moduleEntitlements";
import {
  mapSubscriptionFromServer,
  computeAiQuota,
  isNoSubscriptionRow,
} from "../core/licensing/subscriptionMapping";
import { getModule } from "../core/modules/moduleRegistry";
import { supabase } from "../lib/supabase";

const STORAGE_KEY = "sasyra_subscription";
const SUB_EVENT = "sasyra-sub-changed";

function isSupabaseEnabled() {
  const url = import.meta.env?.VITE_SUPABASE_URL;
  const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
    url !== "https://sua-url-supabase.supabase.co" &&
    key &&
    key !== "sua-anon-key-aqui"
  );
}

function today() { return new Date(); }

function monthKey(d) {
  const date = d || today();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function loadSub() {
  try {
    const d = localStorage.getItem(STORAGE_KEY);
    if (d) {
      const parsed = JSON.parse(d);
      if (parsed.plan === "trial" || parsed.plan === "avulso") return parsed;
      return parsed;
    }
  } catch { /* ignore */ }
  return {
    plan: "trial",
    startDate: today().toISOString(),
    nextBilling: null,
    billing: "monthly",
    invoices: [],
    extraUsers: [],
    aiAnalysesUsed: 0,
    trialEvaluationsUsed: 0,
    aiPeriodStart: monthKey(),
    aiExpansion: null,
    clinicId: null,
    unlockedModules: [],
    moduleActivations: {},
    moduleActivatedAt: null,
    moduleSwapAnchors: [],
  };
}

export function useSubscription() {
  const [sub, setSubState] = useState(loadSub);
  const [hydrated, setHydrated] = useState(() => !isSupabaseEnabled());
  const [subError, setSubError] = useState(null);

  useEffect(() => {
    const handler = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) setSubState(JSON.parse(raw));
      } catch { /* ignore */ }
    };
    window.addEventListener(SUB_EVENT, handler);
    return () => window.removeEventListener(SUB_EVENT, handler);
  }, []);

  const saveSub = useCallback((next) => {
    setSubState(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent(SUB_EVENT));
  }, []);

  const subRef = useRef(sub);
  subRef.current = sub;

  const lastRefreshRef = useRef(0);

  const refreshFromServer = useCallback(async () => {
    if (!isSupabaseEnabled()) {
      setHydrated(true);
      // Diagnóstico seguro: ausência de credenciais VITE_SUPABASE_* faz o app
      // rodar em modo local (nunca consulta a assinatura real no servidor).
      console.warn(
        "[subscription] Supabase não configurado (VITE_SUPABASE_URL/ANON_KEY ausentes). Assinatura em modo local."
      );
      return null;
    }
    // Evita disparos duplicados (mount + onAuthStateChange) no carregamento inicial.
    const now = Date.now();
    if (now - lastRefreshRef.current < 3000) return null;
    lastRefreshRef.current = now;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData?.session?.user?.id;
      const accessToken = sessionData?.session?.access_token;
      if (!userId) {
        setSubError(null);
        console.warn("[subscription] sem sessão autenticada; assinatura não consultada.");
        return null;
      }

      const [subRes, invRes] = await Promise.all([
        supabase
          .from("subscriptions")
          .select("plan, billing, start_date, next_billing, ai_analyses_used, trial_evaluations_used, ai_period_start, ai_expansion, extra_users, unlocked_modules, billing_status")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("invoices")
          .select("amount, status, description, invoice_date")
          .eq("user_id", userId)
          .order("invoice_date", { ascending: false })
          .limit(24),
      ]);

      // Erro real de leitura (rede, RLS negada, coluna inexistente): NUNCA
      // rebaixar para Trial. Expor erro para a UI oferecer "Tentar novamente".
      if (subRes.error && !isNoSubscriptionRow(subRes.error)) {
        console.warn("[subscription] falha ao ler assinatura", {
          code: subRes.error.code || "unknown",
          message: subRes.error.message || "",
        });
        setSubError(
          "Não foi possível carregar seu plano. Verifique sua conexão e tente novamente."
        );
        return null;
      }

      // Sem linha no servidor (PGRST116 / maybeSingle sem dados): usuário sem
      // assinatura provisionada — mantém o trial local (fallback legítimo).
      if (!subRes.data) {
        console.warn("[subscription] nenhuma linha de assinatura retornada (count=0) para o usuário logado.");
        setSubError(null);
        return null;
      }

      const row = subRes.data;
      const mappedInvoices = Array.isArray(invRes.data)
        ? invRes.data.map((inv) => ({
            amount: Number(inv.amount || 0),
            status: inv.status || "Pago",
            desc: inv.description || "Assinatura SASYRA",
            date: inv.invoice_date,
          }))
        : (subRef.current.invoices || []);

      let serverStatus = null;
      if (accessToken) {
        try {
          const apiBase = import.meta.env?.VITE_PROXY_URL || "";
          const modRes = await fetch(`${apiBase}/api/modules/status`, {
            method: "GET",
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (modRes.ok) {
            serverStatus = await modRes.json().catch(() => null);
          }
        } catch {
          serverStatus = null;
        }
      }

      const merged = mapSubscriptionFromServer(row, subRef.current, serverStatus);
      merged.invoices = mappedInvoices;
      setSubError(null);
      saveSub(merged);
      return merged;
    } catch {
      setSubError(
        "Não foi possível carregar seu plano. Verifique sua conexão e tente novamente."
      );
      return null;
    } finally {
      setHydrated(true);
    }
  }, [saveSub]);

  useEffect(() => {
    if (!isSupabaseEnabled()) return undefined;
    refreshFromServer();

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        refreshFromServer();
      }
    });

    const onRefreshRequest = () => {
      lastRefreshRef.current = 0;
      refreshFromServer();
    };
    window.addEventListener("sasyra-sub-refresh", onRefreshRequest);

    return () => {
      authListener?.subscription?.unsubscribe?.();
      window.removeEventListener("sasyra-sub-refresh", onRefreshRequest);
    };
  }, [refreshFromServer]);

  const retrySubscription = useCallback(() => {
    setSubError(null);
    lastRefreshRef.current = 0;
    return refreshFromServer();
  }, [refreshFromServer]);

  const plan = sub.plan;
  const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.avulso;
  const label = PLAN_LABELS[plan] || "Avulso";
  const overage = AI_OVERAGE[plan] || AI_OVERAGE.avulso;

  const currentMonth = monthKey();
  const {
    aiLimit,
    baseLimit,
    expansionLimit,
    aiAnalysesUsed,
    aiRemaining,
    hasQuota,
  } = computeAiQuota(sub, today());

  const isAvulso = plan === "avulso";
  const isTrial = plan === "trial";

  let daysUntilReset = 0;
  if (sub.startDate) {
    const start = new Date(sub.startDate);
    const now = today();
    const nextMonth = new Date(start);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    while (nextMonth <= now) nextMonth.setMonth(nextMonth.getMonth() + 1);
    daysUntilReset = Math.ceil((nextMonth - now) / 86400000);
  }

  const pctUsed = aiLimit > 0 ? Math.round((aiAnalysesUsed / aiLimit) * 100) : 0;

  const isAllAccess = isAllAccessPlan(plan);
  const maxModules = getMaxModulesForPlan(plan);
  const trialStatus = useMemo(() => evaluateTrialStatus(sub), [sub]);
  const canExportFullReport = trialStatus.canExportFullReport;
  const unlockedModules = useMemo(
    () => (Array.isArray(sub.unlockedModules) ? sub.unlockedModules : []),
    [sub.unlockedModules]
  );
  const moduleActivations = useMemo(
    () => (sub.moduleActivations && typeof sub.moduleActivations === "object" ? sub.moduleActivations : {}),
    [sub.moduleActivations]
  );
  const moduleSwapAnchors = useMemo(
    () => (Array.isArray(sub.moduleSwapAnchors) ? sub.moduleSwapAnchors : []),
    [sub.moduleSwapAnchors]
  );
  const moduleSwapStatus = useMemo(
    () =>
      evaluateAllModulesSwapStatus({
        plan,
        unlockedModules,
        moduleActivations,
        nextBilling: sub.nextBilling,
        fallbackActivatedAt: sub.moduleActivatedAt || sub.startDate,
      }),
    [plan, unlockedModules, moduleActivations, sub.nextBilling, sub.moduleActivatedAt, sub.startDate]
  );

  const canAccessModule = useCallback((targetModuleId) => {
    const mod = getModule(targetModuleId);
    const moduleStatus = mod?.status || "active";
    return evaluateModuleAccess({ plan, unlockedModules, targetModuleId, moduleStatus }).allowed;
  }, [plan, unlockedModules]);

  const isModuleLocked = useCallback((targetModuleId) => {
    const mod = getModule(targetModuleId);
    const moduleStatus = mod?.status || "active";
    const res = evaluateModuleAccess({ plan, unlockedModules, targetModuleId, moduleStatus });
    return !res.allowed && res.reason === "MODULE_LIMIT_REACHED";
  }, [plan, unlockedModules]);

  const activateModule = useCallback((targetModuleId) => {
    const mod = getModule(targetModuleId);
    const moduleStatus = mod?.status || "active";
    const decision = evaluateModuleAccess({ plan, unlockedModules, targetModuleId, moduleStatus });
    if (decision.allowed && !decision.isAlreadyUnlocked) {
      const anchors = [...(subRef.current.moduleSwapAnchors || [])];
      const activatedAt = anchors.length > 0 ? anchors.shift() : new Date().toISOString();
      const nextActivations = {
        ...(subRef.current.moduleActivations || {}),
        [targetModuleId]: activatedAt,
      };
      saveSub({
        ...sub,
        unlockedModules: decision.nextUnlockedModules,
        moduleActivations: nextActivations,
        moduleActivatedAt: activatedAt,
        moduleSwapAnchors: anchors,
      });
      if (isSupabaseEnabled()) {
        supabase.auth.getSession().then(async ({ data }) => {
          try {
            const accessToken = data?.session?.access_token;
            const userId = data?.session?.user?.id;
            if (!userId) return;
            if (accessToken) {
              const apiBase = import.meta.env?.VITE_PROXY_URL || "";
              const res = await fetch(`${apiBase}/api/modules/activate`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ moduleId: targetModuleId }),
              });
              const payload = await res.json().catch(() => null);
              if (res.ok && payload && Array.isArray(payload.unlockedModules)) {
                saveSub({
                  ...subRef.current,
                  unlockedModules: payload.unlockedModules,
                  moduleActivations: payload.moduleActivations || nextActivations,
                  moduleActivatedAt: payload.activatedAt || activatedAt,
                  moduleSwapAnchors: Array.isArray(payload.pendingAnchors) ? payload.pendingAnchors : anchors,
                });
                return;
              }
            }
            const { data: rpcData } = await supabase.rpc("sasyra_activate_module", {
              p_user_id: userId,
              p_module_id: targetModuleId,
            });
            if (rpcData && Array.isArray(rpcData.unlocked_modules)) {
              saveSub({
                ...subRef.current,
                unlockedModules: rpcData.unlocked_modules,
                moduleActivations: rpcData.module_activations || nextActivations,
                moduleActivatedAt: rpcData.activated_at || activatedAt,
              });
            }
          } catch {
            // Falha na sincronização remota não impede uso local otimista.
          }
        }).catch(() => {});
      }
    }
    return decision;
  }, [plan, unlockedModules, sub, saveSub]);

  const confirmActivateModule = useCallback(async (targetModuleId) => {
    const mod = getModule(targetModuleId);
    const moduleStatus = mod?.status || "active";
    const localDecision = evaluateModuleAccess({ plan, unlockedModules, targetModuleId, moduleStatus });
    if (!localDecision.allowed) {
      return { ok: false, ...localDecision };
    }
    if (localDecision.isAlreadyUnlocked) {
      return { ok: true, ...localDecision };
    }

    if (isSupabaseEnabled()) {
      try {
        const { data } = await supabase.auth.getSession();
        const accessToken = data?.session?.access_token;
        if (accessToken) {
          const apiBase = import.meta.env?.VITE_PROXY_URL || "";
          const res = await fetch(`${apiBase}/api/modules/activate`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ moduleId: targetModuleId }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok || !payload.allowed) {
            return {
              ok: false,
              allowed: false,
              reason: payload.reason || "ACTIVATION_FAILED",
              requiredPlan: payload.requiredPlan,
              message: payload.error || localDecision.message,
            };
          }
          saveSub({
            ...subRef.current,
            unlockedModules: payload.unlockedModules || localDecision.nextUnlockedModules,
            moduleActivations: payload.moduleActivations || {
              ...(subRef.current.moduleActivations || {}),
              [targetModuleId]: payload.activatedAt || new Date().toISOString(),
            },
            moduleActivatedAt: payload.activatedAt || new Date().toISOString(),
            moduleSwapAnchors: Array.isArray(payload.pendingAnchors) ? payload.pendingAnchors : [],
            nextBilling: payload.nextBilling ?? subRef.current.nextBilling,
          });
          return { ok: true, ...payload };
        }
      } catch {
        // Segue para fallback local/RPC se o endpoint remoto estiver indisponível offline.
      }
    }

    const anchors = [...(subRef.current.moduleSwapAnchors || [])];
    const activatedAt = anchors.length > 0 ? anchors.shift() : new Date().toISOString();
    const nextActivations = {
      ...(subRef.current.moduleActivations || {}),
      [targetModuleId]: activatedAt,
    };
    saveSub({
      ...subRef.current,
      unlockedModules: localDecision.nextUnlockedModules,
      moduleActivations: nextActivations,
      moduleActivatedAt: activatedAt,
      moduleSwapAnchors: anchors,
    });
    return {
      ok: true,
      allowed: true,
      reason: "SLOT_AVAILABLE",
      unlockedModules: localDecision.nextUnlockedModules,
      moduleActivations: nextActivations,
      activatedAt,
    };
  }, [plan, unlockedModules, saveSub]);

  const deactivateModule = useCallback(async (targetModuleId) => {
    if (!targetModuleId) {
      return { ok: false, allowed: false, reason: "INVALID_MODULE" };
    }

    if (isSupabaseEnabled()) {
      try {
        const { data } = await supabase.auth.getSession();
        const accessToken = data?.session?.access_token;
        if (accessToken) {
          const apiBase = import.meta.env?.VITE_PROXY_URL || "";
          const res = await fetch(`${apiBase}/api/modules/deactivate`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ moduleId: targetModuleId }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok || !payload.allowed) {
            return {
              ok: false,
              allowed: false,
              reason: payload.reason || "WINDOW_EXPIRED",
              requiredPlan: payload.requiredPlan,
              nextBilling: payload.nextBilling ?? subRef.current.nextBilling,
              remainingMs: payload.remainingMs || 0,
              error: payload.error,
            };
          }
          saveSub({
            ...subRef.current,
            unlockedModules: payload.unlockedModules || [],
            moduleActivations: payload.moduleActivations || {},
            moduleSwapAnchors: Array.isArray(payload.pendingAnchors) ? payload.pendingAnchors : [],
            nextBilling: payload.nextBilling ?? subRef.current.nextBilling,
          });
          return { ok: true, ...payload };
        }
      } catch {
        // Fallback local abaixo caso esteja offline sem sessão.
      }
    }

    const eligibility = evaluateModuleSwapEligibility({
      plan,
      unlockedModules,
      moduleActivations,
      moduleId: targetModuleId,
      nextBilling: subRef.current.nextBilling,
      fallbackActivatedAt: subRef.current.moduleActivatedAt || subRef.current.startDate,
    });

    if (!eligibility.canSwap) {
      return {
        ok: false,
        allowed: false,
        reason: eligibility.reason,
        requiredPlan: eligibility.requiredPlan,
        nextBilling: eligibility.nextBilling,
        remainingMs: 0,
      };
    }

    const nextUnlocked = unlockedModules.filter((id) => id !== targetModuleId);
    const nextActivations = { ...moduleActivations };
    delete nextActivations[targetModuleId];
    const nextAnchors = [...(subRef.current.moduleSwapAnchors || [])];
    if (eligibility.activatedAt) nextAnchors.push(eligibility.activatedAt);

    saveSub({
      ...subRef.current,
      unlockedModules: nextUnlocked,
      moduleActivations: nextActivations,
      moduleSwapAnchors: nextAnchors,
    });

    return {
      ok: true,
      allowed: true,
      reason: "DEACTIVATED_WITHIN_WINDOW",
      deactivatedModuleId: targetModuleId,
      unlockedModules: nextUnlocked,
      moduleActivations: nextActivations,
      pendingAnchors: nextAnchors,
      remainingMs: eligibility.remainingMs,
    };
  }, [plan, unlockedModules, moduleActivations, saveSub]);

  const consumeTrialEvaluation = useCallback(() => {
    if (!isTrial) return true;
    const status = evaluateTrialStatus(sub);
    if (!status.canRunEvaluation) return false;
    saveSub({
      ...sub,
      trialEvaluationsUsed: (sub.trialEvaluationsUsed || 0) + 1,
      aiAnalysesUsed: aiAnalysesUsed + 1,
      aiPeriodStart: currentMonth,
    });
    return true;
  }, [isTrial, sub, saveSub, aiAnalysesUsed, currentMonth]);

  const isCanceledOrExpired = Boolean(trialStatus?.isCanceledOrExpired);

  const canAddPatient = useCallback((currentCount) => {
    if (plan === "avulso") return false;
    if (isCanceledOrExpired) return false;
    if (isTrial && trialStatus.isOver) return false;
    return currentCount < limits.maxPatients;
  }, [plan, limits, isTrial, trialStatus.isOver, isCanceledOrExpired]);

  const canUseFeature = useCallback((feature) => {
    if (plan === "avulso") return false;
    if (isCanceledOrExpired) {
      if (feature === "exportDossier" || feature === "exportTxt") return true;
      return false;
    }
    if (isTrial) {
      if (feature === "exportReport" || feature === "reportPremium") return false;
      if (feature === "ai") return trialStatus.canRunEvaluation;
      return true;
    }
    if (feature === "ai") {
      if (hasQuota && aiRemaining > 0) return true;
      return false;
    }
    if (feature === "cif") {
      return plan === "especialidade_1" || plan === "combo_2" || plan === "all_access" || plan === "evidencia" || plan === "clinicas";
    }
    if (feature === "voiceUnlimited") return limits.voiceMinutes === Infinity;
    if (feature === "extraUsers") return plan === "clinicas";
    if (feature === "consolidatedFinance") return plan === "clinicas";
    if (feature === "financialTables") return plan !== "start" && plan !== "avulso";
    if (feature === "exportReport" || feature === "reportPremium") {
      return plan === "especialidade_1" || plan === "combo_2" || plan === "all_access" || plan === "evidencia" || plan === "clinicas";
    }
    if (feature === "allModules") return isAllAccess;
    if (feature === "agenda") return plan !== "avulso";
    if (feature === "finance") return plan !== "avulso";
    return true;
  }, [plan, limits, hasQuota, aiRemaining, isTrial, trialStatus.canRunEvaluation, isCanceledOrExpired]);

  const consumeAI = useCallback((force = false) => {
    if (plan === "avulso" || isCanceledOrExpired) return false;
    if (isTrial) {
      if (!trialStatus.canRunEvaluation && !force) return false;
      saveSub({
        ...sub,
        aiAnalysesUsed: aiAnalysesUsed + 1,
        trialEvaluationsUsed: (sub.trialEvaluationsUsed || 0) + 1,
        aiPeriodStart: currentMonth,
      });
      return true;
    }
    if (force) {
      saveSub({ ...sub, aiAnalysesUsed: aiAnalysesUsed + 1, aiPeriodStart: currentMonth });
      return true;
    }
    if (aiRemaining <= 0) return false;
    saveSub({ ...sub, aiAnalysesUsed: aiAnalysesUsed + 1, aiPeriodStart: currentMonth });
    return true;
  }, [sub, saveSub, aiRemaining, aiAnalysesUsed, plan]);

  const setPlan = useCallback((newPlan, billing = "monthly") => {
    const planPrice = PLANS[newPlan]?.monthly || 0;
    const finalPrice = billing === "yearly"
      ? (PLANS[newPlan]?.yearly || 0)
      : (billing === "quarterly" ? (PLANS[newPlan]?.quarterly || 0) : planPrice);
    const cycleLabel = billing === "yearly" ? "Anual" : (billing === "quarterly" ? "Trimestral" : "Mensal");
    const cycleDays = billing === "yearly" ? 365 : (billing === "quarterly" ? 90 : 30);
    const invoice = finalPrice > 0 ? {
      amount: finalPrice,
      date: today().toISOString(),
      status: "Pago",
      desc: `Plano ${PLANS[newPlan]?.name || newPlan} — ${cycleLabel}${newPlan === "avulso" ? "" : ` — R$ ${planPrice.toFixed(2)}/mês`}`,
    } : null;
    const newSub = {
      ...sub,
      plan: newPlan,
      billing,
      startDate: today().toISOString(),
      nextBilling: newPlan === "avulso" ? null : new Date(today().getTime() + cycleDays * 86400000).toISOString(),
      aiAnalysesUsed: 0,
      aiPeriodStart: currentMonth,
      aiExpansion: null,
      invoices: invoice ? [...(sub.invoices || []), invoice] : (sub.invoices || []),
    };
    if (newPlan === "avulso") {
      newSub.extraUsers = [];
    }
    saveSub(newSub);
  }, [sub, saveSub, currentMonth]);

  const purchaseAIExpansion = useCallback((analyses = 1) => {
    if (plan === "avulso") {
      const amount = analyses * overage.pricePerAnalysis;
      saveSub({
        ...sub,
        aiExpansion: { analyses: (sub.aiExpansion?.analyses || 0) + analyses, purchasedAt: today().toISOString() },
        invoices: [...(sub.invoices || []), {
          amount, date: today().toISOString(), status: "Pago",
          desc: `${analyses} análise(s) avulsa(s) IA — R$ ${overage.pricePerAnalysis.toFixed(2)} cada`
        }],
      });
      return;
    }
    const amount = analyses * overage.pricePerAnalysis;
    saveSub({
      ...sub,
      aiExpansion: { analyses: (sub.aiExpansion?.analyses || 0) + analyses, purchasedAt: today().toISOString() },
      invoices: [...(sub.invoices || []), {
        amount, date: today().toISOString(), status: "Pago",
        desc: `${analyses} análise(s) extra(s) IA — R$ ${overage.pricePerAnalysis.toFixed(2)} cada`
      }],
    });
  }, [sub, saveSub, plan, overage]);

  const buyAndUseAI = useCallback(() => {
    if (plan === "avulso") {
      const amount = overage.pricePerAnalysis;
      const next = {
        ...sub,
        aiExpansion: { analyses: (sub.aiExpansion?.analyses || 0) + 1, purchasedAt: today().toISOString() },
        aiAnalysesUsed: 0,
        aiPeriodStart: currentMonth,
        invoices: [...(sub.invoices || []), {
          amount, date: today().toISOString(), status: "Pago",
          desc: `1 análise avulsa IA — R$ ${overage.pricePerAnalysis.toFixed(2)}`
        }],
      };
      saveSub(next);
      return true;
    }
    if (isTrial && aiRemaining <= 0) return false;
    if (hasQuota && aiRemaining > 0) {
      return consumeAI(false);
    }
    const amount = overage.pricePerAnalysis;
    const next = {
      ...sub,
      aiExpansion: { analyses: (sub.aiExpansion?.analyses || 0) + 1, purchasedAt: today().toISOString() },
      aiAnalysesUsed: aiAnalysesUsed + 1,
      aiPeriodStart: currentMonth,
      invoices: [...(sub.invoices || []), {
        amount, date: today().toISOString(), status: "Pago",
        desc: `1 análise extra IA — R$ ${overage.pricePerAnalysis.toFixed(2)}`
      }],
    };
    saveSub(next);
    return true;
  }, [sub, saveSub, plan, hasQuota, aiRemaining, consumeAI, aiAnalysesUsed, overage, isTrial]);

  const addExtraUser = useCallback((user) => {
    if (plan !== "clinicas") return;
    saveSub({ ...sub, extraUsers: [...(sub.extraUsers || []), user] });
  }, [sub, saveSub, plan]);

  const removeExtraUser = useCallback((index) => {
    const list = [...(sub.extraUsers || [])];
    list.splice(index, 1);
    saveSub({ ...sub, extraUsers: list });
  }, [sub, saveSub]);

  const addInvoice = useCallback((invoice) => {
    saveSub({ ...sub, invoices: [...(sub.invoices || []), { ...invoice, date: today().toISOString() }] });
  }, [sub, saveSub]);

  const setClinicId = useCallback((id) => {
    saveSub({ ...sub, clinicId: id });
  }, [sub, saveSub]);

  const cancelSubscription = useCallback(async (reason = "") => {
    if (isSupabaseEnabled()) {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (accessToken) {
        const apiBase = import.meta.env?.VITE_PROXY_URL || "";
        const res = await fetch(`${apiBase}/api/billing/cancel`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ reason }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Não foi possível cancelar a assinatura.");
        }
        saveSub({
          ...subRef.current,
          billingStatus: "canceled",
          nextBilling: null,
          canceledAt: payload.canceledAt || new Date().toISOString(),
        });
        return payload;
      }
    }

    const canceledAt = new Date().toISOString();
    saveSub({
      ...subRef.current,
      billingStatus: "canceled",
      nextBilling: null,
      canceledAt,
    });
    return {
      ok: true,
      status: "canceled",
      canceledAt,
      portabilityGuaranteed: true,
      message: "Assinatura cancelada sem burocracia. Seus prontuários continuam disponíveis para download.",
    };
  }, [saveSub]);

  return {
    sub, plan, label, limits, canAddPatient, canUseFeature, setPlan,
    addExtraUser, removeExtraUser, extraUsers: sub.extraUsers || [],
    addInvoice, invoices: sub.invoices || [],
    isAnnual: sub.billing === "yearly",
    aiRemaining, aiLimit, baseLimit, expansionLimit,
    aiAnalysesUsed, hasQuota, isAvulso,
    pctUsed, daysUntilReset,
    consumeAI, purchaseAIExpansion, buyAndUseAI, hasExpansion: !!sub.aiExpansion,
    overage,
    setClinicId,
    unlockedModules,
    moduleActivations,
    moduleSwapAnchors,
    moduleSwapStatus,
    maxModules,
    isAllAccess,
    trialStatus,
    trialOver: trialStatus.isOver,
    canExportFullReport,
    billingStatus: sub.billingStatus || (isTrial ? "trialing" : "active"),
    nextBilling: sub.nextBilling || null,
    hydrated,
    isSupabaseConfigured: isSupabaseEnabled(),
    refreshFromServer,
    retrySubscription,
    subError,
    cancelSubscription,
    consumeTrialEvaluation,
    canAccessModule,
    isModuleLocked,
    activateModule,
    confirmActivateModule,
    deactivateModule,
  };
}
