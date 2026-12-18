import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, ArrowLeft, BarChart3, Users, Wallet } from "lucide-react";
import { useMediaQuery } from "../components";
import {
  fetchActivationEventsAdmin,
  isCurrentUserAdmin,
  readLocalActivationEvents,
} from "../data/activationEvents";

const F = "'Inter','Segoe UI',system-ui,sans-serif";
const C = {
  bg: "var(--bg)", surface: "var(--surface)", card: "var(--card)", cardAlt: "var(--cardAlt)",
  border: "var(--border)", green: "var(--green)", greenBg: "var(--greenBg)",
  amber: "var(--amber)", amberBg: "var(--amberBg)", red: "var(--red)", redBg: "var(--redBg)",
  blue: "var(--blue)", blueBg: "var(--blueBg)", purple: "var(--purple)", purpleBg: "var(--purpleBg)",
  text: "var(--text)", textSub: "var(--textSub)", textMuted: "var(--textMuted)",
};

function Stat({ label, value, accent }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderLeft: `3px solid ${accent || C.green}`, borderRadius: 12, padding: "14px 16px" }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: C.textMuted, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 900, color: accent || C.green, lineHeight: 1 }}>{value}</div>
    </div>
  );
}

export default function AdminMetrics({ onBack }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);
  const [events, setEvents] = useState([]);
  const [source, setSource] = useState("local");

  useEffect(() => {
    let active = true;
    (async () => {
      const admin = await isCurrentUserAdmin();
      if (!active) return;
      setIsAdmin(admin);
      setChecking(false);
      if (!admin) return;
      const remote = await fetchActivationEventsAdmin();
      if (remote && remote.length > 0) {
        setEvents(remote);
        setSource("supabase");
      } else {
        setEvents(readLocalActivationEvents());
        setSource("local");
      }
    })();
    return () => { active = false; };
  }, []);

  const metrics = useMemo(() => {
    const ev = events || [];
    const byType = (t) => ev.filter(e => e.event_type === t);
    const users = new Set(ev.filter(e => e.meta?.userId || e.meta?.email).map(e => e.meta?.userId || e.meta?.email));
    const trials = byType("trial_started").length;
    const firstPatient = byType("first_patient").length;
    const firstAssessmentDone = byType("first_assessment_completed").length;
    const reports = byType("report_generated").length;
    const subscribeClicks = byType("subscribe_click").length;
    const paid = byType("subscription_paid").length;
    const cancellations = byType("cancellation").length;

    // % que concluiu a 1ª avaliação em até 48h
    let completedWithin48 = 0;
    const trialStarted = byType("trial_started");
    const trialUsers = new Map();
    for (const e of trialStarted) {
      const uid = e.meta?.userId || e.meta?.email;
      if (uid) trialUsers.set(uid, e.created_at);
    }
    const completedEvs = byType("first_assessment_completed");
    const completedUsers = new Set(completedEvs.map(e => e.meta?.userId || e.meta?.email).filter(Boolean));
    for (const [uid, startTs] of trialUsers.entries()) {
      if (!completedUsers.has(uid)) continue;
      const done = completedEvs.find(e => (e.meta?.userId || e.meta?.email) === uid);
      const delta = new Date(done.created_at).getTime() - new Date(startTs).getTime();
      if (delta >= 0 && delta <= 48 * 3600 * 1000) completedWithin48++;
    }
    const pctCompleted48 = trialUsers.size > 0 ? Math.round((completedWithin48 / trialUsers.size) * 100) : 0;

    // tempo mediano até ativar (trial → primeiro paciente ou 1ª avaliação)
    const activationTimes = [];
    for (const [uid, startTs] of trialUsers.entries()) {
      const acts = ev.filter(e => (e.meta?.userId || e.meta?.email) === uid && ["first_patient", "first_assessment_completed"].includes(e.event_type));
      if (acts.length === 0) continue;
      const firstAct = acts.reduce((min, a) => (new Date(a.created_at) < new Date(min.created_at) ? a : min), acts[0]);
      const delta = new Date(firstAct.created_at).getTime() - new Date(startTs).getTime();
      if (delta >= 0) activationTimes.push(delta);
    }
    const medianMs = activationTimes.length > 0 ? activationTimes.sort((a, b) => a - b)[Math.floor(activationTimes.length / 2)] : null;
    const medianHours = medianMs != null ? (medianMs / 3600000).toFixed(1) : "—";

    // pagantes por plano
    const paidByPlan = {};
    for (const e of byType("subscription_paid")) {
      const plan = e.meta?.plan || "outro";
      paidByPlan[plan] = (paidByPlan[plan] || 0) + 1;
    }

    // ativos da semana
    const weekAgo = Date.now() - 7 * 86400 * 1000;
    const activeWeek = new Set(ev.filter(e => e.event_type === "last_access" && new Date(e.created_at).getTime() >= weekAgo).map(e => e.meta?.userId || e.meta?.email).filter(Boolean)).size;

    // receita recorrente estimada (soma dos planos pagos ativos)
    const PLAN_PRICE = { essencial: 69.9, "especialidade_1": 69.9, combo_2: 119.9, all_access: 149.9 };
    const paidUsers = new Set(byType("subscription_paid").map(e => e.meta?.userId || e.meta?.email).filter(Boolean));
    let revenue = 0;
    for (const e of byType("subscription_paid")) {
      const plan = e.meta?.plan;
      const price = PLAN_PRICE[plan];
      if (price) revenue += price;
    }

    // trials travados há mais de 48h (sem 1ª avaliação concluída)
    const EVENT_LABEL = {
      trial_started: "Trial iniciado",
      first_patient: "1º paciente",
      first_assessment_completed: "1ª avaliação",
      report_generated: "Relatório gerado",
      checklist_step: "Checklist em andamento",
      subscribe_click: "Clicou assinar",
    };
    const stuckTrials = [];
    for (const [uid, startTs] of trialUsers.entries()) {
      if (completedUsers.has(uid)) continue;
      const delta = Date.now() - new Date(startTs).getTime();
      if (delta > 48 * 3600 * 1000) {
        const last = ev.filter(e => (e.meta?.userId || e.meta?.email) === uid).pop();
        stuckTrials.push({ email: uid, etapa: EVENT_LABEL[last?.event_type] || last?.event_type || "trial_started" });
      }
    }

    // progresso do checklist de trial (eventos checklist_step)
    const checklistSteps = byType("checklist_step");
    const checklistByUser = new Map();
    for (const e of checklistSteps) {
      const uid = e.meta?.userId || e.meta?.email;
      if (!uid) continue;
      if (!checklistByUser.has(uid)) checklistByUser.set(uid, new Set());
      checklistByUser.get(uid).add(e.meta?.stepId);
    }
    const checklistUsers = checklistByUser.size;
    const checklistCompleted = Array.from(checklistByUser.values()).filter(s => s.size >= 6).length;

    return {
      users: users.size, trials, firstPatient, firstAssessmentDone, reports, subscribeClicks, paid, cancellations,
      pctCompleted48, medianHours, paidByPlan, activeWeek, revenue, stuckTrials, checklistUsers, checklistCompleted,
    };
  }, [events]);

  if (checking) {
    return <div style={{ background: C.bg, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: C.text, fontFamily: F }}>Verificando permissões…</div>;
  }

  if (!isAdmin) {
    return (
      <div style={{ background: C.bg, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: C.text, fontFamily: F, padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 420 }}>
          <AlertTriangle size={32} strokeWidth={1.75} style={{ color: C.amber, marginBottom: 12 }} />
          <h1 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>Acesso restrito</h1>
          <p style={{ fontSize: 13, color: C.textSub, lineHeight: 1.6, margin: "0 0 16px" }}>Este painel é restrito a administradores.</p>
          {onBack && <button onClick={onBack} style={{ background: "var(--primary)", color: "var(--primaryText)", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: F }}>Voltar</button>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: F, color: C.text, padding: isMobile ? 14 : 28 }}>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          {onBack && (
            <button onClick={onBack} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 12px", color: C.textSub, cursor: "pointer", fontFamily: F, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <ArrowLeft size={15} strokeWidth={1.75} /> Voltar
            </button>
          )}
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <BarChart3 size={20} strokeWidth={1.75} style={{ color: C.green }} /> Métricas de Ativação e Conversão
          </h1>
        </div>

        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 18, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 6, padding: "2px 8px" }}>Fonte: {source === "supabase" ? "Supabase (agregado)" : "Local (dev)"}</span>
          <span>Sem dado clínico de paciente — apenas eventos de uso do produto.</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)", gap: 12, marginBottom: 20 }}>
          <Stat label="Trials iniciados" value={metrics.trials} accent={C.blue} />
          <Stat label="1ª avaliação concluída" value={metrics.firstAssessmentDone} accent={C.green} />
          <Stat label="Conversão p/ pagante" value={metrics.paid} accent={C.green} />
          <Stat label="Cancelamentos" value={metrics.cancellations} accent={C.red} />
          <Stat label="Ativos (7 dias)" value={metrics.activeWeek} accent={C.purple} />
          <Stat label="Concluiu 1ª aval. em 48h" value={`${metrics.pctCompleted48}%`} accent={C.green} />
          <Stat label="Tempo mediano p/ ativar" value={metrics.medianHours === "—" ? "—" : `${metrics.medianHours}h`} accent={C.amber} />
          <Stat label="Receita recorrente est." value={`R$ ${metrics.revenue.toFixed(2)}`} accent={C.green} />
          <Stat label="Checklist de trial (usuários)" value={metrics.checklistUsers} accent={C.purple} />
          <Stat label="Checklist completo (6/6)" value={metrics.checklistCompleted} accent={C.green} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}><Wallet size={15} strokeWidth={1.75} style={{ color: C.green }} /> Pagantes por plano</h2>
            {Object.keys(metrics.paidByPlan).length === 0 ? (
              <p style={{ fontSize: 12, color: C.textMuted }}>Sem pagamentos registrados ainda.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {Object.entries(metrics.paidByPlan).map(([plan, count]) => (
                  <div key={plan} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "8px 12px", background: C.cardAlt, borderRadius: 8, border: `1px solid ${C.border}` }}>
                    <span>{plan}</span>
                    <strong>{count}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}><Users size={15} strokeWidth={1.75} style={{ color: C.amber }} /> Trials travados há mais de 48h</h2>
            {metrics.stuckTrials.length === 0 ? (
              <p style={{ fontSize: 12, color: C.textMuted }}>Nenhum trial travado.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 300, overflowY: "auto" }}>
                {metrics.stuckTrials.map((t, i) => (
                  <div key={i} style={{ fontSize: 12.5, padding: "8px 12px", background: C.cardAlt, borderRadius: 8, border: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ wordBreak: "break-all" }}>{t.email}</span>
                    <span style={{ color: C.textMuted, whiteSpace: "nowrap" }}>{t.etapa}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.textMuted }}>
          <Activity size={14} strokeWidth={1.75} />
          <span>{metrics.users} profissional(is) com eventos · {events.length} eventos registrados.</span>
        </div>
      </div>
    </div>
  );
}
