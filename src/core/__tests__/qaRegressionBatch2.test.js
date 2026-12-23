import { describe, it, expect, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import { resolve } from "path";
import { readSavedAIAnalysis, saveAIAnalysisResult } from "../ai/aiService";
import { detectLocalDor, extractClinicalEntities, genDCSuggestion } from "../../utils/clinicalDetection";
import SCALES from "../../scales";
import ScalePickerDropdown, { resolveScale } from "../../components/ScalePickerDropdown";
import {
  buildModuleReportHTML,
  buildSessionFieldRows,
  escapeHtml,
  formatDateBR,
  formatDecimalBR,
  formatScaleScore,
  renderClinicalAiToHtml,
  resolveScaleInterpretation,
  sanitizeAiForReport,
  sanitizeGlasgowInText,
  sessaoLabel,
  todayBR,
} from "../reports/reportSanitizer";
import ClinicalAiFormattedText from "../../components/ClinicalAiFormattedText";
import { getSystemPromptForSpecialty } from "../ai/promptRegistry";
import { buildReportWhatsAppText } from "../../utils/whatsappShare";
import { AI_CLINICAL_DISCLAIMER_EN, AI_CLINICAL_DISCLAIMER_PT } from "../../config/site";
import Agenda from "../../screens/Agenda";
import i18n from "../../i18n";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

describe("Regressão Lote 2 — Isolamento IA, BodyMap, NPRS/ASES, Agenda Mês, GCS Legado e EN Completo", () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
  });

  it("1) Isolamento de análise IA: paciente novo e avaliação nova não herdam análise antiga", () => {
    const sampleAnalysis = "# Resumo do caso\n- Dor lombar crônica.\n\n# Conduta e plano de tratamento\n- Controle motor.";
    for (const mod of ["ortopedica", "neuro", "cardiorespiratorio"]) {
      saveAIAnalysisResult(mod, "patient-A", sampleAnalysis, { assessmentId: 101 });
      expect(readSavedAIAnalysis(mod, "patient-A", null, 101)).toBe(sampleAnalysis);
      expect(readSavedAIAnalysis(mod, "patient-A", null, 202)).toBe("");
      expect(readSavedAIAnalysis(mod, "patient-B-novo")).toBe("");
      expect(readSavedAIAnalysis(mod, "")).toBe("");
    }
  });

  it("2) Sugestão automática da queixa/body map com apenas Ombro D marcado nunca cita Cabeça nem Braço", () => {
    const queixa = "Dor na cabeça longa do bíceps e impacto no ombro direito";
    expect(detectLocalDor("Dor na cabeça do úmero direito")).not.toContain("Cabeça");

    const entities = extractClinicalEntities(queixa);
    const suggestion = genDCSuggestion(entities, ["Ombro D"]);
    expect(suggestion).toContain("Ombro D");
    expect(suggestion).not.toMatch(/Cabe[çc]a/i);
    expect(suggestion).not.toMatch(/Bra[çc]o/i);
    expect(suggestion).not.toContain("Ombro E");
  });

  it("3) Relatório Orto: NPRS nunca exibe 'null%' (exibe 8/10) e ASES mantém coerência", () => {
    const nprsNew = { scale: "nprs", shortName: "NPRS", scaleName: "Numeric Pain Rating Scale (NPRS)", raw: 8, max: 10, pct: null, interpretation: "Dor intensa" };
    const nprsLegacy = { scale: "nprs", shortName: "NPRS", raw: 8, pct: null };
    expect(formatScaleScore(nprsNew)).toBe("8/10");
    expect(formatScaleScore(nprsLegacy)).toBe("8/10");
    expect(formatScaleScore(nprsNew)).not.toContain("null%");

    const asesScale = SCALES["ASES (American Shoulder and Elbow Surgeons)"];
    const calc = asesScale.calculate({
      ases_dor: 4,
      ases_func_coat: 3, ases_func_sleep: 3, ases_func_back: 3, ases_func_toilet: 3,
      ases_func_comb: 3, ases_func_reach: 3, ases_func_lift: 3, ases_func_carry: 3,
      ases_func_throw: 3, ases_func_overhead: 3, ases_func_heavy: 3, ases_func_sport: 3,
    });
    expect(calc.raw).toBe(43);
    expect(calc.max).toBe(100);
    expect(calc.pct).toBe(43);
    expect(calc.formulaVersion).toBe(2);

    const asesLegacySaved = { scale: "ases", shortName: "ASES", scaleName: "ASES (American Shoulder and Elbow Surgeons)", raw: 40, max: null, maxRaw: 58, pct: 69, interpretation: "Moderado" };
    expect(formatScaleScore(asesLegacySaved)).toBe("69% (40/58 pts)");
    const asesV2Saved = { scale: "ases", shortName: "ASES", scaleName: "ASES (American Shoulder and Elbow Surgeons)", raw: 43, max: 100, pct: 43, formulaVersion: 2, interpretation: "Ruim" };
    expect(formatScaleScore(asesV2Saved)).toBe("43%");

    const html = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Ortopédica",
      patientName: "João Orto",
      scales: [nprsNew, asesLegacySaved],
    });
    expect(html).toContain("8/10");
    expect(html).toContain("69% (40/58 pts)");
    expect(html).not.toContain("null%");
  });

  it("4) Agenda mês exibe nome legível do evento fictício sem truncar para 1 letra e com nome completo no hover/toque", () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    globalThis.localStorage.setItem(
      "sasyra_appointments",
      JSON.stringify([
        {
          id: "appt-test-1",
          patientId: 101,
          patientName: "Maria Fernanda Oliveira",
          date: todayIso,
          start: "09:00",
          end: "09:50",
          type: "avaliacao",
          status: "agendado",
        },
      ])
    );

    const html = renderToStaticMarkup(
      createElement(Agenda, {
        patients: [{ id: 101, nome: "Maria Fernanda Oliveira" }],
        onNavigateToPatient: () => {},
        onNavigate: () => {},
        initialView: "month",
      })
    );
    expect(html).toContain("Maria Fernanda Oliveira");
    expect(html).toContain("title=\"Maria Fernanda Oliveira (09:00–09:50)\"");
    expect(html).toContain("minmax(0, 1fr)");
  });

  it("5) Neuro Express legado: GCS/Glasgow > 15 (ex. 'GCS 26 pontos') é exibido <= 15/15 sem reescrever o registro original", () => {
    const originalRecord = {
      queixa: "AVE isquêmico com Glasgow 18/15 na admissão e GCS: 20 em evolução antiga",
      evolucao: "Paciente estável, Escala de Coma de Glasgow: 17 pontos.",
      achado: "GCS 26 pontos na triagem express",
    };
    const sanitized = sanitizeGlasgowInText(originalRecord.queixa, 14);
    expect(sanitized).toContain("Glasgow 14/15");
    expect(sanitized).toContain("GCS: 14/15");
    expect(sanitized).not.toMatch(/18\/15|20/);
    expect(sanitizeGlasgowInText(originalRecord.achado, 15)).toBe("GCS 15/15 pontos na triagem express");
    // Registro original intacto
    expect(originalRecord.queixa).toContain("18/15");
    expect(originalRecord.achado).toContain("26 pontos");

    const html = buildModuleReportHTML({
      moduleLabel: "Neurofuncional",
      patientName: "Carlos Neuro",
      clinicalData: {
        queixa: originalRecord.queixa,
        examFindings: [["Achados", originalRecord.achado]],
      },
      scales: [{ scale: "gcs", shortName: "GCS", score: 26, max: 26, classification: "Sem rebaixamento do nível de consciência" }],
      logs: [{ data: "2026-12-20", eva: 2, evolucao: originalRecord.evolucao }],
    });
    expect(html).not.toMatch(/Glasgow\s*1[6-9]|Glasgow\s*2\d|GCS\s*26|18\/15|17\s*pontos/i);
    expect(html).toContain("15/15");
  });

  it("6) EN completo sem quebrar PT-BR: relatórios, datas, números, testes e WhatsApp em inglês e PT-BR íntegro", () => {
    expect(formatDateBR("2026-12-21", "en")).toBe("12/21/2026");
    expect(formatDateBR("2026-12-21", "pt-BR")).toBe("21/12/2026");
    expect(formatDecimalBR("72,5", 1, "en")).toBe("72.5");
    expect(formatDecimalBR("72.5", 1, "pt-BR")).toBe("72,5");
    expect(sessaoLabel(1, "en")).toBe("1 session");
    expect(sessaoLabel(2, "en")).toBe("2 sessions");
    expect(sessaoLabel(2, "pt-BR")).toBe("2 sessões");

    const commonArgs = {
      patientName: "Alice Smith",
      patient: { nome: "Alice Smith", dataNasc: "1990-05-10", sexo: "Feminino", profissao: "Fisioterapeuta", peso: 65.5, altura: "1,72" },
      professional: { nome: "Dr. Bob", crefito: "CREFITO-12345" },
      clinicalData: {
        queixa: "Shoulder pain",
        tests: { fingerToNose: "Positivo", neer: "Positivo" },
        gasometria: [["Equilíbrio ácido-base", "Normal (pH 7,42)"]],
        examFindings: [["Suporte", "Sem suporte"]],
      },
      pain: { evaMov: 7, evaRep: 2, localDor: ["Ombro D"] },
      scales: [
        { scale: "nprs", shortName: "NPRS", raw: 7, max: 10, classification: "Dor intensa" },
        { scale: "ases", shortName: "ASES", raw: 40, maxRaw: 58, pct: 69, classification: "Moderado" },
        { scale: "gcs", shortName: "GCS", score: 15, max: 15, classification: "Sem rebaixamento" },
        { scale: "bbs", shortName: "BBS", score: 52, max: 56, classification: "Baixo risco" },
      ],
      cifList: [{ code: "b28016", qualifier: "2", formatted: "b28016.2", desc: "Pain in joints" }],
      logs: [{ data: "2026-12-21", eva: 5, procedimentos: ["Mobilization"], resposta: "Normal", evolucao: "Improved ROM" }],
      aiRes: "# Clinical Summary\n- Shoulder impingement.",
    };

    const htmlEn = buildModuleReportHTML({ ...commonArgs, moduleLabel: "Orthopedic Physical Therapy", language: "en" });
    expect(htmlEn).toContain('<html lang="en">');
    expect(htmlEn).toContain("Patient Information");
    expect(htmlEn).toContain("05/10/1990");
    expect(htmlEn).toContain("65.5 kg");
    expect(htmlEn).toContain("1.72 cm");
    expect(htmlEn).toContain("7.42");
    expect(htmlEn).toContain("Finger-to-Nose Test");
    expect(htmlEn).toContain("Neer Impingement Test");
    expect(htmlEn).toContain("Positive");
    expect(htmlEn).toContain("Right Shoulder");
    expect(htmlEn).toContain("Severe pain");
    expect(htmlEn).toContain("Moderate");
    expect(htmlEn).toContain("No impairment");
    expect(htmlEn).toContain("Low risk");
    expect(htmlEn).toContain("No support");
    expect(htmlEn).not.toContain("AI Support");
    expect(htmlEn).not.toContain("Artificial Intelligence");
    expect(htmlEn).not.toMatch(/Moderado|Sem rebaixamento|Baixo risco|Sem suporte|7,42|1,72|Dados do Paciente|Avaliação da Dor|Histórico de Sessões|Fisioterapeuta Responsável|Nenhum sinal de alerta|Sistema de Assistência|Documento gerado em/);

    const waEn = buildReportWhatsAppText({ ...commonArgs, moduleLabel: "Orthopedic Physical Therapy", language: "en" });
    expect(waEn).toContain("Physical Therapy Report");
    expect(waEn).toContain("Applied Clinical Scales");
    expect(waEn).toContain("7/10");
    expect(waEn).not.toContain("Artificial Intelligence");
    expect(waEn).not.toMatch(/Queixa Principal|Escalas Clínicas Aplicadas|Fisioterapeuta Responsável/);

    const htmlPt = buildModuleReportHTML({ ...commonArgs, moduleLabel: "Fisioterapia Ortopédica", language: "pt-BR" });
    expect(htmlPt).toContain('<html lang="pt-BR">');
    expect(htmlPt).toContain("Dados do Paciente");
    expect(htmlPt).toContain("10/05/1990");
    expect(htmlPt).not.toContain("Inteligência Artificial");
    expect(htmlPt).not.toContain("Apoio IA");

    // Sem chaves cruas no bundle PT-BR
    expect(i18n.t("moduleData.ortopedica.sections.aiAnalysis", { lng: "pt-BR" })).not.toBe("moduleData.ortopedica.sections.aiAnalysis");
    expect(i18n.t("moduleData.ortopedica.sections.aiAnalysis", { lng: "en" })).not.toBe("moduleData.ortopedica.sections.aiAnalysis");
  });

  it("7) BodyMap manual (sem regiões não clicadas), ASES 43/100 único ('Ruim'/'Poor') e data em America/Sao_Paulo", () => {
    // 1) BodyMap manual: "cabeça do bíceps" / "ombro direito" nunca cita Cabeça nem Braço
    expect(detectLocalDor("Dor na cabeça do bíceps")).not.toContain("Cabeça");
    const ent = extractClinicalEntities("Dor na cabeça do bíceps e ombro direito");
    const sugOmbroOnly = genDCSuggestion(ent, ["Ombro D"]);
    expect(sugOmbroOnly).toContain("Ombro D");
    expect(sugOmbroOnly).not.toMatch(/Cabe[çc]a|Bra[çc]o/i);
    // Com BodyMap vazio ([]), não injeta regiões por inferência de texto
    const sugEmptyMap = genDCSuggestion(ent, []);
    expect(sugEmptyMap).not.toMatch(/Cabe[çc]a|Bra[çc]o|Ombro/i);

    // 2) ASES 43/100: interpretação única "Ruim" (PT-BR) / "Poor" (EN) em modal, avaliação, relatório, PDF, WhatsApp e IA
    const ases43 = { scale: "ases", shortName: "ASES", scaleName: "ASES (American Shoulder and Elbow Surgeons)", raw: 43, max: 100, pct: 43, formulaVersion: 2 };
    expect(SCALES["ASES (American Shoulder and Elbow Surgeons)"].interpret(43).level).toBe("Ruim");
    expect(resolveScaleInterpretation(ases43, "pt-BR")).toBe("Ruim");
    expect(resolveScaleInterpretation({ ...ases43, interpretation: "Moderado" }, "pt-BR")).toBe("Ruim");
    expect(resolveScaleInterpretation(ases43, "en")).toBe("Poor");

    const rowsPt = buildSessionFieldRows({ sessionScales: [ases43] }, "pt-BR");
    expect(rowsPt.find(([k]) => k === "Escalas")[1]).toContain("43% (Ruim)");

    const htmlAses = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Ortopédica",
      patient: { nome: "Paciente Teste" },
      assessment: { queixa: "Ombro D", scales: [ases43] },
      scales: [ases43],
      language: "pt-BR",
    });
    expect(htmlAses).toContain("43%");
    expect(htmlAses).toContain("Ruim");

    const waAses = buildReportWhatsAppText({
      moduleLabel: "Fisioterapia Ortopédica",
      patient: { nome: "Paciente Teste" },
      assessment: { queixa: "Ombro D", scales: [ases43] },
      scales: [ases43],
      language: "pt-BR",
    });
    expect(waAses).toContain("43% (Ruim)");

    // 3) Data em America/Sao_Paulo: 21/12 à noite (00:30 UTC de 22/12) continua 21/12
    const nightBrInUtc = new Date("2026-12-22T00:30:00.000Z");
    expect(todayBR(nightBrInUtc)).toBe("2026-12-21");
    expect(formatDateBR("2026-12-22T00:30:00.000Z", "pt-BR")).toBe("21/12/2026");
  });

  it("8) Seletor de escalas mobile: bottom-sheet com busca, lista rolável, fechar claro e seleção NPRS/ASES nos 3 módulos", () => {
    const pickerSrc = readFileSync(resolve(process.cwd(), "src/components/ScalePickerDropdown.jsx"), "utf8");
    expect(pickerSrc).toContain('matchMedia("(max-width: 767px)")');
    expect(pickerSrc).toContain('data-testid="scale-picker-mobile-sheet"');
    expect(pickerSrc).toContain("createPortal");
    expect(pickerSrc).toContain("Fechar");
    expect(pickerSrc).toContain("openUpward");
    expect(pickerSrc).toContain('overflowY: "auto"');
    expect(pickerSrc).toContain("minHeight: isMobile ? 46 : 38");

    const triggerHtml = renderToStaticMarkup(createElement(ScalePickerDropdown, { value: "", onSelect: () => {} }));
    expect(triggerHtml).toContain("Selecionar escala");

    // NPRS e ASES resolvem e existem no seletor (usado por Orto, Neuro e Cardio via ClinicalScalesSection)
    expect(resolveScale("NPRS")?.id).toBe("nprs");
    expect(resolveScale("ASES")?.id).toBe("ases");

    const ortoSrc = readFileSync(resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    const neuroSrc = readFileSync(resolve(process.cwd(), "src/screens/Neuro.jsx"), "utf8");
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    expect(ortoSrc).toContain("ClinicalScalesSection");
    expect(ortoSrc).toContain("ScalePickerDropdown");
    expect(neuroSrc).toContain("ClinicalScalesSection");
    expect(cardioSrc).toContain("ClinicalScalesSection");
  });

  it("9) Análise por IA exibe 'Sugestão de Conduta e Plano de Tratamento' / 'Suggested Conduct and Treatment Plan' sem mutar análises antigas salvas", () => {
    const oldSavedPt = "# Resumo do caso\n- Dor lombar.\n\n# Conduta e plano de tratamento\n- Controle motor.";
    const oldSavedEn = "# Case Summary\n- Low back pain.\n\n# Conduct and Treatment Plan\n- Motor control.";

    saveAIAnalysisResult("ortopedica", "patient-legacy", oldSavedPt);
    expect(readSavedAIAnalysis("ortopedica", "patient-legacy")).toBe(oldSavedPt);

    // Avaliação (ClinicalAiFormattedText), Relatório/PDF (renderClinicalAiToHtml + buildModuleReportHTML) e WhatsApp/Sanitizer
    const evalHtmlPt = renderToStaticMarkup(createElement(ClinicalAiFormattedText, { text: oldSavedPt }));
    expect(evalHtmlPt).toContain("Sugestão de Conduta e Plano de Tratamento");
    expect(evalHtmlPt).not.toContain(">Conduta e plano de tratamento<");

    const evalHtmlEn = renderToStaticMarkup(createElement(ClinicalAiFormattedText, { text: oldSavedEn, language: "en" }));
    expect(evalHtmlEn).toContain("Suggested Conduct and Treatment Plan");

    expect(renderClinicalAiToHtml(oldSavedPt)).toContain("Conduta e Plano de Tratamento");
    expect(renderClinicalAiToHtml(oldSavedEn)).toContain("Conduct and Treatment Plan");
    expect(sanitizeAiForReport(oldSavedPt)).toContain("Conduta e Plano de Tratamento");
    expect(sanitizeAiForReport(oldSavedEn)).toContain("Conduct and Treatment Plan");

    const reportHtmlPt = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Ortopédica",
      patient: { nome: "Paciente Legado" },
      assessment: { queixa: "Lombar" },
      aiRes: oldSavedPt,
      language: "pt-BR",
    });
    expect(reportHtmlPt).not.toContain("Raciocínio Clínico e Conduta");
    expect(reportHtmlPt).not.toContain("Sugestão de Conduta");

    expect(getSystemPromptForSpecialty("fisioterapia", "pt-BR")).toContain("# Sugestão de Conduta e Plano de Tratamento");
    expect(getSystemPromptForSpecialty("fisioterapia", "en")).toContain("Suggested Conduct and Treatment Plan");

    // Título inline com # em análise antiga (ex.: texto corrido sem quebra antes do #)
    const inlineOldPt = "Resumo clínico inicial. # Evidência científica\n- CPG JOSPT 2023. # Conduta e plano de tratamento\n- Fase 1: analgesia.";
    const inlineEvalHtml = renderToStaticMarkup(createElement(ClinicalAiFormattedText, { text: inlineOldPt }));
    expect(inlineEvalHtml).toContain("Evidência científica");
    expect(inlineEvalHtml).toContain("Sugestão de Conduta e Plano de Tratamento");
    expect(inlineEvalHtml).not.toContain("# Evidência");
    expect(inlineEvalHtml).not.toContain("# Conduta");
    expect(renderClinicalAiToHtml(inlineOldPt)).toContain("<h3><strong>Evidência científica</strong></h3>");
    expect(renderClinicalAiToHtml(inlineOldPt)).toContain("<h3><strong>Conduta e Plano de Tratamento</strong></h3>");
    expect(renderClinicalAiToHtml(inlineOldPt)).not.toContain("# Evidência");
    expect(renderClinicalAiToHtml(inlineOldPt)).not.toContain("# Conduta");
    expect(sanitizeAiForReport(inlineOldPt)).toContain("Evidência científica");
    expect(sanitizeAiForReport(inlineOldPt)).toContain("Conduta e Plano de Tratamento");
    expect(sanitizeAiForReport(inlineOldPt)).not.toContain("# Evidência");
    expect(sanitizeAiForReport(inlineOldPt)).not.toContain("# Conduta");
    // Registro original salvo permanece inalterado
    expect(readSavedAIAnalysis("ortopedica", "patient-legacy")).toBe(oldSavedPt);
  });

  it("10) Express incompleto/cancelar, Orto sem lazy aninhado, Cardio Editar com hidratação e Dor durante no relatório neutro", async () => {
    // 1) Express incompleto exibe lista clara de campos faltantes
    const { default: ExpressAssessment } = await import("../../components/ExpressAssessment.jsx");
    const expressEmptyHtml = renderToStaticMarkup(createElement(ExpressAssessment, {
      pt: { nome: "Maria", telefone: "11999999999" },
      queixa: "",
      localDor: [],
      evaMov: null,
      evaRep: null,
      impressaoClinica: "",
    }));
    expect(expressEmptyHtml).toContain("Campos faltantes para salvar:");
    expect(expressEmptyHtml).toContain("Queixa principal");
    expect(expressEmptyHtml).toContain("Faltam para análise clínica completa:");
    expect(expressEmptyHtml).not.toContain("ANÁLISE CLÍNICA — SASYRA IA");

    // 2) Cancelar Express restaura snapshot anterior e não muta paciente antes de salvar
    const expressSrc = readFileSync(resolve(process.cwd(), "src/components/ExpressAssessment.jsx"), "utf8");
    expect(expressSrc).toContain("draftNome");
    expect(expressSrc).toContain("draftTelefone");
    const ortoSrc = readFileSync(resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    expect(ortoSrc).toContain("expressSnapshotRef");
    expect(ortoSrc).toContain("captureExpressSnapshot");
    expect(ortoSrc).toContain("restoreExpressSnapshot");
    expect(ortoSrc).toContain("onCancel={restoreExpressSnapshot}");

    // 3) Orto sem lazy aninhado para Assessment, lazyWithRetry no registry e selectPatient limpo
    expect(ortoSrc).toContain('import Assessment from "../Assessment"');
    expect(ortoSrc).not.toContain('lazy(() => import("../Assessment"))');
    const registrySrc = readFileSync(resolve(process.cwd(), "src/core/modules/moduleRegistry.js"), "utf8");
    expect(registrySrc).toContain("lazyWithRetry");
    const appSrc = readFileSync(resolve(process.cwd(), "src/ProductionApp.jsx"), "utf8");
    expect(appSrc).toContain("setIsExpress(false);");

    // 4) Cardio histórico com botão Editar e hidratação completa
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    expect(cardioSrc).toContain("updateLog={enhancer.updateLog}");
    const enhancerSrc = readFileSync(resolve(process.cwd(), "src/components/ModuleEnhancer.jsx"), "utf8");
    expect(enhancerSrc).toContain("startEditLog(log)");
    expect(enhancerSrc).toContain("Salvar edição");
    const hookSrc = readFileSync(resolve(process.cwd(), "src/core/ehr/useClinicalEnhancer.js"), "utf8");
    expect(hookSrc).toContain("const updateLog = useCallback");

    // 5) Dor durante a sessão/exercício nos campos estruturados e no relatório final neutro
    const { default: EvolutionStructuredFields } = await import("../../components/EvolutionStructuredFields.jsx");
    const sdHtml = renderToStaticMarkup(createElement(EvolutionStructuredFields, {
      moduleId: "ortopedica",
      value: { exercicio: "Elevação", dorDurante: "3/10" },
    }));
    expect(sdHtml).toContain("Dor durante a sessão/exercício");
    expect(sdHtml).toContain("3/10");

    const logWithPain = {
      data: "2026-12-23",
      eva: 4,
      evolucao: "Boa tolerância.",
      structuredDetails: { exercicio: "Elevação escapular", series: "3", repeticoes: "12", dorDurante: "3/10" },
    };
    const rowsPt = buildSessionFieldRows(logWithPain, "pt-BR");
    expect(rowsPt.some(([k, v]) => k === "Dor durante a sessão" && v === "3/10")).toBe(true);
    const rowsEn = buildSessionFieldRows(logWithPain, "en");
    expect(rowsEn.some(([k, v]) => k === "Pain during session" && v === "3/10")).toBe(true);

    const htmlReport = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Ortopédica",
      patient: { nome: "Paciente Dor" },
      logs: [logWithPain],
      language: "pt-BR",
    });
    expect(htmlReport).toContain("Dor durante a sessão");
    expect(htmlReport).toContain("3/10");

    const { buildEvolutionWhatsAppText } = await import("../../utils/whatsappShare.js");
    const waText = buildEvolutionWhatsAppText({
      patientName: "Paciente Dor",
      moduleLabel: "Fisioterapia Ortopédica",
      log: logWithPain,
    });
    expect(waText).toContain("Dor durante a sessão:");
    expect(waText).toContain("3/10");

    // 6) Regressão real da UI Orto: buildSessionFieldRows importado e usado no relatório e TXT; Express isolado em draft
    expect(ortoSrc).toMatch(/import\s*\{[^}]*buildSessionFieldRows[^}]*\}\s*from\s*"\.\.\/core\/reports\/reportSanitizer"/);
    expect(ortoSrc).toContain("const structuredRows = buildSessionFieldRows(");
    expect(ortoSrc).toContain("setTimeout(() => URL.revokeObjectURL(url), 1000)");
    expect(expressSrc).toContain("draftQueixa");
    expect(expressSrc).toContain("draftEvaMov");
    expect(expressSrc).toContain("draftImpressao");
    expect(expressSrc).toContain("Campo obrigatório faltante para salvar: Queixa principal.");
  });
});
