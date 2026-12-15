import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Sparkles, Star } from "lucide-react";
import { PlanCard } from "../components";
import { PLANS, PLAN_ORDER, AI_LIMITS } from "../data/plans";
import { useSubscription } from "../hooks/useSubscription";
import { supabase } from "../lib/supabase";
import { getActiveModules, getComingSoonModules } from "../core/modules/moduleRegistry";
import SasyraLogo from "../components/SasyraLogo";
import LanguageSwitcher from "../components/LanguageSwitcher";
import { ModuleIconBadge } from "../components/ClinicalIcon";

const C = {
  bg:        "var(--bg)",
  surface:   "var(--surface)",
  card:      "var(--card)",
  cardAlt:   "var(--cardAlt)",
  border:    "var(--border)",
  green:     "var(--green)",
  greenBg:   "var(--greenBg)",
  emerald:   "var(--emerald)",
  text:      "var(--text)",
  textSub:   "var(--textSub)",
  textMuted: "var(--textMuted)",
  amber:     "var(--amber)",
  amberBg:   "var(--amberBg)",
  primary:   "var(--primary)",
  primaryText: "var(--primaryText)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const ghostBtn = (extra = {}) => ({
  background: C.surface,
  color: C.textSub,
  border: `1px solid ${C.border}`,
  borderRadius: 9,
  padding: "7px 12px",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: F,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  ...extra,
});

export default function Plans({ onNavigate }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { sub, plan: currentPlan, trialStatus } = useSubscription();
  const [annual, setAnnual] = useState(sub.billing === "yearly");
  const [checkoutBusy, setCheckoutBusy] = useState(null);
  const [checkoutNote, setCheckoutNote] = useState("");

  const activeModules = getActiveModules();
  const comingSoonModules = getComingSoonModules();

  const handleBack = () => {
    if (typeof onNavigate === "function") {
      onNavigate("back");
      return;
    }
    const hasSession = Boolean(localStorage.getItem("sasyra_auth_user"));
    navigate(hasSession ? "/dashboard" : "/login");
  };

  const handleSelect = async (key) => {
    if (key === currentPlan || key === "trial") {
      handleBack();
      return;
    }

    const billingCycle = annual ? "yearly" : "monthly";
    setCheckoutBusy(key);
    setCheckoutNote("");
    try {
      const headers = { "Content-Type": "application/json" };
      const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers,
        body: JSON.stringify({ planKey: key, billing: billingCycle }),
      });

      const checkout = await res.json().catch(() => ({}));
      if (res.ok && checkout.checkoutUrl) {
        window.location.href = checkout.checkoutUrl;
        return;
      }

      setCheckoutNote(checkout.message || checkout.error || t("plans.checkoutPendingNotice"));
    } catch {
      setCheckoutNote(t("plans.checkoutPendingNotice"));
    } finally {
      setCheckoutBusy(null);
    }
  };

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text }}>
      <header style={{
        background: C.surface, borderBottom: `1px solid ${C.border}`,
        padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between",
        minHeight: 64, gap: 12, flexWrap: "wrap",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button onClick={handleBack} style={ghostBtn()}>
            <ArrowLeft size={14} strokeWidth={1.75} /> {t("modules.back")}
          </button>
          <SasyraLogo size="sm" showSubtitle={false} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <LanguageSwitcher />
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            fontWeight: 600, fontSize: 12, color: C.primary,
            background: C.greenBg, padding: "5px 12px", borderRadius: 999,
          }}>
            <Star size={13} strokeWidth={1.75} /> {PLANS[currentPlan]?.name || currentPlan}
            {trialStatus.isTrial && ` (${trialStatus.evaluationsRemaining}/${trialStatus.maxEvaluations})`}
          </span>
        </div>
      </header>

      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "36px 20px 56px" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px", color: C.text }}>
            {t("plans.pageTitle")}
          </h1>
          <p style={{ fontSize: 14, color: C.textSub, margin: 0, lineHeight: 1.6 }}>
            {t("plans.pageSubtitle", {
              count: activeModules.length,
              list: activeModules.map(m => t(`moduleData.${m.id}.shortTitle`, { defaultValue: m.title })).join(" · "),
            })}
          </p>
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginBottom: 28 }}>
          <div style={{ display: "inline-flex", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 999, padding: 4, boxShadow: "var(--shadow-card)" }}>
            <button onClick={() => setAnnual(false)}
              style={{ padding: "7px 18px", borderRadius: 999, fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer", background: !annual ? C.primary : "transparent", color: !annual ? C.primaryText : C.textSub, fontFamily: F, transition: "all 0.15s" }}>
              {t("plans.monthly")}
            </button>
            <button onClick={() => setAnnual(true)}
              style={{ padding: "7px 18px", borderRadius: 999, fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer", background: annual ? C.primary : "transparent", color: annual ? C.primaryText : C.textSub, fontFamily: F, transition: "all 0.15s" }}>
              {t("plans.yearly")}
            </button>
          </div>
        </div>

        {checkoutNote && (
          <div style={{ maxWidth: 820, margin: "0 auto 18px", padding: "10px 14px", borderRadius: 10, background: C.amberBg, color: C.amber, fontSize: 12, textAlign: "center", fontWeight: 600 }}>
            {checkoutNote}
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center", alignItems: "stretch" }}> {PLAN_ORDER.map(key => {
            const plan = PLANS[key];
            if (!plan) return null;
            const isCurrent = key === currentPlan;
            const aiLimit = AI_LIMITS[key] || 0;
            return (
              <div key={key} style={{ flex: 1, minWidth: 250, position: "relative", display: "flex", opacity: checkoutBusy && checkoutBusy !== key ? 0.7 : 1 }}>
                <PlanCard plan={plan} isAnnual={annual} isCurrent={isCurrent} onSelect={handleSelect} aiLimit={aiLimit} />
              </div>
            );
          })}
        </div>

        <div style={{ marginTop: 32, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "20px 22px", maxWidth: 960, marginLeft: "auto", marginRight: "auto", boxShadow: "var(--shadow-card)" }}>
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "100%", gap: 7, fontSize: 11, fontWeight: 700, color: C.amber, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
            <Sparkles size={14} strokeWidth={1.75} /> {t("plans.comingSoonHeading")}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}> {comingSoonModules.map(mod => (
              <span key={mod.id} style={{ fontSize: 12, color: C.textSub, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 999, padding: "5px 12px 5px 7px", display: "inline-flex", alignItems: "center", gap: 8 }}>
                <ModuleIconBadge moduleId={mod.id} size={24} />
                <span>{t(`moduleData.${mod.id}.title`, { defaultValue: mod.title })}</span>
                <span style={{ fontSize: 10, fontWeight: 700, color: C.amber, background: C.amberBg, borderRadius: 999, padding: "1px 7px" }}>
                  {t("plans.comingSoonBadge")}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
