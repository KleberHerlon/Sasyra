import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { SITE_EMAILS, SITE_MAILTO } from "../../config/site.js";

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

  it("expoe rotas publicas /plans, /termos e /privacidade no App.jsx", () => {
    const appSrc = readFileSync(resolve(ROOT, "src/App.jsx"), "utf8");
    expect(appSrc).toContain('path="/plans"');
    expect(appSrc).toContain('path="/termos"');
    expect(appSrc).toContain('path="/privacidade"');
  });
});
