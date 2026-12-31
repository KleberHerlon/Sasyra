import { classifyEvaPain } from "../scales/evaStandard";

/**
 * Resumo clínico interno (escrito + roteiro falado de 25–40s) do paciente.
 * Ferramenta interna de preparo rápido pré-atendimento para o fisioterapeuta:
 * - Zero menção a IA, sugestão de IA ou origem interna.
 * - Não é exportado para relatório final, PDF, WhatsApp ou TXT sem ação explícita.
 */

const MODULE_NAME_PT = {
  ortopedica: "Ortopedia",
  neurologica: "Neurofuncional",
  cardioRespiratoria: "Cardiorrespiratória",
};

function shortDate(iso) {
  if (!iso) return "";
  const s = String(iso);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }
  return s;
}

function stripTrailingDot(str) {
  return String(str || "").trim().replace(/\.+$/, "");
}

function toIsoDate(raw) {
  if (!raw) return "";
  const s = String(raw).trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

export function buildPatientClinicalSummary({
  patient = {},
  moduleId = "ortopedica",
  assessment = null,
  logs = [],
  summaryGeneratedAt = null,
} = {}) {
  const nome = patient?.nome || "Paciente";
  const modLabel = MODULE_NAME_PT[moduleId] || moduleId || "Fisioterapia";
  const queixa = assessment?.queixa || assessment?.complaint || patient?.queixa || "";
  const tempoDor = assessment?.tempoDor || assessment?.duracao || "";
  const evaMov = assessment?.evaMov ?? assessment?.eva ?? null;
  const evaInfo = evaMov != null ? classifyEvaPain(evaMov, "pt-BR") : null;

  const limitacoes = assessment?.avds || assessment?.funcao || assessment?.limitacoes || "";
  const objTrat = assessment?.objTrat || assessment?.objetivo || "";
  const comorbidades = Array.isArray(assessment?.comorbid) ? assessment.comorbid.filter(Boolean) : [];
  const redFlags = Array.isArray(assessment?.redFlags)
    ? assessment.redFlags.filter(Boolean)
    : (Array.isArray(patient?.redFlags) ? patient.redFlags.filter(Boolean) : []);

  const scales = Array.isArray(assessment?.scales)
    ? assessment.scales
    : (Array.isArray(assessment?.assessmentScales) ? assessment.assessmentScales : []);
  const scalesSummary = scales
    .slice(0, 3)
    .map((s) => {
      const name = s.shortName || s.scale || s.name || "";
      const score = s.raw != null && s.max != null ? `${s.raw}/${s.max}` : (s.pct != null ? `${s.pct}%` : "");
      return name ? (score ? `${name}: ${score}` : name) : "";
    })
    .filter(Boolean)
    .join(" · ");

  const todayIso = new Date().toISOString().slice(0, 10);
  const sortedLogs = [...(Array.isArray(logs) ? logs : [])]
    .filter((l) => {
      const d = toIsoDate(l?.data || l?.date || l?.recordedAt);
      return !d || d <= todayIso;
    })
    .sort((a, b) =>
      toIsoDate(a?.data || a?.date || a?.recordedAt).localeCompare(toIsoDate(b?.data || b?.date || b?.recordedAt))
    );
  const lastLog = sortedLogs.length > 0 ? sortedLogs[sortedLogs.length - 1] : null;
  const firstLog = sortedLogs.length > 1 ? sortedLogs[0] : null;

  let deltaText = "";
  const baseEva = assessment?.evaMov ?? firstLog?.eva ?? null;
  const currentEva = (lastLog?.eva !== undefined && lastLog?.eva !== null && lastLog?.eva !== "")
    ? lastLog.eva
    : evaMov;
  const currentEvaInfo = currentEva != null && currentEva !== "" ? classifyEvaPain(currentEva, "pt-BR") : evaInfo;
  if (baseEva != null && currentEva != null && Number.isFinite(Number(baseEva)) && Number.isFinite(Number(currentEva))) {
    const diff = Number(currentEva) - Number(baseEva);
    if (diff < 0) deltaText = `Redução de ${Math.abs(diff)} pontos na EVA (${baseEva} → ${currentEva})`;
    else if (diff > 0) deltaText = `Aumento de ${diff} pontos na EVA (${baseEva} → ${currentEva})`;
    else deltaText = `EVA estável em ${currentEva}/10`;
  }

  const nextStep = lastLog?.metas || lastLog?.proximosPassos || assessment?.objTrat || "";
  const lastClinicalUpdate = lastLog?.recordedAt || lastLog?.updatedAt || assessment?.updatedAt || assessment?.createdAt || null;
  const updatedAt = new Date().toISOString();
  const isOutdated = Boolean(
    summaryGeneratedAt &&
    lastClinicalUpdate &&
    new Date(lastClinicalUpdate).getTime() > new Date(summaryGeneratedAt).getTime()
  );

  const lines = [
    `${nome} (${modLabel})`,
    queixa ? `Queixa principal: ${stripTrailingDot(queixa)}${tempoDor ? ` (${stripTrailingDot(tempoDor)})` : ""}.` : null,
    currentEvaInfo ? `Dor atual (EVA): ${currentEvaInfo.value}/10 — ${currentEvaInfo.level}.` : null,
    limitacoes ? `Limitações funcionais: ${stripTrailingDot(limitacoes)}.` : null,
    scalesSummary ? `Escalas: ${scalesSummary}.` : null,
    comorbidades.length > 0 ? `Comorbidades: ${comorbidades.join(", ")}.` : null,
    redFlags.length > 0 ? `Alertas clínicos: ${redFlags.join(", ")}.` : null,
    lastLog
      ? `Última sessão (${shortDate(lastLog.data || lastLog.recordedAt)}): ${stripTrailingDot(lastLog.evolucao || lastLog.resposta || "registrada")}.`
      : "Nenhuma sessão de evolução registrada ainda.",
    deltaText ? `Evolução: ${stripTrailingDot(deltaText)}.` : null,
    objTrat ? `Objetivo atual: ${stripTrailingDot(objTrat)}.` : null,
    nextStep ? `Próximo passo planejado: ${stripTrailingDot(nextStep)}.` : null,
  ].filter(Boolean);

  // Roteiro falado curto (~25–40s em português claro, ~65–105 palavras)
  const spokenParts = [
    `Resumo pré-atendimento de ${nome}, módulo ${modLabel}.`,
    queixa ? `Queixa principal: ${stripTrailingDot(queixa)}${tempoDor ? `, há ${stripTrailingDot(tempoDor)}` : ""}.` : "Avaliação inicial em andamento.",
    currentEvaInfo ? `Dor atual pela EVA em ${currentEvaInfo.value} de 10, classificada como ${currentEvaInfo.level.toLowerCase()}.` : null,
    scalesSummary ? `Escalas registradas: ${scalesSummary}.` : null,
    redFlags.length > 0 ? `Atenção para alertas clínicos: ${redFlags.slice(0, 2).join(" e ")}.` : null,
    lastLog ? `Última sessão em ${shortDate(lastLog.data || lastLog.recordedAt)}${deltaText ? `, com ${stripTrailingDot(deltaText).toLowerCase()}` : ""}.` : null,
    nextStep ? `Próximo passo planejado: ${stripTrailingDot(nextStep)}.` : (objTrat ? `Objetivo atual: ${stripTrailingDot(objTrat)}.` : null),
  ].filter(Boolean);

  const spokenScript = spokenParts.join(" ").replace(/\s+/g, " ").trim();
  const wordCount = spokenScript.split(/\s+/).filter(Boolean).length;
  const estimatedSeconds = Math.max(15, Math.min(45, Math.round((wordCount / 2.4))));

  return {
    patientId: patient?.id || null,
    patientName: nome,
    moduleId,
    moduleLabel: modLabel,
    queixa,
    tempoDor,
    evaInfo,
    limitacoes,
    scalesSummary,
    comorbidades,
    redFlags,
    lastSessionDate: lastLog ? shortDate(lastLog.data || lastLog.recordedAt) : null,
    deltaText,
    objTrat,
    nextStep,
    writtenText: lines.join("\n"),
    spokenScript,
    estimatedSeconds,
    updatedAt,
    lastClinicalUpdate,
    isOutdated,
  };
}

export function isSpeechSynthesisAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

export function speakPatientSummary(text, { onStart, onEnd, onError } = {}) {
  const friendlyMsg = "Não foi possível tocar o áudio neste aparelho. Leia o resumo abaixo.";
  if (!isSpeechSynthesisAvailable()) {
    const err = { supported: false, reason: friendlyMsg };
    onError?.(err);
    return err;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const speakNow = () => {
      try {
        const utter = new window.SpeechSynthesisUtterance(String(text || ""));
        utter.lang = "pt-BR";
        utter.rate = 1.0;
        const voices = synth.getVoices?.() || [];
        const ptVoice = voices.find((v) => /pt[-_]?BR/i.test(v.lang)) || voices.find((v) => /^pt/i.test(v.lang));
        if (ptVoice) utter.voice = ptVoice;
        utter.onstart = () => onStart?.();
        utter.onend = () => onEnd?.();
        utter.onerror = () => onError?.({ supported: true, reason: friendlyMsg });
        synth.speak(utter);
      } catch {
        onError?.({ supported: false, reason: friendlyMsg });
      }
    };
    const voices = synth.getVoices?.() || [];
    if (voices.length === 0 && typeof synth.addEventListener === "function") {
      let fired = false;
      const timer = setTimeout(() => {
        if (!fired) { fired = true; speakNow(); }
      }, 250);
      synth.addEventListener("voiceschanged", () => {
        if (!fired) { fired = true; clearTimeout(timer); speakNow(); }
      }, { once: true });
    } else {
      speakNow();
    }
    return { supported: true };
  } catch {
    const err = { supported: false, reason: friendlyMsg };
    onError?.(err);
    return err;
  }
}

export function pauseOrResumePatientSpeech() {
  if (!isSpeechSynthesisAvailable()) return null;
  if (window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    return "playing";
  }
  if (window.speechSynthesis.speaking) {
    window.speechSynthesis.pause();
    return "paused";
  }
  return "idle";
}

export function stopPatientSpeech() {
  if (!isSpeechSynthesisAvailable()) return;
  try { window.speechSynthesis.cancel(); } catch {}
}
