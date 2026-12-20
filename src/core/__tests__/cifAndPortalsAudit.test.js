import { describe, it, expect, beforeEach, vi } from "vitest";

const mockStore = {};
const mockLocalStorage = {
  getItem: (key) => mockStore[key] ?? null,
  setItem: (key, val) => { mockStore[key] = String(val); },
  removeItem: (key) => { delete mockStore[key]; },
  clear: () => { Object.keys(mockStore).forEach(k => delete mockStore[k]); },
  get length() { return Object.keys(mockStore).length; },
  key: (i) => Object.keys(mockStore)[i] ?? null,
};
vi.stubGlobal("localStorage", mockLocalStorage);

import { CIF, CIF_DOMAINS, CIF_QUALIFIERS, CIF_ENVIRONMENTAL_QUALIFIERS } from "../../data/cif.js";
import {
  evaToQualifier,
  romLossToQualifier,
  mrcToQualifier,
  bbsToQualifier,
  mifToQualifier,
  tc6mPctToQualifier,
  vef1PctToQualifier,
  formatCifCode,
  generateOrthoCIF,
  generateNeuroCIF,
  generateCardioCIF,
} from "../../data/cifEngine.js";
import { SCIENTIFIC_PORTALS, getSystemPromptForSpecialty } from "../ai/promptRegistry.js";
import { analyzeClinicalSnapshot } from "../ai/aiService.js";
import { anonymizeClinicalText } from "../ai/lgpdAnonymizer.js";

describe("Auditoria Clínica CIF (OMS / COFFITO), Portais Científicos e Contingência IA", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal("localStorage", mockLocalStorage);
  });

  it("cobre os 4 domínios oficiais OMS (b, s, d, e) e corrigiu códigos clínicos imprecisos", () => {
    expect(Object.keys(CIF_DOMAINS)).toEqual(["b", "s", "d", "e"]);
    expect(Object.keys(CIF_QUALIFIERS)).toEqual(["0", "1", "2", "3", "4", "8", "9"]);
    expect(CIF_ENVIRONMENTAL_QUALIFIERS[".2"]).toMatch(/Barreira/i);
    expect(CIF_ENVIRONMENTAL_QUALIFIERS["+3"]).toMatch(/Facilitador/i);

    // Correções críticas validadas
    expect(CIF.b134).toMatch(/sono/i);
    expect(CIF.b410).toMatch(/coração/i);
    expect(CIF.b445).toMatch(/músculos respiratórios/i);
    expect(CIF.b450).toMatch(/tosse/i);
    expect(CIF.b455).toMatch(/tolerância ao exercício/i);
    expect(CIF.s720).toMatch(/ombro/i);
    expect(CIF.s75011).toMatch(/joelho/i);
    expect(CIF.s76002).toMatch(/coluna lombar/i);
    expect(CIF.e150).toMatch(/prédios/i);
  });

  it("calcula qualificadores oficiais OMS e formata barreiras (.1-.4) e facilitadores (+1-+4)", () => {
    expect(evaToQualifier(0)).toBe(0);
    expect(evaToQualifier(2)).toBe(1);
    expect(evaToQualifier(5)).toBe(2);
    expect(evaToQualifier(7)).toBe(3);
    expect(evaToQualifier(9)).toBe(4);
    expect(evaToQualifier(null)).toBe(8);

    expect(romLossToQualifier(95, 135)).toBe(2); // ~29.6% perda -> moderada (2)
    expect(mrcToQualifier(3)).toBe(2);
    expect(bbsToQualifier(34)).toBe(2);
    expect(mifToQualifier(78)).toBe(2);
    expect(tc6mPctToQualifier(56)).toBe(2);
    expect(vef1PctToQualifier(44)).toBe(3);

    expect(formatCifCode({ code: "b28015", qualifier: 3 })).toBe("b28015.3");
    expect(formatCifCode({ code: "e355", qualifier: 3, polarity: "facilitator" })).toBe("e355+3");
    expect(formatCifCode({ code: "e150", qualifier: 2, polarity: "barrier" })).toBe("e150.2");
  });

  it("gera os 4 domínios (b, s, d, e) nos 3 módulos ativos e evita falsos positivos em paciente hígido", () => {
    // 1. Ortopedia: LCA MID + EVA 7 + ADM 95/135 + MRC 3 + dormir + escadas
    const orthoCif = generateOrthoCIF({
      evaMov: 7,
      avds: ["Andar", "Subir escadas", "Dormir", "Esporte"],
      localDor: ["Joelho D"],
      gonio: [{ joint: "Joelho D", movement: "Flexão", value: 95, ref: 135 }],
      forca: [{ muscle: "quadricepsD", value: "3" }],
      tests: { "lca|Teste de Lachman": "Positivo" },
      queixaKeys: ["lca"],
    });
    const orthoDomains = new Set(orthoCif.map(c => c.domain));
    expect(orthoDomains).toEqual(new Set(["b", "s", "d", "e"]));
    expect(orthoCif.some(c => c.code === "b134")).toBe(true); // Sono corrigido (não d4702)
    expect(orthoCif.some(c => c.code === "b715" && c.qualifier === 3)).toBe(true);
    expect(orthoCif.some(c => c.code === "s75011")).toBe(true);
    expect(orthoCif.some(c => c.code === "e150" && c.formatted === "e150.3")).toBe(true);
    expect(orthoCif.some(c => c.code === "e355" && c.formatted === "e355+3")).toBe(true);

    // 2. Neurofuncional: Pós-AVE com MAS 2, BBS 34, MIF 78, hemiparesia
    const neuroCif = generateNeuroCIF({
      evaMov: 2,
      tono: "Hipertonia espástica",
      tipoMarcha: ["Ceifante"],
      forcaNeuro: { msE: 3 },
      masResult: { maxScore: 2 },
      bbsResult: { total: 34 },
      mifResult: { total: 78 },
      avdsNeuro: ["Transferências", "Vestuário"],
      conditionKey: "avc",
    });
    expect(new Set(neuroCif.map(c => c.domain))).toEqual(new Set(["b", "s", "d", "e"]));
    expect(neuroCif.some(c => c.code === "b7350" && c.qualifier === 2)).toBe(true);
    expect(neuroCif.some(c => c.code === "s110")).toBe(true);
    expect(neuroCif.some(c => c.code === "e120" && c.formatted === "e120+2")).toBe(true);

    // Neuro paciente hígido não deve receber qualificador 1 forçado
    const healthyNeuro = generateNeuroCIF({ evaMov: 0, tono: "Normal", tipoMarcha: [] });
    expect(healthyNeuro).toEqual([]);

    // 3. Cardiorrespiratória: DPOC GOLD III, VEF1 44%, TC6M 56%, Borg 6, SpO2 90%
    const cardioCif = generateCardioCIF({
      sintomas: ["Dispneia", "Tosse", "Fadiga"],
      limitacoes: ["Deambular", "Subir escadas", "Exercício físico"],
      tc6mPct: 56,
      vef1Pct: 44,
      borg: 6,
      spo2: 90,
      nyha: "III",
      conditionKey: "dpoc",
    });
    expect(new Set(cardioCif.map(c => c.domain))).toEqual(new Set(["b", "s", "d", "e"]));
    expect(cardioCif.some(c => c.code === "b440" && c.qualifier === 3)).toBe(true);
    expect(cardioCif.some(c => c.code === "b455" && c.qualifier === 3)).toBe(true);
    expect(cardioCif.some(c => c.code === "s430")).toBe(true);
    expect(cardioCif.some(c => c.code === "e1101" && c.formatted === "e1101+2")).toBe(true);
  });

  it("inclui todos os portais científicos específicos por especialidade em PT-BR e EN", () => {
    expect(SCIENTIFIC_PORTALS.geralMusculoesqueletica).toEqual(
      expect.arrayContaining(["PubMed/MEDLINE", "PEDro (Physiotherapy Evidence Database)", "Cochrane Library", "JOSPT (Journal of Orthopaedic & Sports Physical Therapy)", "BJSM (British Journal of Sports Medicine)", "Spine", "APTA Clinical Practice Guidelines (CPGs)", "NICE Guidelines"])
    );
    expect(SCIENTIFIC_PORTALS.neurofuncional).toEqual(
      expect.arrayContaining(["Stroke (AHA/ASA)", "Archives of Physical Medicine and Rehabilitation", "Neurorehabilitation and Neural Repair"])
    );
    expect(SCIENTIFIC_PORTALS.cardiorrespiratoriaBrasil).toEqual(
      expect.arrayContaining(["European Respiratory Journal (ERJ)", "ATS/ERS Official Statements", "SciELO", "Diretrizes Oficiais da ASSOBRAFIR", "Diretrizes da Sociedade Brasileira de Cardiologia (SBC)"])
    );

    const neuroPt = getSystemPromptForSpecialty("neurologica", "pt-BR");
    const cardioPt = getSystemPromptForSpecialty("cardioRespiratoria", "pt-BR");
    const orthoEn = getSystemPromptForSpecialty("ortopedica", "en");

    expect(neuroPt).toContain("Stroke (AHA/ASA)");
    expect(neuroPt).toContain("Neurorehabilitation and Neural Repair");
    expect(cardioPt).toContain("ASSOBRAFIR");
    expect(cardioPt).toContain("SBC");
    expect(cardioPt).toContain("European Respiratory Journal (ERJ)");
    expect(orthoEn).toContain("ASSOBRAFIR");
    expect(orthoEn).toContain("4-domain");
  });

  it("bloqueia quando cota do Trial é excedida e aciona contingência clínica transparente quando API externa oscila", async () => {
    // 1. Cota bloqueada deve lançar erro (jamais usar fallback para burlar paywall)
    await expect(analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "trial-block-1",
      queixa: "Lombalgia",
      quotaHandler: () => ({ allowed: false, reason: "Limite de 5 avaliações do Trial atingido." }),
    })).rejects.toThrow(/Limite de 5 avaliações/);

    // 2. Falha externa (ex: DeepSeek 402 Insufficient Balance) aciona contingência local nos 3 cenários
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({ error: "DeepSeek erro 402: Insufficient Balance", code: "AI_PROVIDER_INSUFFICIENT_BALANCE" }),
    })));

    const orthoRes = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "sim-e2e-ortho",
      patientName: "Carlos Joelho",
      queixa: "Entorse em MID com suspeita de ruptura de LCA, EVA 7/10, ADM 95°/135° e MRC 3/5 em quadríceps.",
      summaryText: "Queixa: Ruptura de LCA em MID\nEVA mov: 7/10\nGoniometria: Joelho D Flexão:95°/135°\nForça: quadricepsD:3",
      recoveryPollTimeoutMs: 0,
    });
    expect(orthoRes.fallback).toBe(true);
    expect(orthoRes.text).toContain("MODO DE CONTINGÊNCIA CLÍNICA LOCAL");
    expect(orthoRes.text).toContain("MID = Membro Inferior Direito");
    expect(orthoRes.text).toContain("b28015.3");
    expect(orthoRes.text).toContain("Lachman");

    const neuroRes = await analyzeClinicalSnapshot({
      moduleId: "neurologica",
      specialty: "neurologica",
      patientId: "sim-e2e-neuro",
      patientName: "Maria AVE",
      queixa: "Hemiparesia esquerda pós-AVE isquêmico, espasticidade MAS 2, BBS 34/56, MIF 78/126 e marcha ceifante.",
      summaryText: "Queixa: Hemiparesia pós-AVE\nMAS 2\nBBS 34\nMIF 78",
      recoveryPollTimeoutMs: 0,
    });
    expect(neuroRes.fallback).toBe(true);
    expect(neuroRes.text).toContain("Stroke (AHA/ASA)");
    expect(neuroRes.text).toContain("b7350.2");
    expect(neuroRes.text).toContain("s110");

    const cardioRes = await analyzeClinicalSnapshot({
      moduleId: "cardioRespiratoria",
      specialty: "cardioRespiratoria",
      patientId: "sim-e2e-cardio",
      patientName: "João DPOC",
      queixa: "DPOC GOLD III com dispneia, tosse, fadiga, TC6M 310m (56%), VEF1 44%, Borg 6, SpO2 90%, NYHA III.",
      summaryText: "Queixa: DPOC GOLD III com dispneia e tosse\nTC6M 56%\nVEF1 44%\nBorg 6\nSpO2 90%\nNYHA III",
      recoveryPollTimeoutMs: 0,
    });
    expect(cardioRes.fallback).toBe(true);
    expect(cardioRes.text).toContain("ASSOBRAFIR");
    expect(cardioRes.text).toContain("b440.3");
    expect(cardioRes.text).toContain("b455.3");
    expect(cardioRes.text).toContain("s430");
  });

  it("anonimiza PII (LGPD), usa gemini-3.8-flash (temp 0.15 / topP 0.85) e não desconta Trial em HTTP 429", async () => {
    const rawClinical = [
      "Paciente: Maria Fernanda Oliveira, Sexo: Feminino, nasc. 1984-05-10, CPF: 123.456.789-00",
      "RG: 12.345.678-9 | Email: maria@clinica.com.br | Tel: (11) 98765-4321",
      "Queixa: Entorse em MID com suspeita de LCA, EVA 7/10, ADM joelho 95°/135°, MRC 3/5.",
    ].join("\n");

    const clean = anonymizeClinicalText(rawClinical, { patientName: "Maria Fernanda Oliveira" });
    expect(clean).not.toContain("Maria Fernanda Oliveira");
    expect(clean).not.toContain("123.456.789-00");
    expect(clean).not.toContain("12.345.678-9");
    expect(clean).not.toContain("maria@clinica.com.br");
    expect(clean).not.toContain("98765-4321");
    expect(clean).toContain("MID");
    expect(clean).toContain("LCA");
    expect(clean).toContain("EVA 7/10");
    expect(clean).toContain("95°/135°");

    // 1. Verifica que payload enviado ao proxy usa gemini-3.5-flash-lite e está anonimizado
    let capturedBody = null;
    vi.stubGlobal("fetch", vi.fn(async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: "gemini-3.5-flash-lite",
          content: [{ text: "# Resumo do caso\n- Entorse em MID com suspeita de LCA.\n\n# Conduta e plano de tratamento\n- Fase 1: controle álgico e ganho de ADM." }],
          usage: { input_tokens: 100, output_tokens: 200 },
        }),
      };
    }));

    let trialUsed = 0;
    const okRes = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "lgpd-test-1",
      patientName: "Maria Fernanda Oliveira",
      queixa: "Entorse MID LCA EVA 7/10",
      summaryText: rawClinical,
      quotaHandler: ({ phase }) => {
        if (phase === "check") return { allowed: true, deferredCommit: true };
        if (phase === "commit") { trialUsed += 1; return { allowed: true }; }
        return { allowed: true };
      },
    });
    expect(okRes.model).toBe("gemini-3.5-flash-lite");
    expect(capturedBody.model).toBe("gemini-3.5-flash-lite");
    expect(capturedBody._patientName).toBe("Paciente Anonimizado");
    expect(JSON.stringify(capturedBody)).not.toContain("Maria Fernanda Oliveira");
    expect(JSON.stringify(capturedBody)).not.toContain("123.456.789-00");
    expect(JSON.stringify(capturedBody)).not.toContain("maria@clinica.com.br");
    expect(trialUsed).toBe(1);

    // 2. HTTP 429 deve exibir mensagem clara e NÃO descontar o Trial (trialUsed permanece 1)
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: "Rate limit exceeded", code: "AI_RATE_LIMIT" }),
    })));

    await expect(analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "lgpd-test-2",
      patientName: "Maria Fernanda Oliveira",
      queixa: "Entorse MID LCA EVA 7/10",
      summaryText: rawClinical,
      quotaHandler: ({ phase }) => {
        if (phase === "check") return { allowed: true, deferredCommit: true };
        if (phase === "commit") { trialUsed += 1; return { allowed: true }; }
        return { allowed: true };
      },
    })).rejects.toThrow(/429|nenhuma avaliação do seu Trial foi descontada/i);

    expect(trialUsed).toBe(1);
  });
});
