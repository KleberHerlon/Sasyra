import { useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Bot,
  Calendar,
  Check,
  Clock,
  ClipboardList,
  Flag,
  FolderOpen,
  Layers,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  Printer,
  Send,
  Stethoscope,
} from "lucide-react";
import { useMediaQuery } from "../components";
import { getUnifiedPatientRecord, extractClinicalSnapshot, formatSnapshotForPrompt } from "../core/ehr/centralRecord";
import { useClinicalAI } from "../core/ai/useClinicalAI";
import { buildIntegratedMultispecialtyReportHTML, buildReferralSummary, formatDateBR } from "../core/reports/reportSanitizer";
import SasyraLogo from "../components/SasyraLogo";
import { ModuleIconBadge } from "../components/ClinicalIcon";
import WhatsAppShareModal from "../components/WhatsAppShareModal";
import ClinicalAiFormattedText from "../components/ClinicalAiFormattedText";

const C = {
  bg: "var(--bg)", surface: "var(--surface)", card: "var(--card)", border: "var(--border)",
  green: "var(--green)", greenBg: "var(--greenBg)",
  amber: "var(--amber)", amberBg: "var(--amberBg)",
  red: "var(--red)", redBg: "var(--redBg)",
  blue: "var(--blue)", purple: "var(--purple)",
  text: "var(--text)", textSub: "var(--textSub)", textMuted: "var(--textMuted)", textDim: "var(--textDim)",
  primary: "var(--primary)", primaryText: "var(--primaryText)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

function cardStyle(extra) {
  return { background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "18px 20px", marginBottom: 14, boxShadow: "var(--shadow-card)", ...extra };
}
function ghostBtn(extra) {
  return { background: C.surface, color: C.textSub, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 6, ...extra };
}
function primaryBtn(extra) {
  return { background: C.primary, color: C.primaryText, border: "none", borderRadius: 8, padding: "10px 18px", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 6, ...extra };
}

export default function GlobalDashboard({ patient, onBack, canExportFullReport = true, onPaywallExport }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const pid = patient?.id || patient?.nome;
  const [sortBy, setSortBy] = useState("recent");
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [waReferralOpen, setWaReferralOpen] = useState(false);

  const unifiedRecord = useMemo(() => {
    if (!pid) return null;
    return getUnifiedPatientRecord(patient);
  }, [pid, patient]);

  const modules = unifiedRecord?.specialties || [];

  const { aiRes, loading: aiLoading, runAI } = useClinicalAI({
    moduleId: "multiespecialidade",
    specialty: "multiespecialidade",
    patientId: pid,
    patientName: patient?.nome,
  });

  const sorted = useMemo(() => {
    if (sortBy === "eva") return [...modules].sort((a, b) => (b.evaMov ?? -1) - (a.evaMov ?? -1));
    if (sortBy === "sessions") return [...modules].sort((a, b) => b.logs.length - a.logs.length);
    return modules;
  }, [modules, sortBy]);

  const aggregates = unifiedRecord?.metrics || {
    totalModules: 0,
    totalSessions: 0,
    totalRedFlags: 0,
    avgEvaMov: null,
  };

  const handleIntegratedAI = async () => {
    if (!unifiedRecord) return;
    const snapshot = extractClinicalSnapshot(unifiedRecord, "multiespecialidade");
    const promptText = formatSnapshotForPrompt(snapshot);
    await runAI(promptText);
  };

  const handleExportIntegrated = () => {
    if (!canExportFullReport && typeof onPaywallExport === "function") {
      onPaywallExport();
      return;
    }
    if (!unifiedRecord) return;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(buildIntegratedMultispecialtyReportHTML(unifiedRecord));
    w.document.close();
    setTimeout(() => w.print(), 500);
  };

  const handleCopyReferral = () => {
    if (!unifiedRecord) return;
    const text = buildReferralSummary(unifiedRecord);
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedReferral(true);
      setTimeout(() => setCopiedReferral(false), 2000);
    });
  };

  if (!pid) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: C.textSub, fontFamily: F }}> Nenhum paciente selecionado.
      </div>
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text, padding: isMobile ? 14 : 24 }}>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button onClick={onBack} style={ghostBtn({ fontSize: 12 })}>
              <ArrowLeft size={14} strokeWidth={1.75} /> Voltar
            </button>
            <SasyraLogo size="sm" showSubtitle={false} />
            <div style={{ width: 36, height: 36, background: C.greenBg, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: C.green }}> {patient.nome?.[0]?.toUpperCase()}
            </div>
            <div>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{patient.nome}</span> {patient.dataNasc && <span style={{ fontSize: 12, color: C.textMuted, marginLeft: 10 }}>Nasc: {patient.dataNasc}</span>}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}> {[
              { id: "recent", label: "Recente", Icon: Calendar },
              { id: "eva", label: "Dor", Icon: Activity },
              { id: "sessions", label: "Sessões", Icon: ClipboardList },
            ].map(({ id, label, Icon }) => (
              <button key={id} onClick={() => setSortBy(id)}
                style={{
                  background: sortBy === id ? C.greenBg : C.surface,
                  border: `1px solid ${sortBy === id ? C.primary : C.border}`,
                  borderRadius: 8, padding: "6px 12px", fontSize: 11,
                  fontWeight: sortBy === id ? 600 : 500, color: sortBy === id ? C.green : C.textMuted,
                  cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 5,
                }}>
                <Icon size={13} strokeWidth={1.75} /> {label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)", gap: 12, marginBottom: 20 }}> {[
            { Icon: Layers, label: "Especialidades ativas", value: `${aggregates.totalModules}`, color: C.green },
            { Icon: Calendar, label: "Total de sessões", value: aggregates.totalSessions, color: C.blue },
            { Icon: Flag, label: "Red flags ativas", value: aggregates.totalRedFlags, color: aggregates.totalRedFlags > 0 ? C.red : C.textMuted },
            { Icon: Activity, label: "Média de dor (EVA)", value: aggregates.avgEvaMov ?? "—", color: aggregates.avgEvaMov > 5 ? C.red : aggregates.avgEvaMov > 3 ? C.amber : C.green },
          ].map(({ Icon, label, value, color }) => (
            <div key={label} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 16px", textAlign: "center", boxShadow: "var(--shadow-card)" }}>
              <div style={{ display: "inline-flex", color, marginBottom: 6 }}><Icon size={18} strokeWidth={1.75} /></div>
              <div style={{ fontSize: 10, color: C.textMuted, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color, lineHeight: 1.2 }}>{value}</div>
            </div>
          ))}
        </div> {unifiedRecord?.conditions?.length > 0 && (
          <div style={cardStyle()}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: C.green, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
              <Stethoscope size={14} strokeWidth={1.75} /> Condições &amp; Comorbidades no Prontuário Central ({unifiedRecord.conditions.length})
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}> {unifiedRecord.conditions.map((cond, idx) => (
                <span key={`${cond.label}-${idx}`} style={{ fontSize: 11, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "4px 10px", color: C.textSub }}>
                  <strong style={{ color: C.text }}>{cond.label}</strong><span style={{ color: C.textMuted }}>· {cond.sourceTitle}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}> {modules.length === 0 ? "Nenhum dado encontrado para este paciente" : `${modules.length} especialidade(s) com histórico preservado`}
        </div> {sorted.length === 0 && (
          <div style={{ ...cardStyle({ textAlign: "center", padding: "40px 24px" }) }}>
            <div style={{ display: "inline-flex", color: C.textMuted, marginBottom: 10 }}><FolderOpen size={30} strokeWidth={1.5} /></div>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.textSub, marginBottom: 6 }}>Nenhum dado encontrado</div>
            <div style={{ fontSize: 12, color: C.textMuted }}>Este paciente ainda não possui registros em nenhum módulo.</div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,1fr)", gap: 12 }}> {sorted.map(mod => (
            <div key={mod.moduleId} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "16px 18px", borderLeft: `3px solid ${mod.color}`, boxShadow: "var(--shadow-card)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                <ModuleIconBadge moduleId={mod.moduleId} size={36} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{mod.title}</div> {mod.lastUpdated &&                   <div style={{ fontSize: 11, color: C.textMuted, marginTop: 1 }}>Atualizado: {formatDateBR(mod.lastUpdated)}</div>}
                </div>
                <div style={{ fontSize: 11, color: C.textSub, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 6, padding: "3px 8px", fontWeight: 600 }}> {mod.logs.length} sessão(ões)
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 10 }}>
                <div style={{ textAlign: "center", background: C.cardAlt, borderRadius: 8, padding: "8px 6px" }}>
                  <div style={{ fontSize: 9, color: C.textMuted, fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>EVA Mov.</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: mod.evaMov != null ? (mod.evaMov > 5 ? C.red : mod.evaMov > 3 ? C.amber : C.green) : C.textDim }}>{mod.evaMov != null ? mod.evaMov : "—"}</div>
                </div>
                <div style={{ textAlign: "center", background: C.cardAlt, borderRadius: 8, padding: "8px 6px" }}>
                  <div style={{ fontSize: 9, color: C.textMuted, fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>EVA Rep.</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: mod.evaRep != null ? (mod.evaRep > 5 ? C.red : mod.evaRep > 3 ? C.amber : C.green) : C.textDim }}>{mod.evaRep != null ? mod.evaRep : "—"}</div>
                </div>
                <div style={{ textAlign: "center", background: C.cardAlt, borderRadius: 8, padding: "8px 6px" }}>
                  <div style={{ fontSize: 9, color: C.textMuted, fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>Red Flags</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: mod.redFlags.length > 0 ? C.red : C.textDim }}>{mod.redFlags.length}</div>
                </div>
              </div> {mod.assessment && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}> {mod.assessment.queixa && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, background: C.greenBg, color: C.green, borderRadius: 6, padding: "3px 8px", fontWeight: 600 }}>
                      <Stethoscope size={11} strokeWidth={1.75} /> {String(mod.assessment.queixa).slice(0, 50)}{String(mod.assessment.queixa).length > 50 ? "…" : ""}
                    </span>
                  )}
                  {mod.pain?.localDor?.length > 0 && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, color: C.blue, background: C.blueBg, borderRadius: 6, padding: "3px 8px" }}>
                      <MapPin size={11} strokeWidth={1.75} /> {mod.pain.localDor.slice(0, 3).join(", ")}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div> {modules.length >= 1 && (
          <div style={{ ...cardStyle({ marginTop: 18 }) }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: C.green, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                <Link2 size={14} strokeWidth={1.75} /> Análise Integrada Multiespecialidade
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button onClick={handleExportIntegrated} style={ghostBtn({ padding: "8px 12px", fontSize: 11 })}> {canExportFullReport ? <><Printer size={13} strokeWidth={1.75} /> Exportar Integrado</> : <><Lock size={13} strokeWidth={1.75} /> Exportar (Planos)</>}
                </button>
                <button onClick={handleCopyReferral} style={ghostBtn({ padding: "8px 12px", fontSize: 11 })}> {copiedReferral ? <><Check size={13} strokeWidth={2} /> Resumo Copiado</> : <><Send size={13} strokeWidth={1.75} /> Copiar Encaminhamento</>}
                </button>
                <button
                  type="button"
                  onClick={() => setWaReferralOpen(true)}
                  style={{ background: "#16A34A", color: "#fff", border: "none", borderRadius: 8, padding: "8px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  <MessageCircle size={13} strokeWidth={2} /> Enviar via WhatsApp
                </button>
                <button onClick={handleIntegratedAI} disabled={aiLoading} style={{ ...primaryBtn({ opacity: aiLoading ? 0.6 : 1 }) }}>
                  <Bot size={14} strokeWidth={1.75} /> {aiLoading ? "Gerando análise…" : "Gerar Análise Integrada (IA)"}
                </button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}> {aggregates.totalRedFlags > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: C.red, background: C.redBg, borderRadius: 8, padding: "9px 12px", border: `1px solid ${C.red}` }}>
                  <Flag size={14} strokeWidth={1.75} />
                  <span><strong>{aggregates.totalRedFlags} red flag(s)</strong> ativa(s) no prontuário central — revisar antes de intervenções.</span>
                </div>
              )}
              {aggregates.avgEvaMov != null && (
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: C.text, background: C.cardAlt, borderRadius: 8, padding: "9px 12px", border: `1px solid ${C.border}` }}>
                  <Activity size={14} strokeWidth={1.75} style={{ color: C.primary }} />
                  <span><strong>Média global de dor (EVA)</strong>: {aggregates.avgEvaMov}/10 ({aggregates.avgEvaMov <= 3 ? "Leve" : aggregates.avgEvaMov <= 6 ? "Moderada" : "Intensa"}).</span>
                </div>
              )}
              {aiRes && (
                <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, margin: "4px 0 0" }}>
                  <ClinicalAiFormattedText text={aiRes} fontSize={12} lineHeight={1.65} textColor={C.text} headingColor={C.primary} />
                </div>
              )}
            </div>
          </div>
        )}

        {unifiedRecord?.timeline?.length > 0 && (
          <div style={cardStyle()}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
              <Clock size={13} strokeWidth={1.75} /> Linha do Tempo Unificada ({unifiedRecord.timeline.length} eventos)
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}> {unifiedRecord.timeline.slice(0, 12).map(ev => (
                <div key={ev.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 12px", fontSize: 12 }}>
                  <div>
                    <span style={{ fontWeight: 600, color: C.green }}>{ev.moduleTitle || ev.moduleId}</span>
                    <span style={{ color: C.textSub, marginLeft: 8 }}>{ev.summary}</span>
                  </div>
                  <div style={{ fontSize: 11, color: C.textMuted, whiteSpace: "nowrap" }}> {formatDateBR(ev.date)}{ev.eva != null ? ` · EVA ${ev.eva}` : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <WhatsAppShareModal
        isOpen={waReferralOpen}
        onClose={() => setWaReferralOpen(false)}
        title="Enviar Encaminhamento / Resumo via WhatsApp"
        initialText={unifiedRecord ? buildReferralSummary(unifiedRecord) : ""}
        patientName={patient?.nome || ""}
        patientPhone={patient?.telefone || ""}
        defaultRecipient="physician"
      />
    </div>
  );
}
