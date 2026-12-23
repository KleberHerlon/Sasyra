import { useState } from "react";
import { Check, Plus, Trash2, Sparkles } from "lucide-react";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

/**
 * Ferramenta interna de trabalho na tela de evolução do fisioterapeuta.
 * REGRA ABSOLUTA: o interruptor, o selo "IA" e a origem dos itens existem
 * apenas aqui na tela interna — nunca são exportados no relatório/PDF/WhatsApp.
 */
export default function GuidedEvolutionPanel({
  plan = null,
  enabled = false,
  onToggle,
  items = [],
  onChangeItems,
  accent = "var(--green)",
}) {
  const [newName, setNewName] = useState("");
  const [newDose, setNewDose] = useState("");

  const hasPlanData = Boolean(
    plan &&
      (plan.currentPhase ||
        plan.goals?.shortTerm?.length ||
        plan.goals?.mediumTerm?.length ||
        plan.goals?.longTerm?.length ||
        items.length > 0)
  );

  const updateItem = (id, patch) => {
    onChangeItems?.(
      items.map((it) => {
        if (it.id !== id) return it;
        const nextOrigin =
          it.origin === "sugerido" &&
          (patch.status === "adaptado" ||
            patch.sets !== undefined ||
            patch.reps !== undefined ||
            patch.load !== undefined ||
            patch.time !== undefined ||
            patch.realizedIntensity !== undefined)
            ? "adaptado"
            : it.origin;
        return { ...it, ...patch, origin: nextOrigin };
      })
    );
  };

  const removeItem = (id) => {
    onChangeItems?.(items.filter((it) => it.id !== id));
  };

  const addManualItem = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onChangeItems?.([
      ...items,
      {
        id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        phase: plan?.currentPhase || "",
        status: "feito",
        reason: "",
        sets: "",
        reps: "",
        load: newDose.trim(),
        time: "",
        targetIntensity: "",
        realizedIntensity: "",
        origin: "manual",
      },
    ]);
    setNewName("");
    setNewDose("");
  };

  return (
    <div style={{ background: "var(--cardAlt)", border: "1px solid var(--border)", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontFamily: F }}>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onToggle?.(e.target.checked)}
            style={{ accentColor: accent }}
          />
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text)" }}>
            Usar sugestão da IA como roteiro
          </span>
          <span style={{ fontSize: 10, color: "var(--textMuted)" }}>(opcional · interno)</span>
        </div>
        {enabled && items.length > 0 && (
          <span style={{ fontSize: 10, fontWeight: 700, color: "var(--textMuted)" }}>
            {items.filter((i) => i.status === "feito" || i.status === "adaptado").length}/{items.length} registrados
          </span>
        )}
      </label>

      {enabled && (
        <div style={{ marginTop: 12, borderTop: "1px solid var(--border)", paddingTop: 10 }}>
          {!hasPlanData ? (
            <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
              Nenhum roteiro estruturado disponível para esta avaliação. Você pode registrar suas condutas manualmente abaixo ou nos campos da sessão.
            </div>
          ) : (
            <>
              {(plan?.currentPhase || plan?.phaseDuration || plan?.sessionFrequency) && (
                <div style={{ fontSize: 11, color: "var(--textSub)", marginBottom: 8, lineHeight: 1.5 }}>
                  {plan.currentPhase && (
                    <div>
                      <strong>Fase atual:</strong> {plan.currentPhase}
                      {plan.phaseDuration ? ` (${plan.phaseDuration})` : ""}
                    </div>
                  )}
                  {(plan.sessionFrequency || plan.sessionDuration) && (
                    <div>
                      <strong>Frequência / Duração:</strong> {[plan.sessionFrequency, plan.sessionDuration].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </div>
              )}

              {[
                ...(plan?.goals?.shortTerm || []).map((g) => ({ label: "Curto prazo", text: g })),
                ...(plan?.goals?.mediumTerm || []).map((g) => ({ label: "Médio prazo", text: g })),
                ...(plan?.goals?.longTerm || []).map((g) => ({ label: "Longo prazo", text: g })),
              ].length > 0 && (
                <div style={{ fontSize: 11, color: "var(--textMuted)", marginBottom: 10 }}>
                  {[
                    ...(plan?.goals?.shortTerm || []).map((g) => `Curto prazo: ${g}`),
                    ...(plan?.goals?.mediumTerm || []).map((g) => `Médio prazo: ${g}`),
                    ...(plan?.goals?.longTerm || []).map((g) => `Longo prazo: ${g}`),
                  ].join(" · ")}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {items.map((item) => {
                  const fromAi = item.origin === "sugerido" || item.origin === "adaptado";
                  return (
                    <div
                      key={item.id}
                      style={{
                        background: "var(--surface)",
                        border: fromAi ? "1px solid rgba(34, 197, 94, 0.35)" : "1px solid var(--border)",
                        borderRadius: 10,
                        padding: "10px 12px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text)", lineHeight: 1.4, flex: 1 }}>
                          {fromAi && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                                fontSize: 9,
                                fontWeight: 800,
                                color: "#15803D",
                                background: "rgba(34, 197, 94, 0.14)",
                                border: "1px solid rgba(34, 197, 94, 0.35)",
                                borderRadius: 4,
                                padding: "1px 5px",
                                marginRight: 6,
                                verticalAlign: "middle",
                              }}
                            >
                              <Sparkles size={9} /> IA
                            </span>
                          )}
                          {item.name}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label="Remover item do roteiro"
                          style={{ background: "transparent", border: "none", color: "var(--textMuted)", cursor: "pointer", padding: 2 }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {[
                          { id: "feito", label: "Feito" },
                          { id: "adaptado", label: "Adaptado" },
                          { id: "nao_feito", label: "Não feito" },
                        ].map((opt) => {
                          const active = item.status === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateItem(item.id, { status: active ? "pendente" : opt.id })}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "4px 9px",
                                borderRadius: 6,
                                cursor: "pointer",
                                fontFamily: F,
                                border: `1px solid ${active ? accent : "var(--border)"}`,
                                background: active ? "var(--greenBg)" : "var(--card)",
                                color: active ? "var(--text)" : "var(--textMuted)",
                              }}
                            >
                              {active && <Check size={11} />}
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {(item.status === "adaptado" || item.status === "nao_feito") && (
                        <input
                          type="text"
                          value={item.reason || ""}
                          onChange={(e) => updateItem(item.id, { reason: e.target.value })}
                          placeholder={item.status === "adaptado" ? "Motivo da adaptação (opcional)" : "Motivo de não realizado (opcional)"}
                          style={{
                            width: "100%",
                            boxSizing: "border-box",
                            marginTop: 8,
                            background: "var(--card)",
                            border: "1px solid var(--border)",
                            borderRadius: 6,
                            padding: "6px 9px",
                            fontSize: 11,
                            color: "var(--text)",
                            fontFamily: F,
                          }}
                        />
                      )}

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(82px, 1fr))", gap: 6, marginTop: 8 }}>
                        {[
                          { k: "sets", p: "Séries" },
                          { k: "reps", p: "Repetições" },
                          { k: "load", p: "Carga" },
                          { k: "time", p: "Tempo" },
                          { k: "realizedIntensity", p: item.targetIntensity ? `Alvo: ${item.targetIntensity}` : "Borg/Intens." },
                        ].map(({ k, p }) => (
                          <input
                            key={k}
                            type="text"
                            value={item[k] || ""}
                            onChange={(e) => updateItem(item.id, { [k]: e.target.value })}
                            placeholder={p}
                            aria-label={`${item.name} - ${p}`}
                            style={{
                              width: "100%",
                              boxSizing: "border-box",
                              background: "var(--card)",
                              border: "1px solid var(--border)",
                              borderRadius: 6,
                              padding: "5px 7px",
                              fontSize: 11,
                              color: "var(--text)",
                              fontFamily: F,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Adicionar conduta própria..."
              style={{
                flex: "1 1 200px",
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "7px 10px",
                fontSize: 12,
                color: "var(--text)",
                fontFamily: F,
              }}
            />
            <input
              type="text"
              value={newDose}
              onChange={(e) => setNewDose(e.target.value)}
              placeholder="Dose/carga (opcional)"
              style={{
                flex: "0 1 140px",
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "7px 10px",
                fontSize: 12,
                color: "var(--text)",
                fontFamily: F,
              }}
            />
            <button
              type="button"
              onClick={addManualItem}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "7px 12px",
                fontSize: 12,
                fontWeight: 700,
                color: "var(--text)",
                cursor: "pointer",
                fontFamily: F,
              }}
            >
              <Plus size={13} /> Adicionar conduta
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
