import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const mockStore = {};
const mockLocalStorage = {
  getItem: (key) => mockStore[key] ?? null,
  setItem: (key, val) => { mockStore[key] = String(val); },
  removeItem: (key) => { delete mockStore[key]; },
  clear: () => { Object.keys(mockStore).forEach((k) => delete mockStore[k]); },
  get length() { return Object.keys(mockStore).length; },
  key: (i) => Object.keys(mockStore)[i] ?? null,
};
vi.stubGlobal("localStorage", mockLocalStorage);

import { generateCIF, calcIMC } from "../../data/orthoKnowledgeBase.js";
import { analyzeClinicalSnapshot } from "../ai/aiService.js";
import { getSystemPromptForSpecialty } from "../ai/promptRegistry.js";
import {
  buildModuleReportHTML,
  cleanMarkdownAndLatex,
  extractSpecialTestsRows,
  renderClinicalAiToHtml,
  sanitizeAiForReport,
} from "../reports/reportSanitizer.js";
import { fetchModuleJsonData, saveModuleJsonData } from "../../data/supabaseService.js";
import { normalizeDecimalString } from "../../utils/numericInput.js";
import { formatYearMonthLabel } from "../../screens/Financeiro.jsx";
import SCALES from "../../scales.js";
import { CORE_DICTIONARY } from "../../i18n/core.js";

const ROOT = resolve(process.cwd());

describe("Regressão dos bugs críticos de produção (BUG-01..BUG-05) e IA/CIF", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal("localStorage", mockLocalStorage);
  });

  it("BUG-01: generateCIF de orthoKnowledgeBase executa sem ReferenceError e gera os 4 domínios CIF", () => {
    const cif = generateCIF({
      evaMov: 7,
      avds: ["Andar", "Subir escadas"],
      localDor: ["Joelho D"],
      queixaKeys: ["lca"],
    });
    expect(Array.isArray(cif)).toBe(true);
    expect(cif.length).toBeGreaterThan(0);
    expect(new Set(cif.map((c) => c.domain))).toEqual(new Set(["b", "s", "d", "e"]));
  });

  it("BUG-02: roteador intercepta PASSWORD_RECOVERY/type=recovery, inclui /reset-password antes de * e sw/headers evitam cache obsoleto", () => {
    const appSrc = readFileSync(resolve(ROOT, "src/App.jsx"), "utf8");
    const loginSrc = readFileSync(resolve(ROOT, "src/screens/Login.jsx"), "utf8");
    const resetSrc = readFileSync(resolve(ROOT, "src/screens/ResetPassword.jsx"), "utf8");
    const swSrc = readFileSync(resolve(ROOT, "public/sw.js"), "utf8");
    const headersSrc = readFileSync(resolve(ROOT, "public/_headers"), "utf8");

    const resetIdx = appSrc.indexOf('path="/reset-password"');
    const wildcardIdx = appSrc.indexOf('path="*"');
    expect(resetIdx).toBeGreaterThan(-1);
    expect(wildcardIdx).toBeGreaterThan(resetIdx);
    expect(appSrc).toContain("AuthRecoveryInterceptor");
    expect(appSrc).toContain("PASSWORD_RECOVERY");
    expect(appSrc).toContain("type=recovery");

    expect(loginSrc).toContain("`${window.location.origin}/reset-password`");
    expect(loginSrc).toContain("invalid login credentials");
    expect(CORE_DICTIONARY["pt-BR"].auth.errInvalidCredentials).toBe("E-mail ou senha inválidos.");

    expect(resetSrc).toContain("PASSWORD_RECOVERY");
    expect(resetSrc).toContain("verifyOtp");
    expect(resetSrc).toContain("exchangeCodeForSession");
    expect(resetSrc).toContain("setSession");
    expect(resetSrc).toContain("getSession");
    expect(resetSrc).toContain("updateUser");

    expect(swSrc).toContain('CACHE_NAME = "sasyra-v41"');
    expect(swSrc).toContain('event.request.mode === "navigate"');
    expect(headersSrc).toContain("/index.html");
    expect(headersSrc).toContain("/sw.js");
    expect(headersSrc).toContain("no-cache, no-store, must-revalidate");
  });

  it("BUG-02b: _headers cobre todas as rotas SPA com no-store (evita bundle antigo) e preserva /assets/* immutable", () => {
    const headersSrc = readFileSync(resolve(ROOT, "public/_headers"), "utf8").replace(/\r\n/g, "\n");

    // Toda rota SPA servida como index.html (fallback SPA) precisa de no-store,
    // senão o edge/navegador pode cachear HTML apontando para um bundle antigo.
    for (const route of [
      "/",
      "/index.html",
      "/login",
      "/reset-password",
      "/dashboard",
      "/plans",
      "/admin",
      "/termos",
      "/terms",
      "/privacidade",
      "/privacy",
      "/consentimento",
      "/consent",
    ]) {
      expect(headersSrc).toContain(
        `${route}\n  Cache-Control: no-cache, no-store, must-revalidate`
      );
    }

    // Assets com hash permanecem imutáveis — não podem ser rebaixados a no-store.
    expect(headersSrc).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
  });

  it("BUG-03: Fugl-Meyer exibe título abreviado explícito e persiste savedScales + assessmentHistory", async () => {
    expect(SCALES["Fugl-Meyer Assessment"].name).toBe(
      "Escala de Fugl-Meyer (Versão Abreviada — 15 itens / 0–30 pts)"
    );

    const payload = {
      queixa: "Hemiparesia à direita pós-AVC",
      evaMov: 4,
      savedScales: [
        {
          scale: "fugl",
          shortName: "Fugl-Meyer",
          scaleName: "Escala de Fugl-Meyer (Versão Abreviada — 15 itens / 0–30 pts)",
          raw: 12,
          pct: 40,
          interpretation: "Déficit motor grave",
        },
      ],
      assessmentHistory: [
        { id: 101, date: "2026-12-15", queixa: "Hemiparesia à direita pós-AVC" },
      ],
    };

    await saveModuleJsonData("user-1", "999", "neuro", payload);
    const reloaded = await fetchModuleJsonData("user-1", "999", "neuro");
    expect(reloaded.savedScales).toHaveLength(1);
    expect(reloaded.savedScales[0].raw).toBe(12);
    expect(reloaded.assessmentHistory).toHaveLength(1);

    const neuroSrc = readFileSync(resolve(ROOT, "src/screens/Neuro.jsx"), "utf8");
    expect(neuroSrc).toContain("saveModuleJsonData");
    expect(neuroSrc).toContain("fetchModuleJsonData");
    expect(neuroSrc).toContain("persistNeuro({ savedScales: next })");
    expect(neuroSrc).toContain("persistNeuro({ assessmentHistory: nextHistory })");
  });

  it("BUG-04: não desconta cota e oculta detalhes técnicos quando IA retorna HTTP 503", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 503,
        json: async () => ({
          error: "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.",
          code: "AI_PROVIDER_UNAVAILABLE",
        }),
      }))
    );

    let trialUsed = 0;
    const res = await analyzeClinicalSnapshot({
      moduleId: "neurologica",
      specialty: "neurologica",
      patientId: "qa-bug04-1",
      patientName: "Paciente QA",
      queixa: "Hemiparesia direita pós-AVC com déficit de equilíbrio (BBS 28/56)",
      summaryText: "Queixa: Hemiparesia direita pós-AVC\nBBS 28/56",
      recoveryPollTimeoutMs: 0,
      quotaHandler: ({ phase }) => {
        if (phase === "check") return { allowed: true, deferredCommit: true };
        if (phase === "commit") {
          trialUsed += 1;
          return { allowed: true };
        }
        return { allowed: true };
      },
    });

    expect(res.fallback).toBe(true);
    expect(trialUsed).toBe(0);
    expect(res.text).toContain(
      "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado."
    );
    expect(res.text).not.toMatch(/\/api\/anthropic|servidor proxy|chave de API/i);
  });

  it("BUG-05: relatório inclui EVA 4/10, escalas, HDA, exame físico, CREFITO, @media print e remove aviso de contingência", () => {
    const dirtyAi = [
      "[MODO DE CONTINGÊNCIA CLÍNICA LOCAL — Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.]",
      "Paciente: Paciente Anonimizado",
      "",
      "1. HIPÓTESE DIAGNÓSTICA FUNCIONAL",
      "- Conduta clínica preservada.",
    ].join("\n");

    const sanitized = sanitizeAiForReport(dirtyAi);
    expect(sanitized).not.toMatch(/MODO DE CONTINGÊNCIA/i);
    expect(sanitized).not.toMatch(/servidor de análise clínica/i);
    expect(sanitized).toContain("1. HIPÓTESE DIAGNÓSTICA FUNCIONAL");

    const html = buildModuleReportHTML({
      moduleLabel: "Neurofuncional",
      patientName: "Paciente QA - Caso 1",
      patient: { nome: "Paciente QA - Caso 1", dataNasc: "1962-04-15", sexo: "Masculino", peso: "74", altura: "172" },
      professional: { nome: "Dra. Ana Fisio", crefito: "CREFITO-3/998877-F" },
      clinicalData: {
        queixa: "Hemiparesia à direita pós-AVC",
        hda: "AVC isquêmico há 14 meses com 2 quedas recentes.",
        tono: "Espasticidade",
        tipoMarcha: ["Hemiparética"],
        orteses: ["Bengala"],
      },
      scales: [
        { name: "Berg Balance Scale (BBS)", score: 28, max: 56, pct: 50, classification: "Médio risco de queda" },
        { name: "Escala de Fugl-Meyer (Versão Abreviada — 15 itens / 0–30 pts)", score: 12, max: 30, pct: 40, classification: "Déficit motor grave" },
      ],
      pain: { evaMov: 4, evaRep: 0 },
      aiRes: dirtyAi,
    });

    expect(html).toContain("@page { margin: 15mm; }");
    expect(html).toContain(".no-print{display:none!important}");
    expect(html).toContain("break-inside:avoid");
    expect(html).toContain("4/10");
    expect(html).toContain("Dra. Ana Fisio");
    expect(html).toContain("CREFITO-3/998877-F");
    expect(html).toContain("AVC isquêmico há 14 meses");
    expect(html).toContain("Berg Balance Scale (BBS)");
    expect(html).toContain("28/56");
    expect(html).toContain("Escala de Fugl-Meyer (Versão Abreviada — 15 itens / 0–30 pts)");
    expect(html).not.toMatch(/MODO DE CONTINGÊNCIA/i);

    const indexCss = readFileSync(resolve(ROOT, "src/index.css"), "utf8");
    expect(indexCss).toContain("margin: 15mm");
    expect(indexCss).toContain(".no-print");
    expect(indexCss).toContain("break-inside: avoid");
  });

  it("Prompt IA e Contingência enviam escalas_aplicadas, isolam especialidade, geram metas SMART e CIF granular", async () => {
    const neuroPrompt = getSystemPromptForSpecialty("neurologica", "pt-BR");
    expect(neuroPrompt).toContain("escalas_aplicadas");
    expect(neuroPrompt).toContain("metas SMART");
    expect(neuroPrompt).toContain("Berg/BBS < 45");
    expect(neuroPrompt).toMatch(/PROIBIDO misturar condutas de higiene brônquica/i);
    expect(neuroPrompt).toContain("b7302");
    expect(neuroPrompt).toContain("b7352");
    expect(neuroPrompt).toContain("b755");
    expect(neuroPrompt).toContain("d415");
    expect(neuroPrompt).toContain("d445");
    expect(neuroPrompt).toContain("e1201");

    let capturedPayload = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, opts) => {
        capturedPayload = JSON.parse(opts.body);
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: "Unavailable" }),
        };
      })
    );

    const appliedScales = [
      { name: "Berg Balance Scale (BBS)", score: 28, max: 56, pct: 50, classification: "Médio risco de queda" },
      { name: "Escala de Fugl-Meyer (Versão Abreviada — 15 itens / 0–30 pts)", score: 12, max: 30, pct: 40, classification: "Déficit motor grave" },
    ];

    const res = await analyzeClinicalSnapshot({
      moduleId: "neurologica",
      specialty: "neurologica",
      patientId: "qa-prompt-1",
      patientName: "Paciente QA Neuro",
      queixa: "Hemiparesia espástica à direita pós-AVC com desequilíbrio e uso de bengala",
      summaryText: "Queixa: Hemiparesia espástica à direita pós-AVC, marcha hemiparética com bengala\nEVA Mov: 4/10\nLado Afetado: Direito",
      appliedScales,
      recoveryPollTimeoutMs: 0,
    });

    expect(capturedPayload.escalas_aplicadas).toHaveLength(2);
    expect(capturedPayload.escalas_aplicadas[0].name).toBe("Berg Balance Scale (BBS)");
    expect(capturedPayload.messages[0].content).toContain("escalas_aplicadas");

    expect(res.text).toContain("Alerta de Risco de Queda (Berg 28/56 < 45)");
    expect(res.text).toContain("Meta Curto Prazo (SMART");
    expect(res.text).not.toContain("higiene brônquica");
    expect(res.text).not.toContain("gestos esportivos");
    expect(res.text).not.toMatch(/Escalas complementares sugeridas:[^\n]*(Berg|Fugl-Meyer)/i);
    expect(res.text).toContain("b7302");
    expect(res.text).toContain("b7352");
    expect(res.text).toContain("b755");
    expect(res.text).toContain("d415");
    expect(res.text).toContain("d445");
    expect(res.text).toContain("e1201+2");
  });

  it("BUG-06 & BUG-10: Financeiro formata YYYY-MM sem deslocamento UTC e Assinatura não duplica /api/tokens", () => {
    expect(formatYearMonthLabel("2026-12")).toBe("Dezembro de 2026");
    expect(formatYearMonthLabel("2026-01")).toBe("Janeiro de 2026");
    expect(formatYearMonthLabel("2026-12", true)).toBe("2026");

    const subSrc = readFileSync(resolve(ROOT, "src/screens/SubscriptionSettings.jsx"), "utf8");
    const tokensSrc = readFileSync(resolve(ROOT, "src/hooks/useTokens.js"), "utf8");
    expect(subSrc).not.toContain("fetchSummary");
    expect(tokensSrc).toContain("res.status === 404");
  });

  it("BUG-07: normaliza vírgula decimal em Peso/Altura e corrige IMC + atualização inline", () => {
    expect(normalizeDecimalString("72,5")).toBe("72.5");
    expect(normalizeDecimalString(" 175,5 ")).toBe("175.5");
    expect(calcIMC("72,5", "175.5")?.value).toBe("23.5");

    const pidSrc = readFileSync(resolve(ROOT, "src/components/PatientIdentification.jsx"), "utf8");
    const neuroSrc = readFileSync(resolve(ROOT, "src/screens/Neuro.jsx"), "utf8");
    expect(pidSrc).toContain("normalizeDecimalString");
    expect(neuroSrc).toContain("onUpdateStudent?.(field, nextVal)");
  });

  it("BUG-08: cabeçalho e abas internas possuem layout responsivo mobile sem overflow horizontal", () => {
    const prodSrc = readFileSync(resolve(ROOT, "src/ProductionApp.jsx"), "utf8");
    const neuroSrc = readFileSync(resolve(ROOT, "src/screens/Neuro.jsx"), "utf8");
    const orthoSrc = readFileSync(resolve(ROOT, "src/screens/Orthopedics.jsx"), "utf8");

    expect(prodSrc).toContain("mobileMenuOpen");
    expect(neuroSrc).toContain("mobileNavOpen");
    expect(neuroSrc).toContain('overflowX:isMobile?"auto":"visible"');
    expect(neuroSrc).not.toContain('["avaliacao","",isMobile?"":"Avaliação"]');
    // Orthopedics usa drawer mobile unificado (sem scroll horizontal que cortava abas)
    expect(orthoSrc).toContain("mobileMenuOpen");
    expect(orthoSrc).not.toContain('overflowX: isMobile ? "auto" : "visible"');
  });

  it("Sprint Final: limpa Markdown/LaTeX, renderiza tabelas de exame físico e testes especiais, e expõe copy de conversão", () => {
    const rawMarkdown = [
      "### 1. Hipótese Diagnóstica",
      "---",
      "- Reduzir **EVA** para $\\le$ 4/10 em 4 semanas (pulso $200 \\mu s$, ganho $\\ge$ 15^\\circ).",
    ].join("\n");

    const plain = cleanMarkdownAndLatex(rawMarkdown);
    expect(plain).not.toContain("###");
    expect(plain).not.toContain("**");
    expect(plain).not.toContain("$\\le$");
    expect(plain).toContain("≤ 4/10");
    expect(plain).toContain("200 μs");
    expect(plain).toContain("≥ 15°");

    const editorialHtml = renderClinicalAiToHtml(rawMarkdown);
    expect(editorialHtml).toContain("<h4><strong>1. Hipótese Diagnóstica</strong></h4>");
    expect(editorialHtml).toContain("<strong>EVA</strong>");
    expect(editorialHtml).not.toContain("###");
    expect(editorialHtml).not.toContain("**");

    const rows = extractSpecialTestsRows({
      "lombalgia|Lasègue (SLR)": "Positivo",
      "lombalgia|Slump Test": "Positivo",
      "lombalgia|Schober": "",
    });
    expect(rows).toEqual([
      { name: "Lasègue (SLR)", result: "Positivo" },
      { name: "Slump Test", result: "Positivo" },
    ]);

    const orthoHtml = buildModuleReportHTML({
      moduleLabel: "Ortopedia",
      patientName: "Paciente Orto Editorial",
      clinicalData: {
        queixa: "Lombalgia crônica",
        marcha: "Antálgica",
        postura: ["Hiperlordose lombar"],
        palpacao: "Espasmo L4-L5",
        tests: { "lombalgia|Lasègue (SLR)": "Positivo", "lombalgia|Slump Test": "Positivo" },
      },
      pain: { evaMov: 7, evaRep: 4 },
      aiRes: rawMarkdown,
    });
    expect(orthoHtml).toContain("Exame Físico e Testes Especiais");
    expect(orthoHtml).toContain("Antálgica");
    expect(orthoHtml).toContain("Lasègue (SLR)");
    expect(orthoHtml).toContain("Slump Test");
    expect(orthoHtml).not.toContain("Raciocínio Clínico e Conduta");
    expect(orthoHtml).not.toContain("$\\le$");
    expect(renderClinicalAiToHtml(rawMarkdown)).toContain("<h4><strong>1. Hipótese Diagnóstica</strong></h4>");

    const appSrc = readFileSync(resolve(ROOT, "src/App.jsx"), "utf8");
    const i18nSrc = readFileSync(resolve(ROOT, "src/i18n/core.js"), "utf8");
    expect(appSrc).toContain('path="/" element={<Login />}');
    expect(i18nSrc).toContain("Avaliação padronizada em 5 minutos.");
    expect(i18nSrc).toContain("Média cronometrada de 4 min 16 s em testes clínicos");
    expect(i18nSrc).toContain("Autoridade Clínica que Fideliza o Paciente e Atrai Indicações Médicas");
  });
});
