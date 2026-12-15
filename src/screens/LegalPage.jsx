import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, FileText, Moon, ShieldCheck, Sun } from "lucide-react";
import SasyraLogo from "../components/SasyraLogo";
import LanguageSwitcher from "../components/LanguageSwitcher";
import { applyTheme, getInitialTheme } from "../utils/theme";
import { SITE_EMAILS, SITE_MAILTO } from "../config/site";

const LEGAL_CONTENT = {
  "pt-BR": {
    terms: [
      {
        heading: "1. Objeto e Escopo Clínico",
        body: "O SASYRA é uma plataforma SaaS de apoio à decisão clínica, prontuário eletrônico e cálculo automatizado de escalas funcionais voltada exclusivamente a profissionais de saúde habilitados (ex.: Fisioterapeutas com registro no CREFITO). O sistema não substitui o julgamento clínico, o diagnóstico nosológico nem a responsabilidade técnica do profissional assistente.",
      },
      {
        heading: "2. Conta, Trial Gratuito e Assinaturas",
        body: "Novas contas recebem acesso ao Trial Gratuito (7 dias ou até 5 avaliações completas com IA). A emissão de laudos completos em PDF/impressão e o desbloqueio contínuo de múltiplos módulos exigem assinatura ativa (1 Especialidade, Combo 2 Especialidades ou All Access), renovada conforme o ciclo mensal ou anual contratado. O cancelamento pode ser solicitado a qualquer momento sem multa, observando-se o direito de arrependimento de 7 dias previsto no Código de Defesa do Consumidor.",
      },
      {
        heading: "3. Uso de Inteligência Artificial Baseada em Evidências",
        body: "As análises geradas por IA utilizam curadoria restrita a diretrizes e periódicos indexados (PubMed/MEDLINE, PEDro, Cochrane, JOSPT, BJSM, Spine, Stroke, ERJ, ATS/ERS, ASSOBRAFIR e SBC) e servem estritamente como suporte informacional. Toda conduta terapêutica prescrita deve ser validada presencialmente pelo profissional.",
      },
      {
        heading: "4. Uso Aceitável e Propriedade Intelectual",
        body: "É vedado compartilhar credenciais individuais entre terceiros, realizar engenharia reversa ou tentar contornar controles de cota e licenciamento. A marca SASYRA, logotipo, interface, motores de cálculo de escalas e fluxos clínicos pertencem aos seus titulares.",
      },
      {
        heading: "5. Contato, Suporte, Cancelamento e Foro",
        body: "Dúvidas contratuais, suporte técnico, solicitações comerciais ou cancelamento podem ser encaminhados para",
        emailKey: "contact",
        bodyAfter: ". Estes termos são regidos pelas leis da República Federativa do Brasil.",
      },
    ],
    privacy: [
      {
        heading: "1. Conformidade com a LGPD (Lei nº 13.709/2018)",
        body: "O SASYRA trata dados cadastrais e dados sensíveis de saúde (Art. 5º, II e Art. 11 da LGPD) sob estritos princípios de finalidade, necessidade, segurança e confidencialidade profissional.",
      },
      {
        heading: "2. Papéis de Controlador e Operador",
        body: "O profissional de saúde ou clínica assinante atua como Controlador dos dados clínicos inseridos de seus pacientes, sendo responsável pela obtenção do consentimento ou base legal de tutela da saúde. O SASYRA atua como Operador de dados, processando e armazenando os registros exclusivamente conforme as instruções do profissional.",
      },
      {
        heading: "3. Anonimização Obrigatória antes de IA Externa",
        body: "Antes de enviar qualquer resumo clínico para processamento de Inteligência Artificial (Google Gemini API), o servidor do SASYRA remove automaticamente nome completo, e-mail, telefone e documentos (CPF, RG, CNS), transmitindo apenas parâmetros clínicos anonimizados (idade, sexo, queixa, EVA, ADM, força MRC e escalas).",
      },
      {
        heading: "4. Segurança, Isolamento e Retenção",
        body: "As comunicações utilizam criptografia em trânsito (HTTPS/TLS) e isolamento lógico por usuário no banco de dados (Row-Level Security no Postgres/Supabase), impedindo que terceiros acessem prontuários de outro profissional. Os dados de pagamento são processados diretamente por gateway certificado (Asaas/Stripe), sem armazenamento de dados completos de cartão nos servidores do SASYRA.",
      },
      {
        heading: "5. Direitos do Titular e Encarregado de Dados (DPO)",
        body: "Titulares e profissionais podem solicitar confirmação de tratamento, revogação de consentimento, exportação, correção ou eliminação de conta/dados (Art. 18 da LGPD) pelo canal",
        emailKey: "privacy",
        bodyAfter: ", ressalvados os prazos legais mínimos de guarda de prontuário definidos pelo COFFITO/CFM.",
      },
    ],
  },
  en: {
    terms: [
      {
        heading: "1. Purpose and Clinical Scope",
        body: "SASYRA is a clinical decision support and electronic health record (EHR) SaaS platform with automated functional scale scoring designed exclusively for licensed healthcare professionals. The platform supports clinical workflow and does not replace professional judgment, examination, or clinical responsibility.",
      },
      {
        heading: "2. Accounts, Free Trial, and Subscriptions",
        body: "New accounts receive access to the Free Trial (7 days or up to 5 full AI assessments). Full PDF/print clinical report exports and expanded module slots require an active paid subscription (1 Specialty, Combo 2 Specialties, or All Access) billed monthly or annually. Subscriptions may be canceled at any time without penalty.",
      },
      {
        heading: "3. Evidence-Based AI Assistance",
        body: "AI outputs follow strict scientific curation (PubMed/MEDLINE, PEDro, Cochrane, JOSPT, BJSM, Spine, Stroke, ERJ, ATS/ERS, ASSOBRAFIR, and SBC) for informational decision support only. All interventions must be reviewed and validated by the treating clinician.",
      },
      {
        heading: "4. Acceptable Use and Intellectual Property",
        body: "Sharing individual user credentials, reverse engineering, or attempting to bypass quota/entitlement controls is strictly prohibited. SASYRA branding, interface, and clinical scoring engines remain proprietary.",
      },
      {
        heading: "5. Contact, Support & Cancellation",
        body: "For contractual inquiries, technical support, commercial requests, or cancellation, contact",
        emailKey: "contact",
        bodyAfter: ".",
      },
    ],
    privacy: [
      {
        heading: "1. Data Protection Compliance (LGPD & Health Privacy Standards)",
        body: "SASYRA processes account records and sensitive health data under strict purpose limitation, data minimization, and security safeguards aligned with Brazilian LGPD (Law No. 13.709/2018).",
      },
      {
        heading: "2. Controller and Processor Roles",
        body: "The subscribing clinician or clinic acts as Data Controller for patient records entered into the EHR and is responsible for clinical legal basis. SASYRA acts as Data Processor, storing and processing records solely to deliver the platform services.",
      },
      {
        heading: "3. Mandatory De-Identification Prior to External AI",
        body: "Before sending any clinical context to external AI inference (Google Gemini API), SASYRA server-side middleware strips patient full names, emails, phone numbers, and national IDs, transmitting strictly de-identified clinical metrics.",
      },
      {
        heading: "4. Security, Row-Level Isolation, and Payments",
        body: "All traffic is encrypted in transit via HTTPS/TLS, and database tables enforce per-user Row-Level Security (Postgres RLS). Payment credentials are handled directly by certified billing providers (Asaas/Stripe) and never stored on SASYRA servers.",
      },
      {
        heading: "5. Data Subject Rights & Data Protection Officer (DPO)",
        body: "Requests for data access, consent revocation, correction, portability, or account/data deletion may be submitted to",
        emailKey: "privacy",
        bodyAfter: ", subject to statutory medical record retention periods.",
      },
    ],
  },
};

export default function LegalPage({ type = "terms" }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const lang = String(i18n.language || "pt-BR").toLowerCase().startsWith("en") ? "en" : "pt-BR";
  const isPrivacy = type === "privacy";
  const sections = LEGAL_CONTENT[lang][isPrivacy ? "privacy" : "terms"];

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--text)", fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif" }}>
      <header style={{
        background: "var(--surface)",
        borderBottom: "1px solid var(--border)",
        padding: "12px 24px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button
            type="button"
            onClick={() => navigate("/login")}
            style={{
              background: "var(--surface)",
              color: "var(--textSub)",
              border: "1px solid var(--border)",
              borderRadius: 9,
              padding: "7px 12px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontFamily: "inherit",
            }}
          >
            <ArrowLeft size={14} strokeWidth={1.75} /> {t("legal.back")}
          </button>
          <SasyraLogo size="sm" showSubtitle={false} />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
            title={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
            aria-label={theme === "dark" ? t("dashboard.themeToLight") : t("dashboard.themeToDark")}
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              border: "1px solid var(--border)",
              background: "var(--surface)",
              color: "var(--textSub)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            {theme === "dark" ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 820, margin: "0 auto", padding: "32px 20px 56px" }}>
        <article style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: "28px 28px 32px",
          boxShadow: "var(--shadow-card)",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
            <span style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: isPrivacy ? "var(--emerald)" : "var(--primary)",
              background: isPrivacy ? "var(--emeraldBg)" : "var(--greenBg)",
              padding: "4px 10px",
              borderRadius: 999,
            }}>
              {isPrivacy ? <ShieldCheck size={14} strokeWidth={1.8} /> : <FileText size={14} strokeWidth={1.8} />}
              {t("legal.lastUpdated")}
            </span>

            <Link
              to={isPrivacy ? "/termos" : "/privacidade"}
              style={{ fontSize: 12, fontWeight: 600, color: "var(--primary)", textDecoration: "none" }}
            >
              {isPrivacy ? t("legal.switchToTerms") : t("legal.switchToPrivacy")}
            </Link>
          </div>

          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 8px", letterSpacing: "-0.02em", color: "var(--text)" }}>
            {isPrivacy ? t("legal.privacyTitle") : t("legal.termsTitle")}
          </h1>
          <p style={{ fontSize: 14, color: "var(--textSub)", lineHeight: 1.55, margin: "0 0 24px" }}>
            {isPrivacy ? t("legal.privacySubtitle") : t("legal.termsSubtitle")}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {sections.map((sec) => (
              <section key={sec.heading} style={{ borderTop: "1px solid var(--border)", paddingTop: 16 }}>
                <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 6px", color: "var(--text)" }}>
                  {sec.heading}
                </h2>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--textSub)", margin: 0 }}>
                  {sec.body}
                  {sec.emailKey && (
                    <>
                      {" "}
                      <a
                        href={SITE_MAILTO[sec.emailKey]}
                        style={{ color: "var(--primary)", fontWeight: 600, textDecoration: "none" }}
                      >
                        {SITE_EMAILS[sec.emailKey]}
                      </a>
                    </>
                  )}
                  {sec.bodyAfter || ""}
                </p>
              </section>
            ))}
          </div>
        </article>
      </main>
    </div>
  );
}
