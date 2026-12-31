import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useSubscription } from "../hooks/useSubscription";
import { useTokens } from "../hooks/useTokens";
import { PLANS, AI_LIMITS, AI_OVERAGE } from "../data/plans";
import { getModuleLabelsMap } from "../core/modules/moduleRegistry";
import SasyraLogo from "../components/SasyraLogo";
import SupportModal from "../components/SupportModal";
import { SITE_COMPANY, SITE_EMAILS, SITE_MAILTO } from "../config/site";
import {
  collectAllClinicalRecordsFromCloud,
  downloadCompleteBackupJSON,
  downloadCompleteBackupTXT,
  downloadCompleteDossierHTML,
} from "../core/reports/fullBackupExport";
import { formatShortHash } from "../utils/integrityHash";
import { supabase } from "../lib/supabase";
import { formatDateBR } from "../core/reports/reportSanitizer";

const C = {
  bg:          "var(--bg)",
  surface:     "var(--surface)",
  card:        "var(--card)",
  cardAlt:     "var(--cardAlt)",
  border:      "var(--border)",
  borderLight: "var(--borderLight)",
  green:       "var(--green)",
  greenBg:     "var(--greenBg)",
  greenBgHov:  "var(--greenBgHov)",
  text:        "var(--text)",
  textSub:     "var(--textSub)",
  textMuted:   "var(--textMuted)",
  textDim:     "var(--textDim)",
  amber:       "var(--amber)",
  amberBg:     "var(--amberBg)",
  red:         "var(--red)",
  redBg:       "var(--redBg)",
  blue:        "var(--blue)",
  blueBg:      "var(--blueBg)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const inp = (extra={}) => ({ width:"100%", boxSizing:"border-box", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:13, padding:"9px 12px", outline:"none", fontFamily:F, ...extra });
const sel = (extra={}) => ({...inp(), cursor:"pointer", ...extra});
const ghostBtn = (extra={}) => ({ background:"transparent", color:C.green, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const primaryBtn = (extra={}) => ({ background:"var(--primary)", color:"var(--primaryText)", border:"none", borderRadius:8, padding:"10px 18px", fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const cardStyle = (extra={}) => ({ background:C.card, border:`1px solid ${C.border}`, borderRadius:14, padding:"20px 22px", marginBottom:14, boxShadow:"var(--shadow-card)", ...extra });

export default function SubscriptionSettings({ onNavigate, patients = null, assessments = null, logs = null, user = null }) {
  const { sub, plan, label, extraUsers, addExtraUser, removeExtraUser, invoices, aiAnalysesUsed, aiLimit, aiRemaining, pctUsed, daysUntilReset, hasQuota, isAvulso, unlockedModules, maxModules, isAllAccess, billingStatus, trialStatus, cancelSubscription, subError, retrySubscription } = useSubscription();
  const moduleLabels = getModuleLabelsMap();
  const { summary: tokenSummary, loading: tokenLoading } = useTokens();

  const [profProfile, setProfProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("sasyra_auth_user") || "{}");
      return {
        id: saved?.id || "",
        nome: saved?.nome || "",
        email: saved?.email || "",
        crefito: saved?.crefito || "",
      };
    } catch {
      return { id: "", nome: "", email: "", crefito: "" };
    }
  });
  const [profileSaveMsg, setProfileSaveMsg] = useState("");
  const [exportMsg, setExportMsg] = useState("");
  const [exportLoading, setExportLoading] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);
  const [newUser, setNewUser] = useState({ nome: "", crefito: "", email: "" });

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      const u = data?.session?.user;
      if (!active || !u) return;
      const dbProf = await supabase.from("profiles").select("nome, email, crefito").eq("id", u.id).maybeSingle().catch(() => ({ data: null }));
      if (!active) return;
      setProfProfile((prev) => ({
        id: u.id,
        nome: prev.nome || dbProf?.data?.nome || u.user_metadata?.nome || "",
        email: prev.email || dbProf?.data?.email || u.email || "",
        crefito: prev.crefito || dbProf?.data?.crefito || u.user_metadata?.crefito || "",
      }));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const nextBilling = sub.nextBilling ? new Date(sub.nextBilling).toLocaleDateString("pt-BR") : "Trial Gratuito (sem cobrança)";
  const startDate = sub.startDate ? new Date(sub.startDate).toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR");

  const handleAddUser = () => {
    if (!newUser.nome || !newUser.crefito) return;
    addExtraUser({ ...newUser });
    setNewUser({ nome: "", crefito: "", email: "" });
  };

  const formatMoneyBR = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const planPriceMonthly = sub?.plan && sub.plan !== "trial" && sub.plan !== "avulso"
    ? (sub.plan === "all_access" ? 149.90 : sub.plan === "clinicas" ? 299.90 : sub.plan === "especialidade_2" ? 109.90 : 69.90)
    : null;
  const isTrialPlan = plan === "trial";
  const billingLabel = isTrialPlan
    ? "Amostra Grátis (sem cobrança)"
    : (sub.billing === "yearly" ? "Cobrança anual" : (sub.billing === "quarterly" ? "Cobrança trimestral" : "Cobrança mensal"));

  const handleSaveProfessional = async () => {
    const nextNome = profProfile.nome.trim();
    const nextCrefito = profProfile.crefito.trim();
    try {
      const current = JSON.parse(localStorage.getItem("sasyra_auth_user") || "{}");
      localStorage.setItem("sasyra_auth_user", JSON.stringify({ ...current, nome: nextNome || current.nome, crefito: nextCrefito }));
    } catch {}
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) {
        await supabase.auth.updateUser({ data: { nome: nextNome, crefito: nextCrefito } }).catch(() => {});
        await supabase.from("profiles").update({ nome: nextNome, crefito: nextCrefito }).eq("id", data.session.user.id).catch(() => {});
      }
    } catch {}
    setProfileSaveMsg("Identificação profissional salva e aplicada aos próximos laudos.");
    setTimeout(() => setProfileSaveMsg(""), 3000);
  };

  const handleExportDossier = async () => {
    if (exportLoading) return;
    setExportLoading(true);
    setExportMsg("Sincronizando 100% dos prontuários da nuvem...");
    try {
      const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
      const resolvedUserId = data?.session?.user?.id || user?.id || profProfile.id || null;
      const cloudBundle = await collectAllClinicalRecordsFromCloud({
        userId: resolvedUserId,
        professional: profProfile,
        patients,
        assessments,
        logs,
      });
      const bundle = downloadCompleteDossierHTML(profProfile, { precomputedBundle: cloudBundle });
      setExportMsg(
        `Dossiê completo exportado (${bundle.totalPatients} paciente(s), ${bundle.totalAssessments || 0} avaliação(ões), ${bundle.totalEvolutions || 0} evolução(ões) · Selo SHA-256 ${formatShortHash(bundle.bundleIntegrityHash, 10)}).`
      );
    } catch {
      const bundle = downloadCompleteDossierHTML(profProfile, { patients, assessments, logs });
      setExportMsg(`Dossiê exportado (${bundle.totalPatients} paciente(s)). Abra o arquivo HTML baixado e imprima/salve em PDF.`);
    } finally {
      setExportLoading(false);
      setTimeout(() => setExportMsg(""), 7000);
    }
  };

  const handleExportJson = async () => {
    if (exportLoading) return;
    setExportLoading(true);
    setExportMsg("Coletando backup integral LGPD da nuvem...");
    try {
      const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
      const resolvedUserId = data?.session?.user?.id || user?.id || profProfile.id || null;
      const cloudBundle = await collectAllClinicalRecordsFromCloud({
        userId: resolvedUserId,
        professional: profProfile,
        patients,
        assessments,
        logs,
      });
      const bundle = downloadCompleteBackupJSON(profProfile, { precomputedBundle: cloudBundle });
      setExportMsg(
        `Backup estruturado LGPD exportado (${bundle.totalPatients} paciente(s), ${bundle.totalAssessments || 0} avaliação(ões), ${bundle.totalEvolutions || 0} evolução(ões) · Selo SHA-256 ${formatShortHash(bundle.bundleIntegrityHash, 10)}).`
      );
    } catch {
      const bundle = downloadCompleteBackupJSON(profProfile, { patients, assessments, logs });
      setExportMsg(`Backup estruturado LGPD exportado (${bundle.totalPatients} paciente(s)).`);
    } finally {
      setExportLoading(false);
      setTimeout(() => setExportMsg(""), 7000);
    }
  };

  const handleExportTxt = async () => {
    if (exportLoading) return;
    setExportLoading(true);
    setExportMsg("Gerando exportação em texto puro do prontuário...");
    try {
      const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
      const resolvedUserId = data?.session?.user?.id || user?.id || profProfile.id || null;
      const cloudBundle = await collectAllClinicalRecordsFromCloud({
        userId: resolvedUserId,
        professional: profProfile,
        patients,
        assessments,
        logs,
      });
      const bundle = downloadCompleteBackupTXT(profProfile, { precomputedBundle: cloudBundle });
      setExportMsg(
        `Prontuário exportado em texto puro (${bundle.totalPatients} paciente(s), ${bundle.totalAssessments || 0} avaliação(ões), ${bundle.totalEvolutions || 0} evolução(ões)).`
      );
    } catch {
      const bundle = downloadCompleteBackupTXT(profProfile, { patients, assessments, logs });
      setExportMsg(`Prontuário exportado em texto puro (${bundle.totalPatients} paciente(s)).`);
    } finally {
      setExportLoading(false);
      setTimeout(() => setExportMsg(""), 7000);
    }
  };

  const handleConfirmCancel = async () => {
    setCancelLoading(true);
    setCancelFeedback("");
    try {
      const res = await cancelSubscription(cancelReason);
      setCancelFeedback(res.message || "Assinatura cancelada sem burocracia.");
      setCancelOpen(false);
    } catch (err) {
      setCancelFeedback(err?.message || "Não foi possível cancelar agora. Tente novamente ou contate contato@sasyra.com.br.");
    } finally {
      setCancelLoading(false);
    }
  };

  return (
    <div style={{ background:C.bg, minHeight:"100vh", fontFamily:F, color:C.text }}>
      <div style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding:"0 24px", display:"flex", alignItems:"center", justifyContent:"space-between", minHeight:64 }}>
        <div style={{ display:"flex", alignItems:"center", gap:12 }}>
          <SasyraLogo size="sm" showSubtitle={false} />
          <span style={{ fontWeight:600, fontSize:13, color:C.textMuted }}>Configurações da Assinatura</span>
        </div>
        <button onClick={()=>onNavigate?.("back")} style={ghostBtn({ padding:"6px 12px", fontSize:12 })}>← Voltar</button>
      </div>

      <div style={{ maxWidth:680, margin:"0 auto", padding:"24px 16px" }}>
        <h2 style={{ fontSize:22, fontWeight:700, margin:"0 0 20px", color:C.text }}>Gerenciar Assinatura</h2>

        {subError && (
          <div style={{ ...cardStyle(), borderColor: C.red, background: C.redBg }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: C.red, fontWeight: 600 }}>{subError}</span>
              <button type="button" onClick={() => retrySubscription?.()} style={primaryBtn({ fontSize: 12, padding: "8px 14px" })}>
                Tentar novamente
              </button>
            </div>
          </div>
        )}

        {/* Identificação Profissional — Resolução COFFITO nº 414/2012 */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:8 }}>
            Identificação Profissional (Resolução COFFITO nº 414/2012)
          </div>
          <p style={{ fontSize:12, color:C.textSub, margin:"0 0 12px", lineHeight:1.5 }}>
            Seu nome completo e registro no CREFITO são exibidos obrigatoriamente nos cabeçalhos, evoluções e assinaturas dos laudos emitidos.
          </p>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))", gap:10, marginBottom:10 }}>
            <div>
              <label style={{ display:"block", fontSize:10, fontWeight:700, color:C.textMuted, marginBottom:4 }}>NOME COMPLETO</label>
              <input
                value={profProfile.nome}
                onChange={(e) => setProfProfile((p) => ({ ...p, nome: e.target.value }))}
                placeholder="Dr(a). Nome Completo"
                style={inp({ fontSize:12 })}
              />
            </div>
            <div>
              <label style={{ display:"block", fontSize:10, fontWeight:700, color:C.textMuted, marginBottom:4 }}>CREFITO / REGISTRO PROFISSIONAL</label>
              <input
                value={profProfile.crefito}
                onChange={(e) => setProfProfile((p) => ({ ...p, crefito: e.target.value }))}
                placeholder="Ex: CREFITO-3/123456-F"
                style={inp({ fontSize:12 })}
              />
            </div>
          </div>
          {!profProfile.crefito?.trim() && (
            <div style={{ fontSize:11.5, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 10px", marginBottom:10 }}>
              Atenção: Preencha seu CREFITO acima para manter todos os seus laudos e evoluções em conformidade com a Resolução COFFITO nº 414/2012.
            </div>
          )}
          <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
            <button type="button" onClick={handleSaveProfessional} style={primaryBtn({ fontSize:12, padding:"8px 14px" })}>
              Salvar Identificação
            </button>
            {profileSaveMsg && <span style={{ fontSize:12, color:C.green, fontWeight:600 }}>{profileSaveMsg}</span>}
          </div>
        </div>

        {/* Portabilidade & Exportação Completa (LGPD / COFFITO 5 anos) */}
        <div style={{ ...cardStyle(), borderColor:"var(--primary)" }}>
          <div style={{ fontSize:10, fontWeight:700, color:C.green, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:6 }}>
            Portabilidade &amp; Download Completo de Prontuários (LGPD / COFFITO)
          </div>
          <p style={{ fontSize:12.5, color:C.textSub, margin:"0 0 12px", lineHeight:1.55 }}>
            Baixe integralmente todos os seus pacientes, avaliações, escalas, evoluções e laudos a qualquer momento — <strong>inclusive após o cancelamento</strong>, sem bloqueio ou cobrança adicional — garantindo o cumprimento da guarda mínima de 5 anos exigida pelo COFFITO.
          </p>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
            <button type="button" disabled={exportLoading} onClick={handleExportDossier} style={primaryBtn({ fontSize:12, padding:"9px 14px", opacity: exportLoading ? 0.65 : 1 })}>
              {exportLoading ? "Sincronizando prontuários..." : "Baixar Dossiê Completo (PDF / Impressão)"}
            </button>
            <button type="button" disabled={exportLoading} onClick={handleExportTxt} style={ghostBtn({ fontSize:12, padding:"9px 14px", opacity: exportLoading ? 0.65 : 1 })}>
              Exportar em Texto Puro (.txt)
            </button>
            <button type="button" disabled={exportLoading} onClick={handleExportJson} style={ghostBtn({ fontSize:12, padding:"9px 14px", opacity: exportLoading ? 0.65 : 1 })}>
              Backup Completo (JSON — LGPD)
            </button>
          </div>
          {exportMsg && (
            <div style={{ marginTop:10, fontSize:12, color:C.green, background:C.greenBg, borderRadius:8, padding:"8px 12px", fontWeight:600 }}>
              {exportMsg}
            </div>
          )}
        </div>

        {/* Current Plan */}
        <div style={{ ...cardStyle(), display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:12 }}>
          <div>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:4 }}>Plano Atual</div>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <span style={{ fontSize:22, fontWeight:800, color:C.green }}>{label}</span>
              {billingStatus === "canceled" && (
                <span style={{ fontSize:11, fontWeight:700, background:C.redBg, color:C.red, padding:"2px 8px", borderRadius:999 }}>
                  Assinatura Cancelada
                </span>
              )}
            </div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>
              {billingLabel}{planPriceMonthly ? ` (R$ ${formatMoneyBR(planPriceMonthly)}/mês)` : ""} • Desde {startDate}
            </div>
          </div>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            <button onClick={()=>onNavigate?.("plans")} style={{ ...primaryBtn({ padding:"8px 14px", fontSize:12 }) }}>
              {billingStatus === "canceled" ? "Reativar Assinatura" : "Vitrine de Planos"}
            </button>
          </div>
        </div> {/* Trial usage counter */}
        {trialStatus?.isTrial && (
          <div style={{ ...cardStyle(), borderColor: trialStatus.evaluationsRemaining <= 0 || trialStatus.daysRemaining <= 0 ? "var(--red)" : trialStatus.evaluationsRemaining <= 1 || trialStatus.daysRemaining <= 1 ? "var(--amber)" : "var(--green)" }}>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:14 }}> Amostra Grátis — Avaliações do Trial
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:20, flexWrap:"wrap" }}>
              {(() => {
                const R = 42, STROKE = 9;
                const CIR = 2 * Math.PI * R;
                const evMax = trialStatus.maxEvaluations || 5;
                const evRem = trialStatus.evaluationsRemaining;
                const frac = evMax > 0 ? Math.max(0, Math.min(1, evRem / evMax)) : 0;
                const ringColor = evRem <= 0 ? C.red : (evRem <= 1 ? C.amber : C.green);
                return (
                  <div style={{ position:"relative", width: 116, height: 116, flexShrink:0 }}>
                    <svg width="116" height="116" viewBox="0 0 116 116">
                      <circle cx="58" cy="58" r={R} fill="none" stroke="var(--surface)" strokeWidth={STROKE} />
                      <circle cx="58" cy="58" r={R} fill="none" stroke={ringColor} strokeWidth={STROKE}
                        strokeLinecap="round" strokeDasharray={`${frac * CIR} ${CIR}`}
                        transform="rotate(-90 58 58)" style={{ transition:"stroke-dasharray 0.5s ease" }} />
                    </svg>
                    <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center" }}>
                      <span style={{ fontSize:26, fontWeight:800, color: ringColor, lineHeight:1 }}>{evRem}</span>
                      <span style={{ fontSize:9, color:C.textMuted, fontWeight:700, letterSpacing:"0.05em" }}>de {evMax}</span>
                    </div>
                  </div>
                );
              })()}
              <div style={{ flex:1, minWidth:180 }}>
                <div style={{ fontSize:13, fontWeight:700, color:C.text, marginBottom:4 }}>
                  {trialStatus.evaluationsRemaining} de {trialStatus.maxEvaluations} avaliações com IA restantes
                </div>
                <div style={{ fontSize:12, color:C.textMuted, marginBottom:12 }}>
                  {trialStatus.daysRemaining > 0 ? `Prazo: ${trialStatus.daysRemaining} dia(s) restante(s) do período de amostra.` : "Período de amostra encerrado."}
                </div>
                {(trialStatus.evaluationsRemaining <= 1 || trialStatus.daysRemaining <= 1) && trialStatus.evaluationsRemaining > 0 && trialStatus.daysRemaining > 0 && (
                  <div style={{ fontSize:11, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 10px", lineHeight:1.5 }}>
                    Você está perto do limite da amostra grátis. Assine um plano para continuar criando avaliações com IA sem interrupção.
                  </div>
                )}
                {(trialStatus.evaluationsRemaining <= 0 || trialStatus.daysRemaining <= 0) && (
                  <div style={{ fontSize:11, color:C.red, background:C.redBg, borderRadius:8, padding:"8px 10px", lineHeight:1.5 }}>
                    Sua amostra grátis terminou. Seus prontuários continuam em modo leitura e exportação. Escolha um plano para liberar novas avaliações.
                  </div>
                )}
              </div>
            </div>
          </div>
        )} {/* Module Entitlements */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:10 }}> Especialidades Liberadas
          </div> {isAllAccess ? (
            <div style={{ fontSize:13, color:C.green, fontWeight:700 }}> Plano All Access ativo — todas as especialidades desbloqueadas sem limite.
            </div>
          ) : (
            <div>
              <div style={{ fontSize:12, color:C.textSub, marginBottom:8 }}> {unlockedModules.length} de {maxModules} módulos gratuitos/do plano utilizados (3º módulo requer <strong>All Access</strong>).
              </div> {unlockedModules.length > 0 && (
                <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}> {unlockedModules.map(id => (
                    <span key={id} style={{ fontSize:11, background:C.greenBg, color:C.green, border:`1px solid ${C.green}40`, borderRadius:8, padding:"4px 10px", fontWeight:700 }}> {moduleLabels[id] || id}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div> {/* AI Usage Dashboard */}
        {!isAvulso && !trialStatus?.isTrial && (
          <div style={cardStyle()}>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Análises de IA — Uso do Mês
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:14 }}>
              <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Utilizadas</div>
                <div style={{ fontSize:22, fontWeight:800, color: aiRemaining <= 0 ? C.red : C.text }}>{aiAnalysesUsed}</div>
                <div style={{ fontSize:10, color:C.textDim }}>de {aiLimit} no total</div>
              </div>
              <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Disponíveis</div>
                <div style={{ fontSize:22, fontWeight:800, color: aiRemaining <= 0 ? C.red : C.green }}>{aiRemaining}</div>
                <div style={{ fontSize:10, color:C.textDim }}>{daysUntilReset} dias até o reset</div>
              </div>
            </div> {/* Progress bar */}
            <div style={{ background:C.surface, borderRadius:6, height:8, overflow:"hidden", marginBottom:10 }}>
              <div style={{ width:`${Math.min(pctUsed,100)}%`, height:"100%", background: pctUsed >= 80 ? C.amber : C.green, borderRadius:6, transition:"width 0.3s" }} />
            </div>
            <div style={{ display:"flex", justifyContent:"space-between", fontSize:10, color:C.textDim, marginBottom:12 }}>
              <span>0%</span>
              <span>{pctUsed}% utilizado{(!hasQuota || pctUsed >= 80) ? " — Atenção" : ""}</span>
              <span>100%</span>
            </div> {!hasQuota && (
              <div style={{ fontSize:11, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 12px" }}> Seu plano não inclui análises de IA. Use o modo avulso (R$ 5,90/análise) ou faça upgrade para Evidência (40 análises/mês inclusas).
              </div>
            )}
            {hasQuota && aiRemaining <= 5 && aiRemaining > 0 && (
              <div style={{ fontSize:11, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 12px" }}> Alerta: Restam apenas {aiRemaining} análises. Considere fazer upgrade para o plano Clínica ou adquirir créditos avulsos.
              </div>
            )}
            {hasQuota && aiRemaining <= 0 && (
              <div style={{ fontSize:11, color:C.red, background:C.redBg, borderRadius:8, padding:"8px 12px" }}> Cota de análises esgotada. As próximas análises serão cobradas como excedente (R$ {AI_OVERAGE[plan]?.pricePerAnalysis.toFixed(2) || "2,90"}/análise).
              </div>
            )}
          </div>
        )}

        {/* Avulso usage info */}
        {isAvulso && (
          <div style={cardStyle()}>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Análises Avulsas
            </div>
            <div style={{ fontSize:12, color:C.textDim, lineHeight:1.6 }}> Modo avulso ativo. Cada análise de IA custa <strong style={{color:C.amber}}>R$ 5,90</strong> e é cobrada por uso.
              {!isAvulso && " Emita nota fiscal e acompanhe o histórico de faturas abaixo."}
            </div>
            <div style={{ marginTop:12, fontSize:11, color:C.textMuted }}> {aiAnalysesUsed > 0 ? ` ${aiAnalysesUsed} análise(s) realizada(s) neste ciclo.` : "Nenhuma análise realizada ainda."}
            </div>
          </div>
        )}

        {/* Extra Users (Clinicas only) */}
        {plan === "clinicas" && (
          <div style={cardStyle()}>
            <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:12 }}> Profissionais Adicionais (R$ 14,90/mês cada)
            </div> {extraUsers.length > 0 && (
              <div style={{ marginBottom:12, display:"flex", flexDirection:"column", gap:6 }}> {extraUsers.map((u, i) => (
                  <div key={i} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", background:C.surface, borderRadius:8, padding:"8px 12px", border:`1px solid ${C.borderLight}` }}>
                    <div>
                      <div style={{ fontSize:13, fontWeight:600, color:C.text }}>{u.nome}</div>
                      <div style={{ fontSize:11, color:C.textMuted }}>CREFITO: {u.crefito}{u.email ? ` • ${u.email}` : ""}</div>
                    </div>
                    <button onClick={()=>removeExtraUser(i)} style={{ background:"transparent", border:"none", color:C.red, cursor:"pointer", fontSize:12, fontWeight:700, fontFamily:F }}>Remover</button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              <input value={newUser.nome} onChange={e=>setNewUser(u=>({...u, nome:e.target.value}))} placeholder="Nome do profissional" style={{ ...inp({ flex:1, minWidth:140, fontSize:12 }) }} />
              <input value={newUser.crefito} onChange={e=>setNewUser(u=>({...u, crefito:e.target.value}))} placeholder="CREFITO" style={{ ...inp({ width:120, fontSize:12 }) }} />
              <input value={newUser.email} onChange={e=>setNewUser(u=>({...u, email:e.target.value}))} placeholder="E-mail" style={{ ...inp({ width:160, fontSize:12 }) }} />
              <button onClick={handleAddUser} disabled={!newUser.nome || !newUser.crefito} style={{ ...primaryBtn({ opacity: !newUser.nome || !newUser.crefito ? 0.45 : 1 }), fontSize:12, padding:"6px 14px" }}>Adicionar</button>
            </div>
          </div>
        )}

        {/* Next Billing */}
        {!trialStatus?.isTrial && (
          <div style={cardStyle()}>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:8 }}>Próxima Cobrança</div>
            <div style={{ fontSize:16, fontWeight:700, color:C.text }}>{nextBilling}</div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}> {billingLabel} • Plano {label}
            </div>
          </div>
        )} {/* Token Usage */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Uso de Tokens — IA
          </div> {tokenLoading ? (
            <div style={{ fontSize:12, color:C.textDim }}>Carregando...</div>
          ) : (
            <>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:14 }}>
                <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                  <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Mês Atual</div>
                  <div style={{ fontSize:18, fontWeight:800, color:C.amber }}>{Number(tokenSummary.currentMonth?.totalTokens ?? ((tokenSummary.currentMonth?.inputTokens || 0) + (tokenSummary.currentMonth?.outputTokens || 0))).toLocaleString("pt-BR")}</div>
                  <div style={{ fontSize:10, color:C.textDim }}>tokens ({Math.max(Number(tokenSummary.currentMonth?.totalAnalyses ?? tokenSummary.currentMonth?.analyses ?? 0), Number(aiAnalysesUsed || 0))} análises)</div>
                </div>
                <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                  <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Total Acumulado</div>
                  <div style={{ fontSize:18, fontWeight:800, color:C.green }}>{Number(tokenSummary.allTime?.totalTokens ?? ((tokenSummary.allTime?.inputTokens || 0) + (tokenSummary.allTime?.outputTokens || 0))).toLocaleString("pt-BR")}</div>
                  <div style={{ fontSize:10, color:C.textDim }}>tokens ({Math.max(Number(tokenSummary.allTime?.totalAnalyses ?? tokenSummary.allTime?.analyses ?? 0), Number(aiAnalysesUsed || 0))} análises)</div>
                </div>
              </div> {tokenSummary.months && tokenSummary.months.length > 0 && (
                <div style={{ maxHeight:160, overflowY:"auto" }}> {tokenSummary.months.map(m => {
                    const inpTok = Number(m.inputTokens || 0);
                    const outTok = Number(m.outputTokens || 0);
                    const totTok = Number(m.totalTokens ?? (inpTok + outTok));
                    const cost = (inpTok / 1_000_000 * 3) + (outTok / 1_000_000 * 15);
                    return (
                      <div key={m.month} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${C.borderLight}`, fontSize:12 }}>
                        <span style={{ color:C.textMuted }}>{m.month}</span>
                        <div style={{ textAlign:"right" }}>
                          <span style={{ color:C.text, fontWeight:600 }}>{totTok.toLocaleString("pt-BR")} tok</span>
                          <span style={{ color:C.textDim, marginLeft:8 }}>R$ {formatMoneyBR(cost)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div style={{ fontSize:10, color:C.textDim, marginTop:10 }}> Custo estimado: input ~R$ 3,00/milhão • output ~R$ 15,00/milhão
              </div>
            </>
          )}
        </div> {/* Invoice History */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}>Histórico de Faturas</div> {invoices.length === 0 ? (
            <div style={{ fontSize:12, color:C.textDim }}>Nenhuma fatura encontrada. As faturas aparecerão aqui após o primeiro ciclo de cobrança.</div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}> {invoices.map((inv, i) => (
                <div key={i} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, background:C.surface, borderRadius:8, padding:"8px 12px", border:`1px solid ${C.borderLight}` }}>
                  <div style={{ minWidth:0, flex:1 }}>
                    <div style={{ fontSize:12, color:C.text }}>{formatDateBR(inv.date)}</div>
                    {inv.desc && <div style={{ fontSize:10, color:C.textDim, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{String(inv.desc).replace(/\(monthly\)/gi, "(mensal)").replace(/\(yearly\)/gi, "(anual)").replace(/\(quarterly\)/gi, "(trimestral)")}</div>}
                  </div>
                  <div style={{ fontSize:12, fontWeight:700, color:C.green, whiteSpace:"nowrap" }}>R$ {formatMoneyBR(inv.amount)}</div>
                  <div style={{ fontSize:11, color:C.textMuted, whiteSpace:"nowrap" }}>{inv.status || "Pago"}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cancelamento Transparente (CDC / Sem Burocracia) */}
        <div style={cardStyle()}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:10 }}>
            <div>
              <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:4 }}>
                Cancelamento Transparente (CDC / Sem Multa)
              </div>
              <div style={{ fontSize:12.5, color:C.textSub, lineHeight:1.5 }}>
                {billingStatus === "canceled"
                  ? "Sua assinatura está cancelada e não haverá novas cobranças. Seus prontuários permanecem disponíveis para download acima."
                  : "Você pode cancelar a qualquer momento diretamente por aqui, sem multa ou burocracia, mantendo o direito de baixar todos os prontuários."}
              </div>
            </div>
            {billingStatus !== "canceled" && (
              <button
                type="button"
                onClick={() => setCancelOpen((o) => !o)}
                style={{ background:"transparent", color:C.red, border:`1px solid ${C.red}55`, borderRadius:8, padding:"8px 14px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F }}
              >
                {cancelOpen ? "Fechar" : "Cancelar assinatura"}
              </button>
            )}
          </div>

          {cancelOpen && billingStatus !== "canceled" && (
            <div style={{ marginTop:14, paddingTop:14, borderTop:`1px solid ${C.border}` }}>
              <div style={{ fontSize:12, color:C.text, background:C.amberBg, borderRadius:8, padding:"10px 12px", marginBottom:10, lineHeight:1.5 }}>
                <strong>Garantia de Portabilidade:</strong> Antes de confirmar o cancelamento, você pode baixar imediatamente todos os seus prontuários e evoluções para cumprir a guarda mínima de 5 anos do COFFITO. Contratações dentro de 7 dias corridos têm reembolso integral conforme Art. 49 do CDC.
              </div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:10 }}>
                <button type="button" onClick={handleExportDossier} style={ghostBtn({ fontSize:12, padding:"8px 12px" })}>
                  Baixar Todos os Meus Prontuários Agora
                </button>
              </div>
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Motivo do cancelamento (opcional)"
                style={{ ...inp({ fontSize:12, marginBottom:10 }) }}
              />
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                <button
                  type="button"
                  disabled={cancelLoading}
                  onClick={handleConfirmCancel}
                  style={{ background:C.red, color:"#fff", border:"none", borderRadius:8, padding:"9px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F, opacity: cancelLoading ? 0.6 : 1 }}
                >
                  {cancelLoading ? "Cancelando..." : "Confirmar Cancelamento da Assinatura"}
                </button>
                <button type="button" onClick={() => setCancelOpen(false)} style={ghostBtn({ fontSize:12, padding:"9px 14px" })}>
                  Manter assinatura
                </button>
              </div>
            </div>
          )}

          {cancelFeedback && (
            <div style={{ marginTop:10, fontSize:12, color:C.green, background:C.greenBg, borderRadius:8, padding:"8px 12px", fontWeight:600 }}>
              {cancelFeedback}
            </div>
          )}
        </div>

        {/* Need Help & Corporate Footer */}
        <div style={{ textAlign:"center", marginTop:24, paddingTop:16, borderTop:`1px solid ${C.border}` }}>
          <p style={{ fontSize:12, color:C.textMuted, margin:"0 0 10px" }}>Precisa de ajuda com sua assinatura, portabilidade ou suporte técnico?</p>
          <div style={{ display:"flex", justifyContent:"center", gap:10, flexWrap:"wrap", marginBottom:10 }}>
            <button type="button" onClick={() => setSupportOpen(true)} style={primaryBtn({ fontSize:12, padding:"8px 16px" })}>
              Abrir Suporte / Fale Conosco
            </button>
            <a href={SITE_MAILTO.contact} style={{ ...ghostBtn({ fontSize:12, padding:"8px 14px", textDecoration:"none" }) }}>
              {SITE_EMAILS.contact}
            </a>
          </div>
          <p style={{ fontSize:11, color:C.textDim, margin:"8px 0 4px" }}>
            Solicitações de titulares / Encarregado de Dados (LGPD):{" "}
            <a href={SITE_MAILTO.privacy} style={{ color:C.textMuted, fontWeight:600, textDecoration:"none" }}>{SITE_EMAILS.privacy}</a>
          </p>
          <p style={{ fontSize:11, color:C.textDim, margin:"4px 0 8px" }}>
            {SITE_COMPANY.legalName} · CNPJ {SITE_COMPANY.cnpj}
          </p>
          <div style={{ display:"flex", justifyContent:"center", gap:12, flexWrap:"wrap", fontSize:11 }}>
            <Link to="/termos" style={{ color:C.green, fontWeight:600, textDecoration:"none" }}>Termos de Uso</Link>
            <Link to="/privacidade" style={{ color:C.green, fontWeight:600, textDecoration:"none" }}>Política de Privacidade (LGPD)</Link>
            <Link to="/consentimento" style={{ color:C.green, fontWeight:600, textDecoration:"none" }}>Termo de Consentimento</Link>
          </div>
        </div>
      </div>

      <SupportModal
        isOpen={supportOpen}
        onClose={() => setSupportOpen(false)}
        userEmail={profProfile.email}
        userName={profProfile.nome}
      />
    </div>
  );
}
