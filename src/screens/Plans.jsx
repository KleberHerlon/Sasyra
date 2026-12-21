import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Headphones, Sparkles, Star } from "lucide-react";
import { PlanCard } from "../components";
import { PLANS, PLAN_ORDER, AI_LIMITS } from "../data/plans";
import { useSubscription } from "../hooks/useSubscription";
import { supabase } from "../lib/supabase";
import { trackActivationEvent } from "../data/activationEvents";
import { getActiveModules, getComingSoonModules } from "../core/modules/moduleRegistry";
import SasyraLogo from "../components/SasyraLogo";
import LanguageSwitcher from "../components/LanguageSwitcher";
import { ModuleIconBadge } from "../components/ClinicalIcon";
import TransparentCheckoutModal from "../components/TransparentCheckoutModal";
import SupportModal from "../components/SupportModal";
import { SITE_COMPANY, SITE_EMAILS, SITE_MAILTO } from "../config/site";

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
  const { sub, plan: currentPlan, trialStatus, aiRemaining, aiLimit, aiAnalysesUsed } = useSubscription();
  const [billingCycle, setBillingCycle] = useState(
    ["monthly", "quarterly", "yearly"].includes(sub.billing) ? sub.billing : "monthly"
  );
  const [selectedCheckoutPlan, setSelectedCheckoutPlan] = useState(null);
  const [supportOpen, setSupportOpen] = useState(false);

  const activeModules = getActiveModules();
  const comingSoonModules = getComingSoonModules();
  const hasSession = Boolean(typeof localStorage !== "undefined" && localStorage.getItem("sasyra_auth_user"));

  const handleBack = () => {
    if (typeof onNavigate === "function") {
      onNavigate("back");
      return;
    }
    const hasSession = Boolean(localStorage.getItem("sasyra_auth_user"));
    navigate(hasSession ? "/dashboard" : "/login");
  };

  const handleSelect = async (key) => {
    if (hasSession && key === currentPlan) {
      handleBack();
      return;
    }
    if (key === "trial") {
      if (hasSession) handleBack();
      else navigate("/login");
      return;
    }

    const chosen = PLANS[key];
    if (!chosen) return;

    trackActivationEvent("subscribe_click", { plan: key });

    const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
    const hasLocalSession = Boolean(localStorage.getItem("sasyra_auth_user"));
    if (!data?.session?.user && !hasLocalSession) {
      navigate("/login");
      return;
    }

    setSelectedCheckoutPlan(chosen);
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
          <button type="button" onClick={() => setSupportOpen(true)} style={ghostBtn()}>
            <Headphones size={14} strokeWidth={1.75} /> Suporte
          </button>
          <LanguageSwitcher />
          {hasSession && (
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontWeight: 600, fontSize: 12, color: C.primary,
              background: C.greenBg, padding: "5px 12px", borderRadius: 999,
            }}>
              <Star size={13} strokeWidth={1.75} /> {PLANS[currentPlan]?.name || currentPlan}
              {trialStatus.isTrial
                ? ` (${trialStatus.evaluationsRemaining}/${trialStatus.maxEvaluations})`
                : (aiLimit > 0 ? ` — ${aiAnalysesUsed} usadas / ${aiRemaining} disponíveis` : "")}
            </span>
          )}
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
          <div style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "center", gap: 4, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 999, padding: 4, boxShadow: "var(--shadow-card)" }}>
            {[
              { key: "monthly", label: t("plans.monthly") },
              { key: "quarterly", label: t("plans.quarterly") },
              { key: "yearly", label: t("plans.yearly") },
            ].map((opt) => {
              const active = billingCycle === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setBillingCycle(opt.key)}
                  style={{
                    padding: "7px 18px",
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 600,
                    border: "none",
                    cursor: "pointer",
                    background: active ? C.primary : "transparent",
                    color: active ? C.primaryText : C.textSub,
                    fontFamily: F,
                    transition: "all 0.15s",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center", alignItems: "stretch" }}> {PLAN_ORDER.map(key => {
            const plan = PLANS[key];
            if (!plan) return null;
            const isCurrent = hasSession && key === currentPlan && key !== "trial";
            const aiLimit = AI_LIMITS[key] || 0;
            return (
              <div key={key} style={{ flex: 1, minWidth: 250, position: "relative", display: "flex" }}>
                <PlanCard plan={plan} billingCycle={billingCycle} isAnnual={billingCycle === "yearly"} isCurrent={isCurrent} hideBadge={!hasSession && key === "trial"} onSelect={handleSelect} aiLimit={aiLimit} />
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

        <footer style={{
          marginTop: 28,
          paddingTop: 18,
          borderTop: `1px solid ${C.border}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          fontSize: 12,
          color: C.textMuted,
        }}>
          <span>
            <strong style={{ color: C.text }}>{SITE_COMPANY.legalName}</strong> · CNPJ {SITE_COMPANY.cnpj}
          </span>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
            <Link to="/termos" style={{ color: C.primary, fontWeight: 600, textDecoration: "none" }}>Termos de Uso</Link>
            <Link to="/privacidade" style={{ color: C.primary, fontWeight: 600, textDecoration: "none" }}>Política de Privacidade (LGPD)</Link>
            <Link to="/consentimento" style={{ color: C.primary, fontWeight: 600, textDecoration: "none" }}>Termo de Consentimento</Link>
            <a href={SITE_MAILTO.contact} style={{ color: C.primary, fontWeight: 600, textDecoration: "none" }}>{SITE_EMAILS.contact}</a>
          </div>
        </footer>
      </div>

      {selectedCheckoutPlan && (
        <TransparentCheckoutModal
          plan={selectedCheckoutPlan}
          billingCycle={billingCycle}
          onClose={() => setSelectedCheckoutPlan(null)}
          onSuccess={() => {
            setSelectedCheckoutPlan(null);
            handleBack();
          }}
        />
      )}

      <SupportModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
    </div>
  );
}
