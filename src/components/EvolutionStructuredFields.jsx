import { useState, useEffect } from "react";
import { AudioField } from "../components";
import BorgSelect from "./BorgSelect";
import { buildModuleReassessmentSummary } from "../core/evolution/reassessmentDelta";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";
const inp = {
  width: "100%",
  boxSizing: "border-box",
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--text)",
  fontSize: 12,
  padding: "7px 10px",
  outline: "none",
  fontFamily: F,
};
const lbl = {
  display: "block",
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: "var(--textMuted)",
  marginBottom: 4,
};

/**
 * Bloco progressivo reutilizável de Campos da Sessão + Reavaliação com Delta.
 * Padrão único para Ortopedia, Neurofuncional, Cardiorrespiratória e módulos futuros.
 */
export default function EvolutionStructuredFields({
  moduleId = "ortopedica",
  value = {},
  onChange,
  baselineAssessment = null,
  previousLog = null,
  currentLogSnapshot = {},
}) {
  const hasSavedData = Boolean(
    value &&
      (value.exercicio || value.series || value.repeticoes || value.carga || value.tempo ||
        value.dorDurante || value.borgAlvo || value.borgRealizado || value.progressaoRegressao || value.adesaoDomiciliar ||
        value.funcaoAvd || value.sono || value.educacaoIntercorrencias || value.proximosPassos ||
        value.faseAtual || value.frequenciaDuracaoPresenca || value.manualTecnicaGrauDose ||
        value.eletroTermoParametros || value.programaDomiciliarDetalhado ||
        value.criteriosAvancoAltaEncaminhamento || value.redFlagsItemizados ||
        value.proximaReavaliacao || (value.reassessment && Object.values(value.reassessment).some(Boolean)))
  );
  const [expanded, setExpanded] = useState(hasSavedData);
  useEffect(() => {
    if (hasSavedData) setExpanded(true);
  }, [hasSavedData]);
  const s = value || {};
  const r = s.reassessment || {};

  const patch = (updates) => onChange?.({ ...s, ...updates });
  const patchR = (updates) => patch({ reassessment: { ...r, ...updates } });

  const deltas = buildModuleReassessmentSummary(
    moduleId,
    { ...currentLogSnapshot, reassessment: r },
    baselineAssessment,
    previousLog
  );

  const mod = String(moduleId || "ortopedica").toLowerCase();
  const isNeuro = mod.includes("neuro");
  const isCardio = mod.includes("cardio");

  return (
    <div style={{ background: "var(--cardAlt)", border: "1px solid var(--border)", borderRadius: 12, marginTop: 10, marginBottom: 10, fontFamily: F }}>
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        style={{
          width: "100%",
          background: "transparent",
          border: "none",
          padding: "11px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          cursor: "pointer",
          textAlign: "left",
          fontFamily: F,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, color: "var(--textMuted)", transform: expanded ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>▸</span>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text)" }}>
            Campos da Sessão &amp; Reavaliação com Delta (Opcional)
          </span>
        </div>
        <span style={{ fontSize: 10, fontWeight: 700, color: deltas.length > 0 ? "var(--green)" : "var(--textMuted)" }}>
          {deltas.length > 0 ? `${deltas.length} comparativo(s)` : "Recolhido"}
        </span>
      </button>

      {expanded && (
        <div style={{ padding: "0 14px 14px", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Dose & Execução da Sessão */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, marginTop: 10 }}>
            <div><span style={lbl}>Exercício / Intervenção</span><input style={inp} value={s.exercicio || ""} onChange={(e) => patch({ exercicio: e.target.value })} placeholder="Ex: Elevação escapular" /></div>
            <div><span style={lbl}>Séries</span><input style={inp} value={s.series || ""} onChange={(e) => patch({ series: e.target.value })} placeholder="Ex: 3" /></div>
            <div><span style={lbl}>Repetições</span><input style={inp} value={s.repeticoes || ""} onChange={(e) => patch({ repeticoes: e.target.value })} placeholder="Ex: 12" /></div>
            <div><span style={lbl}>Carga</span><input style={inp} value={s.carga || ""} onChange={(e) => patch({ carga: e.target.value })} placeholder="Ex: 2 kg / faixa média" /></div>
            <div><span style={lbl}>Tempo</span><input style={inp} value={s.tempo || ""} onChange={(e) => patch({ tempo: e.target.value })} placeholder="Ex: 20 min" /></div>
            <div><span style={lbl}>Borg Alvo</span><BorgSelect label="Borg Alvo" value={s.borgAlvo || ""} onChange={(v) => patch({ borgAlvo: v })} placeholder="Selecionar Borg alvo…" /></div>
            <div><span style={lbl}>Borg Realizado</span><BorgSelect label="Borg Realizado" value={s.borgRealizado || ""} onChange={(v) => patch({ borgRealizado: v })} placeholder="Selecionar Borg realizado…" /></div>
            <div><span style={lbl}>Dor durante a sessão/exercício</span><input style={inp} value={s.dorDurante ?? ""} onChange={(e) => patch({ dorDurante: e.target.value })} placeholder="Ex: 3/10" /></div>
            <div><span style={lbl}>Progressão / Regressão</span><input style={inp} value={s.progressaoRegressao || ""} onChange={(e) => patch({ progressaoRegressao: e.target.value })} placeholder="Ex: Progrediu carga" /></div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
            <div>
              <span style={lbl}>Adesão domiciliar</span>
              <select style={inp} value={s.adesaoDomiciliar || ""} onChange={(e) => patch({ adesaoDomiciliar: e.target.value })}>
                <option value="">Selecionar…</option>
                <option value="Integral">Integral</option>
                <option value="Parcial">Parcial</option>
                <option value="Baixa / Não realizou">Baixa / Não realizou</option>
              </select>
            </div>
            <div><span style={lbl}>Função / AVD / Trabalho</span><input style={inp} value={s.funcaoAvd || ""} onChange={(e) => patch({ funcaoAvd: e.target.value })} placeholder="Ex: Alcança prateleira sem dor" /></div>
            <div><span style={lbl}>Sono (quando relevante)</span><input style={inp} value={s.sono || ""} onChange={(e) => patch({ sono: e.target.value })} placeholder="Ex: Sem despertar noturno" /></div>
            <div><span style={lbl}>Próx. Reavaliação (data/condição)</span><input style={inp} value={s.proximaReavaliacao || ""} onChange={(e) => patch({ proximaReavaliacao: e.target.value })} placeholder="Ex: 15 dias ou NPRS ≤ 3" /></div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
            <div><span style={lbl}>Fase atual</span><input style={inp} value={s.faseAtual || ""} onChange={(e) => patch({ faseAtual: e.target.value })} placeholder="Ex: Fase 1 — Controle de dor" /></div>
            <div><span style={lbl}>Frequência / Duração / Presença</span><input style={inp} value={s.frequenciaDuracaoPresenca || ""} onChange={(e) => patch({ frequenciaDuracaoPresenca: e.target.value })} placeholder="Ex: 2x/sem · 50 min · Presente" /></div>
            <div><span style={lbl}>Terapia Manual (técnica/grau/dose)</span><input style={inp} value={s.manualTecnicaGrauDose || ""} onChange={(e) => patch({ manualTecnicaGrauDose: e.target.value })} placeholder="Ex: Maitland grau II · 3x30s" /></div>
            <div><span style={lbl}>Eletro / Termoterapia (parâmetros)</span><input style={inp} value={s.eletroTermoParametros || ""} onChange={(e) => patch({ eletroTermoParametros: e.target.value })} placeholder="Ex: TENS 100 Hz · 200 µs · 20 min" /></div>
            <div><span style={lbl}>Programa domiciliar (freq./dose)</span><input style={inp} value={s.programaDomiciliarDetalhado || ""} onChange={(e) => patch({ programaDomiciliarDetalhado: e.target.value })} placeholder="Ex: Pendular 2x/dia · 2x15" /></div>
            <div><span style={lbl}>Critérios (avanço / alta / encam.)</span><input style={inp} value={s.criteriosAvancoAltaEncaminhamento || ""} onChange={(e) => patch({ criteriosAvancoAltaEncaminhamento: e.target.value })} placeholder="Ex: EVA ≤ 3 e elevação ≥ 140°" /></div>
            <div><span style={lbl}>Red flags itemizados</span><input style={inp} value={s.redFlagsItemizados || ""} onChange={(e) => patch({ redFlagsItemizados: e.target.value })} placeholder="Ex: Sem perda súbita de força / febre" /></div>
          </div>

          {/* Reavaliação específica do módulo */}
          <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: "var(--green)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
              Reavaliação Estruturada ({isNeuro ? "Neurofuncional" : isCardio ? "Cardiorrespiratória" : "Ortopedia / Funcional"})
            </div>
            {isNeuro && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 8 }}>
                <div><span style={lbl}>Marco funcional</span><input style={inp} value={r.marcoFuncional || ""} onChange={(e) => patchR({ marcoFuncional: e.target.value })} placeholder="Ex: Ortostatismo sem apoio" /></div>
                <div><span style={lbl}>Tônus / Ashworth (0–4)</span><input style={inp} value={r.ashworth || ""} onChange={(e) => patchR({ ashworth: e.target.value })} placeholder="Ex: 1+" /></div>
                <div><span style={lbl}>Equilíbrio (Berg 0–56)</span><input style={inp} value={r.berg || ""} onChange={(e) => patchR({ berg: e.target.value })} placeholder="Ex: 46" /></div>
                <div><span style={lbl}>Barthel / AVD (0–100)</span><input style={inp} value={r.barthel || ""} onChange={(e) => patchR({ barthel: e.target.value })} placeholder="Ex: 80" /></div>
                <div><span style={lbl}>Marcha</span><input style={inp} value={r.marchaStatus || ""} onChange={(e) => patchR({ marchaStatus: e.target.value })} placeholder="Ex: Supervisionada" /></div>
                <div><span style={lbl}>Distância (m)</span><input style={inp} value={r.marchaDistancia || ""} onChange={(e) => patchR({ marchaDistancia: e.target.value })} placeholder="Ex: 80" /></div>
                <div><span style={lbl}>Auxílio / Órtese</span><input style={inp} value={r.marchaAuxilio || ""} onChange={(e) => patchR({ marchaAuxilio: e.target.value })} placeholder="Ex: Bengala 1 ponto" /></div>
                <div><span style={lbl}>Força / Controle motor</span><input style={inp} value={r.controleMotor || ""} onChange={(e) => patchR({ controleMotor: e.target.value })} placeholder="Ex: Dissociação pélvica" /></div>
                <div><span style={lbl}>Cognição / Comunicação</span><input style={inp} value={r.cognicaoComunicacao || ""} onChange={(e) => patchR({ cognicaoComunicacao: e.target.value })} placeholder="Ex: Compreende comandos" /></div>
                <div><span style={lbl}>Quedas no período</span><input style={inp} value={r.quedas ?? ""} onChange={(e) => patchR({ quedas: e.target.value })} placeholder="Ex: 0" /></div>
                <div><span style={lbl}>Red flags Neuro</span><input style={inp} value={r.neuroRedFlags || ""} onChange={(e) => patchR({ neuroRedFlags: e.target.value })} placeholder="Ex: Sem novo déficit" /></div>
              </div>
            )}
            {isCardio && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
                <div><span style={lbl}>Dispneia (0–10)</span><input style={inp} value={r.dispneia || ""} onChange={(e) => patchR({ dispneia: e.target.value })} placeholder="Ex: 2" /></div>
                <div><span style={lbl}>Borg</span><BorgSelect label="Borg (Reavaliação)" value={r.borg || ""} onChange={(v) => patchR({ borg: v })} placeholder="Selecionar Borg…" /></div>
                <div><span style={lbl}>mMRC (0–4)</span><input style={inp} value={r.mmrc || ""} onChange={(e) => patchR({ mmrc: e.target.value })} placeholder="Ex: 1" /></div>
                <div><span style={lbl}>NYHA (1–4)</span><input style={inp} value={r.nyha || ""} onChange={(e) => patchR({ nyha: e.target.value })} placeholder="Ex: 2" /></div>
                <div><span style={lbl}>SpO₂ (%)</span><input style={inp} value={r.spo2 || ""} onChange={(e) => patchR({ spo2: e.target.value })} placeholder="Ex: 96" /></div>
                <div><span style={lbl}>PA (mmHg)</span><input style={inp} value={r.pa || ""} onChange={(e) => patchR({ pa: e.target.value })} placeholder="Ex: 120/80" /></div>
                <div><span style={lbl}>FC (bpm)</span><input style={inp} value={r.fc || ""} onChange={(e) => patchR({ fc: e.target.value })} placeholder="Ex: 78" /></div>
                <div><span style={lbl}>FR (irpm)</span><input style={inp} value={r.fr || ""} onChange={(e) => patchR({ fr: e.target.value })} placeholder="Ex: 16" /></div>
                <div><span style={lbl}>TC6M (m)</span><input style={inp} value={r.tc6m || ""} onChange={(e) => patchR({ tc6m: e.target.value })} placeholder="Ex: 460" /></div>
                <div><span style={lbl}>MLHFQ (0–105)</span><input style={inp} value={r.mlhfq || ""} onChange={(e) => patchR({ mlhfq: e.target.value })} placeholder="Ex: 28" /></div>
                <div><span style={lbl}>BODE (0–10)</span><input style={inp} value={r.bode || ""} onChange={(e) => patchR({ bode: e.target.value })} placeholder="Ex: 3" /></div>
              </div>
            )}
            {!isNeuro && !isCardio && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                <div><span style={lbl}>ASES (%)</span><input style={inp} value={r.ases || ""} onChange={(e) => patchR({ ases: e.target.value })} placeholder="Ex: 62" /></div>
                <div><span style={lbl}>ADM relevante</span><input style={inp} value={r.admResumo || ""} onChange={(e) => patchR({ admResumo: e.target.value })} placeholder="Ex: Flexão 145°" /></div>
                <div><span style={lbl}>Força relevante</span><input style={inp} value={r.forcaResumo || ""} onChange={(e) => patchR({ forcaResumo: e.target.value })} placeholder="Ex: RE 4/5" /></div>
                <div><span style={lbl}>Função</span><input style={inp} value={r.funcao || ""} onChange={(e) => patchR({ funcao: e.target.value })} placeholder="Ex: Sem dor noturna" /></div>
                <div><span style={lbl}>Testes relevantes</span><input style={inp} value={r.testesResumo || ""} onChange={(e) => patchR({ testesResumo: e.target.value })} placeholder="Ex: Neer negativo" /></div>
              </div>
            )}

            {deltas.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
                {deltas.map((d) => (
                  <span
                    key={d.label}
                    style={{
                      fontSize: 10.5,
                      padding: "3px 8px",
                      borderRadius: 6,
                      background: "var(--cardAlt)",
                      border: "1px solid var(--border)",
                      color: d.status === "melhora" ? "var(--green)" : d.status === "piora" ? "var(--red)" : "var(--textSub)",
                      fontWeight: 600,
                    }}
                  >
                    {d.label}: {d.value}
                    {d.deltaVsBaseline ? ` (Δ basal: ${d.deltaVsBaseline})` : ""}
                    {d.deltaVsPrevious ? ` · (Δ ant.: ${d.deltaVsPrevious})` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Últimos campos de texto com ditado por voz (AudioField) */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            <div>
              <span style={lbl}>Educação / Orientações e Intercorrências / Red Flags</span>
              <AudioField
                value={s.educacaoIntercorrencias || ""}
                rows={2}
                onChange={(v) => patch({ educacaoIntercorrencias: typeof v === "function" ? v(s.educacaoIntercorrencias || "") : v })}
                placeholder="Orientações domiciliares, intercorrências/red flags e conduta adotada..."
              />
            </div>
            <div>
              <span style={lbl}>Próximos passos e critérios</span>
              <AudioField
                value={s.proximosPassos || ""}
                rows={2}
                onChange={(v) => patch({ proximosPassos: typeof v === "function" ? v(s.proximosPassos || "") : v })}
                placeholder="Próximos passos, critérios atingidos ou pendentes para avanço/alta..."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
