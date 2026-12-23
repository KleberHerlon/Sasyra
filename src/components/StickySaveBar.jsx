import { useState, useEffect, useCallback } from "react";
import { AlertTriangle, CheckCircle2, Lock, Save, X } from "lucide-react";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

/**
 * Barra fixa/sticky de salvamento no rodapé para telas longas de Avaliação e Evolução.
 * Chama exatamente a mesma função `onSave` do botão superior (sem duplicar lógica).
 */
export function StickySaveBar({
  onSave,
  onCancel = null,
  saving = false,
  disabled = false,
  readOnly = false,
  hasUnsavedChanges = false,
  saveLabel = "Salvar avaliação",
  cancelLabel = "Cancelar",
  readOnlyLabel = "Somente leitura",
  accentColor = "var(--primary)",
}) {
  const isBlocked = Boolean(readOnly);
  const isDisabled = Boolean(saving || disabled || isBlocked);

  return (
    <div
      className="no-print"
      data-testid="sticky-save-bar"
      style={{
        position: "sticky",
        bottom: 0,
        zIndex: 45,
        marginTop: 18,
        background: "var(--surface)",
        borderTop: `1.5px solid ${isBlocked ? "var(--red)" : (hasUnsavedChanges ? "var(--amber)" : "var(--border)")}`,
        borderRadius: "12px 12px 0 0",
        boxShadow: "0 -6px 20px rgba(15, 23, 42, 0.08)",
        padding: "10px 14px calc(10px + env(safe-area-inset-bottom, 0px))",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        flexWrap: "wrap",
        fontFamily: F,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 160, flex: "1 1 auto" }}>
        {isBlocked ? (
          <>
            <Lock size={14} strokeWidth={2} style={{ color: "var(--red)", flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--red)" }}>
              Modo somente leitura — salvamento bloqueado
            </span>
          </>
        ) : hasUnsavedChanges ? (
          <>
            <span
              aria-hidden="true"
              style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--amber)", flexShrink: 0 }}
            />
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--amber)" }}>
              Alterações não salvas
            </span>
          </>
        ) : (
          <>
            <CheckCircle2 size={14} strokeWidth={2} style={{ color: "var(--green)", flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--textMuted)" }}>
              Sem alterações pendentes
            </span>
          </>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {typeof onCancel === "function" && (
          <button
            type="button"
            onClick={onCancel}
            style={{
              background: "transparent",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "9px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              color: "var(--textMuted)",
              cursor: "pointer",
              fontFamily: F,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <X size={14} strokeWidth={1.75} /> {cancelLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onSave}
          disabled={isDisabled}
          title={isBlocked ? "Modo somente leitura — consulta e exportação liberadas" : undefined}
          style={{
            background: accentColor,
            color: "#fff",
            border: "none",
            borderRadius: 8,
            padding: "9px 18px",
            fontSize: 13,
            fontWeight: 700,
            cursor: saving ? "wait" : (isDisabled ? "not-allowed" : "pointer"),
            opacity: isDisabled ? 0.5 : 1,
            fontFamily: F,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            minHeight: 38,
          }}
        >
          <Save size={14} strokeWidth={1.75} />
          {saving ? "Salvando..." : (isBlocked ? readOnlyLabel : saveLabel)}
        </button>
      </div>
    </div>
  );
}

/**
 * Modal de confirmação quando o usuário tenta sair/trocar aba ou paciente com alterações não salvas.
 */
export function UnsavedChangesModal({
  open,
  onSaveAndLeave,
  onDiscardAndLeave,
  onContinueEditing,
  saving = false,
  readOnly = false,
}) {
  if (!open) return null;
  return (
    <div
      className="no-print"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(15, 23, 42, 0.55)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        fontFamily: F,
      }}
      onClick={onContinueEditing}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--surface)",
          border: "1px solid var(--amber)",
          borderRadius: 16,
          padding: "22px 24px",
          maxWidth: 440,
          width: "100%",
          boxShadow: "var(--shadow-hover)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "var(--amberBg)", color: "var(--amber)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <AlertTriangle size={20} strokeWidth={1.8} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "var(--text)" }}>
            Alterações não salvas
          </div>
        </div>
        <p style={{ fontSize: 13, color: "var(--textSub)", lineHeight: 1.55, margin: "0 0 18px" }}>
          Existem alterações pendentes nesta tela. Deseja salvar antes de sair ou descartar as alterações?
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onContinueEditing}
            style={{
              background: "transparent",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "9px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              color: "var(--text)",
              cursor: "pointer",
              fontFamily: F,
            }}
          >
            Continuar editando
          </button>
          <button
            type="button"
            onClick={onDiscardAndLeave}
            style={{
              background: "var(--redBg)",
              border: "1px solid var(--red)",
              borderRadius: 8,
              padding: "9px 14px",
              fontSize: 12.5,
              fontWeight: 700,
              color: "var(--red)",
              cursor: "pointer",
              fontFamily: F,
            }}
          >
            Descartar
          </button>
          {!readOnly && typeof onSaveAndLeave === "function" && (
            <button
              type="button"
              disabled={saving}
              onClick={onSaveAndLeave}
              style={{
                background: "var(--primary)",
                border: "none",
                borderRadius: 8,
                padding: "9px 16px",
                fontSize: 12.5,
                fontWeight: 700,
                color: "#fff",
                cursor: saving ? "wait" : "pointer",
                opacity: saving ? 0.65 : 1,
                fontFamily: F,
              }}
            >
              {saving ? "Salvando..." : "Salvar e sair"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Hook compartilhado de proteção contra perda de alterações não salvas.
 */
export function useUnsavedChangesGuard({ isDirty, readOnly = false }) {
  const [pendingAction, setPendingAction] = useState(null);

  useEffect(() => {
    if (!isDirty || readOnly || typeof window === "undefined") return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, readOnly]);

  const guardNavigation = useCallback(
    (action) => {
      if (typeof action !== "function") return;
      if (isDirty && !readOnly) {
        setPendingAction(() => action);
        return;
      }
      action();
    },
    [isDirty, readOnly]
  );

  const confirmDiscard = useCallback((clearDirty) => {
    const fn = pendingAction;
    setPendingAction(null);
    clearDirty?.();
    fn?.();
  }, [pendingAction]);

  const confirmSaveAndLeave = useCallback(async (saveFn, clearDirty) => {
    const ok = await saveFn?.();
    if (ok === false) return;
    const fn = pendingAction;
    setPendingAction(null);
    clearDirty?.();
    fn?.();
  }, [pendingAction]);

  const cancelNavigation = useCallback(() => {
    setPendingAction(null);
  }, []);

  return {
    modalOpen: Boolean(pendingAction),
    guardNavigation,
    confirmDiscard,
    confirmSaveAndLeave,
    cancelNavigation,
  };
}
