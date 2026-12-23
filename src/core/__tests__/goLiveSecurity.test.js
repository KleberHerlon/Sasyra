import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { AI_CLINICAL_DISCLAIMER_PT, SITE_COMPANY, SITE_EMAILS, SITE_MAILTO } from "../../config/site.js";
import { buildModuleReportHTML } from "../reports/reportSanitizer.js";
import { buildCompleteDossierHTML } from "../reports/fullBackupExport.js";
import { cancelSubscriptionInGateway } from "../../../server/billingService.js";
import {
  formatBrazilWhatsAppPhone,
  buildWhatsAppShareUrl,
  buildEvolutionWhatsAppText,
  buildReportWhatsAppText,
} from "../../utils/whatsappShare.js";

const ROOT = resolve(process.cwd());

describe("Go-Live Security, Billing & Legal Compliance", () => {
  it("centraliza e padroniza e-mails oficiais contato@sasyra.com.br e privacidade@sasyra.com.br", () => {
    expect(SITE_EMAILS).toEqual({
      contact: "contato@sasyra.com.br",
      privacy: "privacidade@sasyra.com.br",
    });
    expect(SITE_MAILTO).toEqual({
      contact: "mailto:contato@sasyra.com.br",
      privacy: "mailto:privacidade@sasyra.com.br",
    });

    const subSettings = readFileSync(resolve(ROOT, "src/screens/SubscriptionSettings.jsx"), "utf8");
    const legalPage = readFileSync(resolve(ROOT, "src/screens/LegalPage.jsx"), "utf8");
    expect(subSettings).toContain("config/site");
    expect(subSettings).not.toContain("suporte@sasyra.app");
    expect(subSettings).not.toMatch(/@gmail\.com/i);
    expect(legalPage).toContain("config/site");
    expect(legalPage).not.toMatch(/@gmail\.com/i);
  });

  it("blinda tabela subscriptions para leitura apenas (FOR SELECT) nos scripts SQL", () => {
    const fullSetup = readFileSync(resolve(ROOT, "supabase/full_setup.sql"), "utf8");
    const hardening = readFileSync(resolve(ROOT, "supabase/hardening_subscriptions_rls.sql"), "utf8");

    expect(fullSetup).toContain('CREATE POLICY "Users can read own subscription" ON subscriptions\n  FOR SELECT');
    expect(fullSetup).not.toContain('CREATE POLICY "Users can CRUD own subscription" ON subscriptions');
    expect(fullSetup).toMatch(/GRANT SELECT ON [^\n]*public\.subscriptions/);

    expect(hardening).toContain('CREATE POLICY "Users can read own subscription" ON public.subscriptions\n  FOR SELECT');
    expect(hardening).toContain("REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM authenticated");
    expect(hardening).toContain("SET search_path = public");
  });

  it("impede ativacao gratuita de planos pagos e usa checkout transparente em Plans.jsx", () => {
    const plansSrc = readFileSync(resolve(ROOT, "src/screens/Plans.jsx"), "utf8");
    const modalSrc = readFileSync(resolve(ROOT, "src/components/TransparentCheckoutModal.jsx"), "utf8");
    expect(plansSrc).not.toMatch(/setPlan\s*\(/);
    expect(plansSrc).toContain("TransparentCheckoutModal");
    expect(modalSrc).toContain("/api/billing/checkout");
    expect(modalSrc).toContain("/api/billing/status");
    expect(modalSrc).not.toMatch(/setPlan\s*\(/);
  });

  it("expoe rotas publicas /plans, /termos, /privacidade e /consentimento no App.jsx", () => {
    const appSrc = readFileSync(resolve(ROOT, "src/App.jsx"), "utf8");
    expect(appSrc).toContain('path="/plans"');
    expect(appSrc).toContain('path="/termos"');
    expect(appSrc).toContain('path="/privacidade"');
    expect(appSrc).toContain('path="/consentimento"');
  });

  it("atende conformidade LGPD, COFFITO 414/2012, CDC/CNPJ, isencao IA e suporte na interface e termos", () => {
    expect(SITE_COMPANY.cnpj).toBe("69.397.814/0001-08");
    expect(AI_CLINICAL_DISCLAIMER_PT).toMatch(/CREFITO/);
    expect(AI_CLINICAL_DISCLAIMER_PT).toMatch(/SaMD|diagnóstico/i);

    const loginSrc = readFileSync(resolve(ROOT, "src/screens/Login.jsx"), "utf8");
    expect(loginSrc).toContain("acceptedTerms");
    expect(loginSrc).toContain("SITE_COMPANY.cnpj");
    expect(loginSrc).toContain("SupportModal");
    expect(loginSrc).toContain("/consentimento");

    const legalSrc = readFileSync(resolve(ROOT, "src/screens/LegalPage.jsx"), "utf8");
    expect(legalSrc).toMatch(/CONTROLADOR/i);
    expect(legalSrc).toMatch(/OPERADOR/i);
    expect(legalSrc).toMatch(/5 \(cinco\) anos|5 anos/);
    expect(legalSrc).toMatch(/portabilidade/i);
    expect(legalSrc).toMatch(/SaMD/i);

    const headersSrc = readFileSync(resolve(ROOT, "public/_headers"), "utf8");
    expect(headersSrc).toContain("Strict-Transport-Security");
    expect(headersSrc).toContain("X-Content-Type-Options: nosniff");
  });

  it("gera dossie completo de portabilidade sem paywall e inclui aviso de IA, CREFITO e timestamp nos laudos", () => {
    const dossierHtml = buildCompleteDossierHTML({
      exportedAt: "2026-12-15T20:00:00.000Z",
      professional: { nome: "Dra. Juliana Fisioterapeuta", crefito: "CREFITO-3/123456-F" },
      records: [
        {
          patient: { id: 1, nome: "Paciente Teste LGPD", dataNasc: "1985-04-10", sexo: "Feminino" },
          unified: {
            specialties: [
              {
                moduleId: "ortopedica",
                title: "Fisioterapia Ortopédica",
                evaMov: 6,
                evaRep: 2,
                assessment: { queixa: "Lombalgia crônica" },
                pain: { localDor: ["Lombar"] },
                scales: [],
                logs: [
                  {
                    data: "2026-12-15",
                    eva: 4,
                    evolucao: "Melhora da mobilidade lombar.",
                    recordedAt: "2026-12-15T19:45:00.000Z",
                    recordedBy: { nome: "Dra. Juliana Fisioterapeuta", crefito: "CREFITO-3/123456-F" },
                  },
                ],
              },
            ],
          },
          orthoAssessments: [],
          orthoLogs: [],
        },
      ],
    });
    expect(dossierHtml).toContain("69.397.814/0001-08");
    expect(dossierHtml).toContain("CREFITO-3/123456-F");
    expect(dossierHtml).toContain("Paciente Teste LGPD");
    expect(dossierHtml).toContain("Documento clínico sujeito à revisão técnica, validação clínica e assinatura do fisioterapeuta habilitado (CREFITO).");
    expect(dossierHtml).not.toMatch(/Intelig[eê]ncia Artificial|IA e COFFITO/i);

    const reportHtmlMissingCrefito = buildModuleReportHTML({
      moduleLabel: "Ortopedia",
      patientName: "Paciente Sem CREFITO",
      professional: { nome: "Dr. Carlos" },
      logs: [{ data: "2026-12-15", eva: 5, evolucao: "Evolução inicial", recordedAt: "2026-12-15T18:10:00.000Z" }],
      aiRes: "Sugestão clínica baseada em evidências.",
    });
    expect(reportHtmlMissingCrefito).toContain("CREFITO não informado");
    expect(reportHtmlMissingCrefito).toContain("Registro eletrônico:");
    expect(reportHtmlMissingCrefito).not.toContain("Inteligência Artificial");
  });

  it("permite cancelamento transparente via /api/billing/cancel mantendo prontuarios intactos", async () => {
    const workerSrc = readFileSync(resolve(ROOT, "worker/index.js"), "utf8");
    const proxySrc = readFileSync(resolve(ROOT, "server/proxy.js"), "utf8");
    const subSettingsSrc = readFileSync(resolve(ROOT, "src/screens/SubscriptionSettings.jsx"), "utf8");
    expect(workerSrc).toContain('path === "/api/billing/cancel"');
    expect(proxySrc).toContain('app.post("/api/billing/cancel"');
    expect(subSettingsSrc).toContain("downloadCompleteDossierHTML");
    expect(subSettingsSrc).toContain("cancelSubscription");

    const updated = [];
    const events = [];
    const mockSupabase = {
      from: (table) => {
        if (table === "subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: { plan: "all_access", billing: "monthly", billing_provider: "asaas", billing_subscription_id: "sub_123", billing_status: "active" },
                }),
              }),
            }),
            update: (payload) => ({
              eq: async (_col, uid) => {
                updated.push({ uid, ...payload });
                return { error: null };
              },
            }),
          };
        }
        if (table === "billing_events") {
          return {
            insert: async (ev) => {
              events.push(ev);
              return { error: null };
            },
          };
        }
        return {};
      },
    };

    const res = await cancelSubscriptionInGateway({
      supabaseClient: mockSupabase,
      userId: "user-uuid-1",
      reason: "Encerramento temporário",
      config: { provider: "asaas", mode: "sandbox", asaasApiKey: "test-key" },
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ deleted: true }) }),
    });
    expect(res.ok).toBe(true);
    expect(res.status).toBe("canceled");
    expect(res.portabilityGuaranteed).toBe(true);
    expect(updated[0].billing_status).toBe("canceled");
    expect(updated[0].next_billing).toBeNull();
    expect(events[0].event_type).toBe("SUBSCRIPTION_CANCELED_BY_USER");
  });

  it("permite envio clinico de evolucao e relatorio via WhatsApp ao paciente/medico mantendo suporte apenas por e-mail", () => {
    const supportSrc = readFileSync(resolve(ROOT, "src/components/SupportModal.jsx"), "utf8");
    expect(supportSrc).not.toContain("getSupportWhatsAppUrl");
    expect(supportSrc).not.toContain("wa.me");

    expect(formatBrazilWhatsAppPhone("(11) 98765-4321")).toBe("5511987654321");
    expect(formatBrazilWhatsAppPhone("123")).toBe("");

    const directUrl = buildWhatsAppShareUrl({ phone: "(11) 98765-4321", text: "Olá" });
    expect(directUrl).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);

    const pickerUrl = buildWhatsAppShareUrl({ phone: "", text: "Relatório clínico" });
    expect(pickerUrl).toMatch(/^https:\/\/api\.whatsapp\.com\/send\?text=/);

    const evoTxt = buildEvolutionWhatsAppText({
      patientName: "Carlos Eduardo",
      moduleLabel: "Fisioterapia Ortopédica",
      log: { sessaoNum: 2, data: "2026-12-15", eva: 4, evolucao: "Boa evolução lombar." },
      professional: { nome: "Dra. Ana", crefito: "CREFITO-3/998877-F" },
    });
    expect(evoTxt).toContain("Carlos Eduardo");
    expect(evoTxt).toContain("4/10");
    expect(evoTxt).toContain("CREFITO-3/998877-F");

    const repTxt = buildReportWhatsAppText({
      patientName: "Carlos Eduardo",
      moduleLabel: "Fisioterapia Ortopédica",
      clinicalData: { queixa: "Lombalgia crônica" },
      pain: { evaMov: 7, evaRep: 4, localDor: ["Lombar"] },
      scales: [{ name: "ODI", pct: 48, classification: "Incapacidade grave" }],
      cifList: [{ code: "b28013", qualifier: 3, desc: "Dor nas costas", formatted: "b28013.3" }],
      professional: { nome: "Dra. Ana", crefito: "CREFITO-3/998877-F" },
    });
    expect(repTxt).toContain("Lombalgia crônica");
    expect(repTxt).toContain("ODI: 48%");
    expect(repTxt).toContain("b28013.3");
    expect(repTxt).toContain("CREFITO-3/998877-F");
  });
});
