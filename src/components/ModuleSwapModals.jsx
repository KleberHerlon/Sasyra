import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Lock,
  RotateCw,
  X,
} from "lucide-react";
import { ModuleIconBadge } from "./ClinicalIcon";
import { getModule } from "../core/modules/moduleRegistry";
import {
  MODULE_SWAP_WINDOW_MS,
  formatRemainingSwapWindow,
} from "../core/licensing/moduleEntitlements";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

const overlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 1100,
  background: "rgba(15, 23, 42, 0.58)",
  backdropFilter: "blur(4px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  fontFamily: F,
};

const cardStyle = {
  width: "100%",
  maxWidth: 480,
  background: "var(--card)",
  color: "var(--text)",
  border: "1px solid var(--border)",
  borderRadius: 16,
  padding: 24,
  boxShadow: "0 20px 50px rgba(15, 23, 42, 0.22)",
};

export function ModuleActivateConfirmModal({
  open,
  moduleId,
  unlockedCount = 0,
  maxModules = 1,
  pendingAnchors = [],
  onConfirm,
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!open || !moduleId) return null;

  const mod = getModule(moduleId);
  const moduleTitle = t(`moduleData.${moduleId}.title`, { defaultValue: mod?.title || moduleId });

  let anchorRemainingText = "";
  if (Array.isArray(pendingAnchors) && pendingAnchors.length > 0) {
    const anchorMs = new Date(pendingAnchors[0]).getTime();
    if (!Number.isNaN(anchorMs)) {
      const rem = Math.max(0, anchorMs + MODULE_SWAP_WINDOW_MS - Date.now());
      if (rem > 0) {
        anchorRemainingText = formatRemainingSwapWindow(rem, i18n.language);
      }
    }
  }

  const handleConfirm = async () => {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const res = await onConfirm?.(moduleId);
      if (res && res.allowed === false) {
        setError(res.message || res.error || t("moduleSwap.errGeneric"));
      }
    } catch (err) {
      setError(err?.message || t("moduleSwap.errGeneric"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle} role="dialog" aria-modal="true">
      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <ModuleIconBadge moduleId={moduleId} size={42} />
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--text)" }}>
                {t("moduleSwap.confirmTitle", { module: moduleTitle })}
              </h3>
              <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
                {t("moduleSwap.confirmSlotUsage", {
                  next: Math.min(maxModules, unlockedCount + 1),
                  max: maxModules,
                })}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label={t("checkout.closeBtn")}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--textMuted)",
              cursor: loading ? "not-allowed" : "pointer",
              padding: 4,
              borderRadius: 6,
            }}
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        <p style={{ margin: "0 0 14px", fontSize: 14, lineHeight: 1.55, color: "var(--textSub)" }}>
          {t("moduleSwap.confirmBody", { module: moduleTitle })}
        </p>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--greenBg)",
            color: "var(--primary)",
            fontSize: 12,
            fontWeight: 600,
            marginBottom: error ? 12 : 18,
          }}
        >
          <Clock size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
          <span>
            {anchorRemainingText
              ? t("moduleSwap.confirmAnchorHint", { remaining: anchorRemainingText })
              : t("moduleSwap.windowRemaining", {
                  remaining: formatRemainingSwapWindow(MODULE_SWAP_WINDOW_MS, i18n.language),
                })}
          </span>
        </div>

        {error && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--redBg)",
              color: "var(--red)",
              fontSize: 12,
              fontWeight: 600,
              marginBottom: 16,
            }}
          >
            <AlertCircle size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              background: "var(--surface)",
              color: "var(--textSub)",
              border: "1px solid var(--border)",
              borderRadius: 9,
              padding: "9px 16px",
              fontSize: 13,
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
              fontFamily: F,
            }}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading}
            style={{
              background: "var(--primary)",
              color: "var(--primaryText)",
              border: "none",
              borderRadius: 9,
              padding: "9px 18px",
              fontSize: 13,
              fontWeight: 600,
              cursor: loading ? "wait" : "pointer",
              fontFamily: F,
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              opacity: loading ? 0.8 : 1,
            }}
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} strokeWidth={1.75} />}
            <span>{loading ? t("moduleSwap.activatingBtn") : t("moduleSwap.confirmBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ManageModulesModal({
  open,
  unlockedModules = [],
  swapStatus = { items: [] },
  maxModules = 1,
  nextBilling = null,
  onDeactivate,
  onUpgrade,
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const [busyModuleId, setBusyModuleId] = useState(null);
  const [error, setError] = useState("");

  if (!open) return null;

  const items = Array.isArray(swapStatus?.items) ? swapStatus.items : [];
  const locale = i18n.language && String(i18n.language).toLowerCase().startsWith("en") ? "en-US" : "pt-BR";
  const nextBillingFormatted = nextBilling && !Number.isNaN(new Date(nextBilling).getTime())
    ? new Date(nextBilling).toLocaleDateString(locale)
    : null;

  const handleDeactivate = async (moduleId) => {
    if (busyModuleId) return;
    setError("");
    setBusyModuleId(moduleId);
    try {
      const res = await onDeactivate?.(moduleId);
      if (res && !res.allowed) {
        setError(res.error || t("moduleSwap.windowExpiredDesc"));
      }
    } catch (err) {
      setError(err?.message || t("moduleSwap.errGeneric"));
    } finally {
      setBusyModuleId(null);
    }
  };

  return (
    <div style={overlayStyle} role="dialog" aria-modal="true">
      <div style={{ ...cardStyle, maxWidth: 540 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: "var(--greenBg)",
                color: "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Layers size={18} strokeWidth={1.75} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--text)" }}>
                {t("moduleSwap.manageTitle")}
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--textSub)" }}>
                {t("moduleSwap.manageSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(busyModuleId)}
            aria-label={t("checkout.closeBtn")}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--textMuted)",
              cursor: busyModuleId ? "not-allowed" : "pointer",
              padding: 4,
              borderRadius: 6,
            }}
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        {error && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--amberBg)",
              color: "var(--amber)",
              fontSize: 12,
              fontWeight: 600,
              marginBottom: 14,
            }}
          >
            <AlertCircle size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {unlockedModules.length === 0 ? (
          <div
            style={{
              padding: 18,
              borderRadius: 12,
              background: "var(--surface)",
              border: "1px solid var(--border)",
              fontSize: 13,
              color: "var(--textSub)",
              marginBottom: 16,
            }}
          >
            {t("moduleSwap.emptyActiveModules")}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 18 }}>
            {items.map((item) => {
              const mod = getModule(item.moduleId);
              const modTitle = t(`moduleData.${item.moduleId}.title`, { defaultValue: mod?.title || item.moduleId });
              const activatedDate = item.activatedAt
                ? new Date(item.activatedAt).toLocaleString(locale, {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : null;
              const isBusy = busyModuleId === item.moduleId;
              const upgradeLabel =
                maxModules === 1 ? t("moduleSwap.upgradeComboOrAllBtn") : t("moduleSwap.upgradeAllAccessBtn");

              return (
                <div
                  key={item.moduleId}
                  style={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: 14,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                    <ModuleIconBadge moduleId={item.moduleId} size={36} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>{modTitle}</div>
                      {activatedDate && (
                        <div style={{ fontSize: 11, color: "var(--textMuted)" }}>
                          {t("moduleSwap.activatedAtLabel", { date: activatedDate })}
                        </div>
                      )}
                    </div>
                    {item.canSwap ? (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--emerald)",
                          background: "var(--emeraldBg)",
                          borderRadius: 999,
                          padding: "3px 9px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Clock size={12} strokeWidth={1.75} />
                        {t("moduleSwap.windowRemaining", {
                          remaining: formatRemainingSwapWindow(item.remainingMs, i18n.language),
                        })}
                      </span>
                    ) : (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--amber)",
                          background: "var(--amberBg)",
                          borderRadius: 999,
                          padding: "3px 9px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Lock size={11} strokeWidth={1.75} />
                        {t("moduleSwap.windowExpiredBadge")}
                      </span>
                    )}
                  </div>

                  {item.canSwap ? (
                    <button
                      type="button"
                      onClick={() => handleDeactivate(item.moduleId)}
                      disabled={Boolean(busyModuleId)}
                      style={{
                        width: "100%",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 7,
                        background: "var(--card)",
                        color: "var(--primary)",
                        border: "1px solid var(--border)",
                        borderRadius: 9,
                        padding: "8px 14px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: busyModuleId ? "wait" : "pointer",
                        fontFamily: F,
                      }}
                    >
                      {isBusy ? <Loader2 size={14} className="animate-spin" /> : <RotateCw size={14} strokeWidth={1.75} />}
                      <span>{isBusy ? t("moduleSwap.deactivatingBtn") : t("moduleSwap.deactivateBtn")}</span>
                    </button>
                  ) : (
                    <div
                      style={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: 9,
                        padding: "10px 12px",
                        fontSize: 12,
                        color: "var(--textSub)",
                        lineHeight: 1.5,
                      }}
                    >
                      <div style={{ marginBottom: onUpgrade ? 10 : 0 }}>
                        {t("moduleSwap.windowExpiredDesc")}
                        {nextBillingFormatted && (
                          <span style={{ display: "block", marginTop: 4, fontWeight: 600, color: "var(--text)" }}>
                            {t("moduleSwap.windowExpiredRenewalDate", { date: nextBillingFormatted })}
                          </span>
                        )}
                      </div>
                      {onUpgrade && (
                        <button
                          type="button"
                          onClick={onUpgrade}
                          style={{
                            width: "100%",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            background: "var(--primary)",
                            color: "var(--primaryText)",
                            border: "none",
                            borderRadius: 8,
                            padding: "8px 14px",
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: "pointer",
                            fontFamily: F,
                          }}
                        >
                          <span>{upgradeLabel}</span>
                          <ArrowUpRight size={14} strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(busyModuleId)}
            style={{
              background: "var(--surface)",
              color: "var(--textSub)",
              border: "1px solid var(--border)",
              borderRadius: 9,
              padding: "8px 16px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: F,
            }}
          >
            {t("checkout.closeBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
