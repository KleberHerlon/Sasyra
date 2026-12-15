import { extractClinicalEntities, detectKB, detectMultipleKB, detectLocalDor, resolveKBWithTests } from "../../utils/clinicalDetection.js";
import { KB, EVIDENCE } from "../../data/orthoKnowledgeBase.js";
import { generateOrthoCIF, generateNeuroCIF, generateCardioCIF } from "../../data/cifEngine.js";
import { evaluateRedFlags } from "../clinical/flagsEngine.js";
import { SCIENTIFIC_PORTALS } from "./promptRegistry.js";

function extractField(summaryText, labelRegex) {
  if (!summaryText) return "";
  const m = summaryText.match(labelRegex);
  return m ? m[1].trim() : "";
}

function parseEvaFromText(text = "") {
  const m = text.match(/EVA\s*(?:mov(?:imento)?|dor)?\s*[:=]?\s*(\d{1,2})/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
}

function parseNumberMetric(text = "", regex) {
  const m = text.match(regex);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Gera análise clínica determinística baseada em conhecimento validado (PBE + CIF 4 domínios)
 * quando o provedor externo de IA oscila ou encontra indisponibilidade de saldo/rede.
 * Nunca inventa DOIs, autores ou estudos; cita exclusivamente os portais permitidos e regras clínicas reais.
 */
export function buildClinicalFallbackAnalysis({
  moduleId = "ortopedica",
  specialty = "fisioterapia",
  language = "pt-BR",
  patientName = "Paciente",
  queixa = "",
  summaryText = "",
  snapshot = null,
  reason = "",
} = {}) {
  void specialty;
  const isEnglish = String(language).toLowerCase().startsWith("en");
  const normalizedComplaint =
    queixa ||
    extractField(summaryText, /Queixa(?:\s+principal)?\s*:\s*([^\n]+)/i) ||
    snapshot?.conditions?.[0]?.label ||
    summaryText.slice(0, 180);

  const entities = extractClinicalEntities(normalizedComplaint + "\n" + summaryText);
  const detectedRegions = detectLocalDor(normalizedComplaint + " " + summaryText);
  const primaryKey = detectKB(normalizedComplaint + " " + summaryText);
  const allKeys = detectMultipleKB(normalizedComplaint + " " + summaryText);
  const kbResolved = primaryKey ? resolveKBWithTests(primaryKey, KB) : null;
  const evidenceEntry = primaryKey ? EVIDENCE[primaryKey] : null;

  const evaMov = parseEvaFromText(summaryText) ?? parseEvaFromText(normalizedComplaint) ?? 5;
  const combinedText = `${normalizedComplaint}\n${summaryText}`;

  let cifList = [];
  let specialtyLabel = "Fisioterapia Ortopédica";
  let portals = SCIENTIFIC_PORTALS.geralMusculoesqueletica;
  let recommendedScales = evidenceEntry?.escalas || ["EVA / NPRS", "Escala Funcional Específica do Paciente (PSFS)"];
  let suggestedTests = kbResolved?.tests || [];

  if (moduleId === "neurologica" || moduleId === "neurofuncional" || /\b(ave|avc|hemipares|parkinson|ashworth|bbs|mif)\b/i.test(combinedText)) {
    specialtyLabel = isEnglish ? "Neurofunctional Physical Therapy" : "Fisioterapia Neurofuncional";
    portals = SCIENTIFIC_PORTALS.neurofuncional;
    const masVal = parseNumberMetric(combinedText, /MAS\s*[:=]?\s*(\d)/i);
    const bbsVal = parseNumberMetric(combinedText, /BBS\s*[:=]?\s*(\d{1,2})/i);
    const mifVal = parseNumberMetric(combinedText, /MIF\s*[:=]?\s*(\d{1,3})/i);
    cifList = generateNeuroCIF({
      evaMov: parseEvaFromText(combinedText) ?? 0,
      tono: masVal !== null ? `MAS ${masVal}` : (/espastic/i.test(combinedText) ? "Hipertonia espástica" : "Normal"),
      tipoMarcha: /marcha|ceifante|hemipl/i.test(combinedText) ? ["Ceifante / Hemiplégica"] : [],
      forcaNeuro: /hemipares|paresia|fraqueza/i.test(combinedText) ? { hemicorpo: 3 } : {},
      masResult: masVal !== null ? { maxScore: masVal } : null,
      bbsResult: bbsVal !== null ? { total: bbsVal } : null,
      mifResult: mifVal !== null ? { total: mifVal } : null,
      avdsNeuro: /avd|vestir|banho|transfer/i.test(combinedText) ? ["Transferências", "Vestuário", "Deambulação"] : ["Deambulação"],
      conditionKey: /avc|ave|hemipares/i.test(combinedText) ? "avc" : "neuro",
    });
    recommendedScales = ["Escala Modificada de Ashworth (MAS)", "Berg Balance Scale (BBS)", "MIF / Índice de Barthel", "Fugl-Meyer", "Timed Up and Go (TUG)"];
    suggestedTests = [
      { name: "Teste de Equilíbrio de Berg (BBS)", video: "https://www.youtube.com/results?search_query=fisioterapia+berg+balance+scale" },
      { name: "Timed Up and Go (TUG)", video: "https://www.youtube.com/results?search_query=fisioterapia+timed+up+and+go" },
      { name: "Manobra de Mingazzini / Barré", video: "https://www.youtube.com/results?search_query=teste+mingazzini+barre+fisioterapia" },
    ];
  } else if (moduleId === "cardioRespiratoria" || moduleId === "cardiorespiratorio" || /\b(dpoc|tc6m|nyha|borg|vef1|espirometr|dispneia|spo2)\b/i.test(combinedText)) {
    specialtyLabel = isEnglish ? "Cardiorespiratory Physical Therapy" : "Fisioterapia Cardiorrespiratória";
    portals = SCIENTIFIC_PORTALS.cardiorrespiratoriaBrasil;
    const tc6mPct = parseNumberMetric(combinedText, /TC6M[^\n]*?(\d{2,3})\s*%/i);
    const vef1Pct = parseNumberMetric(combinedText, /VEF1[^\n]*?(\d{2,3})\s*%/i);
    const borgVal = parseNumberMetric(combinedText, /Borg\s*[:=]?\s*(\d{1,2})/i);
    const spo2Val = parseNumberMetric(combinedText, /SpO2\s*[:=]?\s*(\d{2,3})/i);
    const nyhaMatch = combinedText.match(/NYHA\s*(?:Classe\s*)?(IV|III|II|I)/i);
    cifList = generateCardioCIF({
      evaMov: parseEvaFromText(combinedText) ?? 0,
      sintomas: [
        /dispneia|falta de ar/i.test(combinedText) ? "Dispneia" : null,
        /tosse|secre[çc][ãa]o/i.test(combinedText) ? "Tosse" : null,
        /fadiga|cansa[çc]o/i.test(combinedText) ? "Fadiga" : null,
      ].filter(Boolean),
      limitacoes: ["Deambular", "Subir escadas", "Exercício físico"],
      tc6mPct,
      vef1Pct,
      borg: borgVal,
      spo2: spo2Val,
      nyha: nyhaMatch ? nyhaMatch[1] : "",
      conditionKey: /dpoc/i.test(combinedText) ? "dpoc" : "cardio",
    });
    recommendedScales = ["TC6M (Enright & Sherrill)", "Escala de Dispneia mMRC", "Borg CR10", "Classificação Funcional NYHA", "MLHFQ"];
    suggestedTests = [
      { name: "Teste de Caminhada de 6 Minutos (TC6M)", video: "https://www.youtube.com/results?search_query=fisioterapia+teste+caminhada+6+minutos" },
      { name: "Avaliação de PImáx / PEmáx (Manovacuometria)", video: "https://www.youtube.com/results?search_query=fisioterapia+manovacuometria+pimax" },
      { name: "Espirometria e Pico de Fluxo Expiratório", video: "https://www.youtube.com/results?search_query=fisioterapia+espirometria+dpoc" },
    ];
  } else {
    specialtyLabel = isEnglish ? "Orthopedic Physical Therapy" : "Fisioterapia Ortopédica";
    portals = SCIENTIFIC_PORTALS.geralMusculoesqueletica;
    const avdsDetected = [];
    if (/escada/i.test(combinedText)) avdsDetected.push("Subir escadas");
    if (/andar|marcha|deambul/i.test(combinedText)) avdsDetected.push("Andar");
    if (/esporte|corrida|futebol|treino/i.test(combinedText)) avdsDetected.push("Esporte");
    if (avdsDetected.length === 0) avdsDetected.push("Andar", "Subir escadas");

    const gonioMock = [];
    const romMatch = combinedText.match(/(\d{2,3})\s*°\s*\/\s*(\d{2,3})\s*°/);
    if (romMatch) {
      gonioMock.push({ joint: detectedRegions[0] || "Joelho", movement: "Flexão", value: Number(romMatch[1]), ref: Number(romMatch[2]) });
    }
    const mrcMatch = combinedText.match(/MRC\s*[:=]?\s*(\d)/i);
    const forcaMock = mrcMatch ? [{ muscle: "segmento", value: mrcMatch[1] }] : [];

    cifList = generateOrthoCIF({
      evaMov,
      avds: avdsDetected,
      localDor: detectedRegions.length > 0 ? detectedRegions : ["Joelho D"],
      gonio: gonioMock,
      forca: forcaMock,
      queixaKeys: allKeys.length > 0 ? allKeys : (primaryKey ? [primaryKey] : []),
    });
  }

  const redFlagEval = evaluateRedFlags(
    /cauda equina|spo2\s*<\s*88|angina em repouso|glasgow\s*<\s*13|fratura/i.test(combinedText)
      ? ["Sinal clínico de alerta detectado no resumo"]
      : [],
    moduleId
  );

  const cifFormatted = cifList.length > 0
    ? cifList.map(c => `${c.formatted} (${c.desc})`).join("; ")
    : "b280.2 (Sensação de dor); s770.2 (Estruturas musculoesqueléticas); d450.2 (Andar); e355+3 (Profissionais da saúde)";

  const acronymsText = entities.acronyms?.length > 0
    ? entities.acronyms.map(a => `${a.acronym} = ${a.meaning}`).join(" | ")
    : "Nenhuma sigla adicional destacada";

  const testsBlock = suggestedTests.length > 0
    ? suggestedTests.slice(0, 5).map(t => `  - ${t.name}${t.video ? ` (Vídeo demonstrativo: ${t.video})` : ""}`).join("\n")
    : "  - Avaliação funcional e testes provocativos específicos conforme segmento e lateralidade detectados";

  const goldConduct = kbResolved?.goldStandard
    || "Conduta baseada em consenso clínico fisioterapêutico: controle álgico e edematoso inicial, restauração progressiva de ADM e controle motor, fortalecimento resistido graduado, treino funcional específico da tarefa e educação do paciente.";

  const text = isEnglish
    ? [
        `[LOCAL CLINICAL CONTINGENCY MODE — External AI Provider Temporarily Unavailable${reason ? `: ${reason}` : ""}]`,
        `Patient: ${patientName} | Specialty: ${specialtyLabel}`,
        "",
        "1. FUNCTIONAL PHYSICAL THERAPY DIAGNOSIS & 4-DOMAIN WHO ICF",
        `- Primary Presentation: ${normalizedComplaint || "Clinical condition under evaluation"}`,
        `- Detected Entities & Laterality: ${entities.laterality || "As recorded"} | Segments: ${detectedRegions.join(", ") || "Per clinical record"} | Acronyms: ${acronymsText}`,
        `- Official 4-Domain ICF (b, s, d, e): ${cifFormatted}`,
        "",
        "2. SAFETY ALERTS (RED FLAGS / YELLOW FLAGS)",
        `- ${redFlagEval.urgentReferral ? redFlagEval.bannerMessage : "No immediate acute Red Flags detected in structured text; maintain continuous monitoring of vital signs, neurological status, and load response."}`,
        "",
        "3. RECOMMENDED CLINICAL TESTS & VALIDATED SCALES",
        `- Scales: ${recommendedScales.join(", ")}`,
        "- Specific Tests & Demonstration Videos:",
        testsBlock,
        "",
        "4. STRUCTURED EVIDENCE-BASED CARE PLAN",
        `- Phase 1 (Weeks 1–2): Symptom modulation, patient education, safe ROM/respiratory hygiene, and low-load isometric/motor control activation.`,
        `- Phase 2 (Weeks 3–6): Progressive resistance / task-oriented training or aerobic conditioning guided by symptoms, RPE/Borg and functional milestones.`,
        `- Phase 3 (Weeks 7+): Return-to-function / ADLs / RTS criteria verification and secondary prevention.`,
        `- Clinical Reference Summary: ${goldConduct}`,
        "",
        "5. AUTHORIZED SCIENTIFIC PORTALS & ANTI-HALLUCINATION NOTICE",
        `- Portals applicable to this specialty: ${portals.join(", ")}.`,
        "- Note: Generated by SASYRA's deterministic clinical engine (Intervention based on clinical physical therapy consensus; no fabricated DOIs or citations).",
      ].join("\n")
    : [
        `[MODO DE CONTINGÊNCIA CLÍNICA LOCAL — Provedor Externo de IA Temporariamente Indisponível${reason ? `: ${reason}` : ""}]`,
        `Paciente: ${patientName} | Especialidade: ${specialtyLabel}`,
        "",
        "1. HIPÓTESE DIAGNÓSTICA FUNCIONAL & CIF (OMS / COFFITO — 4 DOMÍNIOS)",
        `- Quadro clínico analisado: ${normalizedComplaint || "Condição funcional em avaliação"}`,
        `- Varredura Semântica: Lateralidade = ${entities.laterality || "Conforme prontuário"} | Segmentos = ${detectedRegions.join(", ") || "Conforme exame"} | Siglas = ${acronymsText}`,
        `- Classificação CIF (b, s, d, e): ${cifFormatted}`,
        "",
        "2. ALERTAS DE SEGURANÇA (RED FLAGS / YELLOW FLAGS)",
        `- ${redFlagEval.urgentReferral ? redFlagEval.bannerMessage : "Sem Red Flags agudas explícitas no resumo textual; monitorar resposta sintomática, sinais vitais e sinais neurológicos durante toda a evolução."}`,
        "",
        "3. TESTES CLÍNICOS SUGERIDOS (COM VÍDEOS) & ESCALAS VALIDADAS",
        `- Escalas recomendadas: ${recommendedScales.join(", ")}`,
        "- Testes específicos alinhados à queixa/lateralidade:",
        testsBlock,
        "",
        "4. PLANO DE TRATAMENTO BASEADO EM EVIDÊNCIAS (EM FASES)",
        "- Fase 1 (Semanas 1–2 — Proteção, Modulação Álgica e Controle Inicial): Educação ao paciente, controle de sintomas/carga, ganho progressivo de ADM ou higiene brônquica/controle respiratório e ativação neuromuscular segura.",
        "- Fase 2 (Semanas 3–6 — Ganho de Força, Capacidade Funcional e Tolerância ao Esforço): Progressão de carga resistida / treino orientado à tarefa ou condicionamento aeróbico monitorado por EVA, Borg e FC/SpO2.",
        "- Fase 3 (Semanas 7+ — Retorno Funcional / RTS e Prevenção de Recidivas): Treino de gestos funcionais/esportivos ou autonomia domiciliar com critérios objetivos de alta.",
        `- Síntese Padrão-Ouro Local: ${goldConduct}`,
        "",
        "5. PORTAIS CIENTÍFICOS DE REFERÊNCIA & TRANSPARÊNCIA",
        `- Portais permitidos para esta especialidade: ${portals.join(", ")}.`,
        "- Nota: Síntese gerada em contingência determinística pelo motor PBE do SASYRA (Conduta baseada em consenso clínico fisioterapêutico; zero citações ou DOIs inventados).",
      ].join("\n");

  return {
    text,
    inputTokens: 0,
    outputTokens: 0,
    model: "sasyra-clinical-contingency-v1",
    fallback: true,
    providerError: reason || undefined,
    cif: cifList,
    portals,
  };
}
