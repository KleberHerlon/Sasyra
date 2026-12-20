import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, FileCheck2, FileText, Moon, ShieldCheck, Sun } from "lucide-react";
import SasyraLogo from "../components/SasyraLogo";
import LanguageSwitcher from "../components/LanguageSwitcher";
import { applyTheme, getInitialTheme } from "../utils/theme";
import { SITE_COMPANY, SITE_EMAILS, SITE_MAILTO } from "../config/site";

const LEGAL_CONTENT = {
  "pt-BR": {
    terms: [
      {
        heading: "1. Identificação do Fornecedor (Decreto nº 7.962/2013)",
        body: `${SITE_COMPANY.legalName} ("SASYRA"), inscrita no CNPJ sob o nº ${SITE_COMPANY.cnpj}, disponibiliza a plataforma web acessível em ${SITE_COMPANY.domain}, com canal oficial de atendimento ao cliente em ${SITE_EMAILS.contact} (${SITE_COMPANY.supportHours}).`,
      },
      {
        heading: "2. Objeto, Escopo Clínico e Enquadramento Regulatório (Não-SaMD)",
        body: "O SASYRA é uma plataforma SaaS de prontuário eletrônico fisioterapêutico, cálculo automatizado de escalas funcionais validadas e apoio à organização de dados clínicos voltada exclusivamente a profissionais de saúde legalmente habilitados (Fisioterapeutas com inscrição ativa no CREFITO). O software NÃO realiza diagnóstico médico ou clínico autônomo, NÃO prescreve tratamentos de forma independente e não constitui dispositivo médico / Software as a Medical Device (SaMD) perante a Anvisa.",
      },
      {
        heading: "3. Isenção de Responsabilidade Clínica sobre Inteligência Artificial",
        body: "Os resumos, classificações CIF/OMS e sugestões de conduta gerados com apoio de Inteligência Artificial utilizam curadoria restrita a diretrizes e periódicos indexados (PubMed/MEDLINE, PEDro, Cochrane, JOSPT, BJSM, Spine, Stroke, ERJ, ATS/ERS, ASSOBRAFIR e SBC) e possuem caráter estritamente auxiliar/informativo. Todo conteúdo gerado por IA exige revisão crítica, validação presencial, adequação individualizada e assinatura obrigatória do fisioterapeuta responsável (CREFITO), único detentor da responsabilidade técnica e ético-profissional.",
      },
      {
        heading: "4. Conformidade com Prontuário Eletrônico (Resolução COFFITO nº 414/2012)",
        body: "Os registros clínicos e laudos emitidos pelo SASYRA estruturam a identificação obrigatória do profissional responsável (Nome Completo e número de registro no CREFITO), identificação do paciente, anamnese, exame físico, escalas funcionais e registro cronológico com data e hora nas evoluções. Nos termos da Resolução COFFITO nº 414/2012, compete ao profissional ou clínica Controladora manter a guarda dos prontuários pelo prazo legal mínimo de 5 (cinco) anos.",
      },
      {
        heading: "5. Trial Gratuito, Planos, Limites de IA, Pagamento e Cancelamento Sem Burocracia",
        body: "Novas contas recebem acesso ao Trial Gratuito (7 dias ou até 5 avaliações com IA em até 2 módulos ativos, sem cartão de crédito), mediante confirmação de e-mail antes do acesso. Ao atingir 5 avaliações com IA ou 7 dias, a conta entra em modo somente leitura (leitura, cópia em texto simples e exportação .txt preservadas; novas gravações bloqueadas até contratação). Os planos pagos incluem: Essencial / 1 Especialidade (R$ 69,90/mês, 1 módulo e 30 análises de IA/mês), Combo 2 Especialidades (R$ 119,90/mês, 2 módulos e 60 análises de IA/mês) e All Access (R$ 149,90/mês, 3 módulos ativos, futuras atualizações e 120 análises de IA/mês), com descontos de 10% no ciclo trimestral e 20% no ciclo anual. Pagamentos e cobranças são processados por gateways certificados (Asaas/Stripe), sem cobrança automática durante o Trial; ao atingir o limite mensal de IA, novas análises não são cobradas sem confirmação expressa, mantendo o prontuário acessível. O assinante pode cancelar a renovação a qualquer momento, sem multa e sem burocracia, diretamente em Configurações da Assinatura ou pelo e-mail contato@sasyra.com.br, garantido o direito de arrependimento em até 7 (sete) dias corridos da contratação inicial (Art. 49 do CDC).",
      },
      {
        heading: "6. Garantia Expressa de Portabilidade e Download Completo no Cancelamento",
        body: "Fica expressamente garantido ao assinante que, em caso de cancelamento da assinatura ou término do Trial Gratuito (modo somente leitura), o SASYRA não reterá nem bloqueará seus registros clínicos: o profissional manterá acesso irrestrito e gratuito à visualização na tela, cópia em texto simples e exportação integral em texto puro (.txt) e backup estruturado (JSON) para cumprir o prazo legal mínimo de guarda de 5 (cinco) anos exigido pelo COFFITO. Recursos avançados de formatação (PDF timbrado, impressão formatada e envio direto por WhatsApp ao paciente ou médico) são exclusivos dos planos pagos.",
      },
      {
        heading: "7. Propriedade Intelectual, Uso Aceitável e Foro",
        body: "É vedado compartilhar credenciais individuais com terceiros não autorizados, realizar engenharia reversa ou burlar controles de cota. A marca SASYRA, logotipo, interface e motores de cálculo pertencem aos seus titulares. Dúvidas, suporte ou solicitações contratuais devem ser dirigidas a",
        emailKey: "contact",
        bodyAfter: ". Estes Termos são regidos pelas leis da República Federativa do Brasil.",
      },
    ],
    privacy: [
      {
        heading: "1. Conformidade com a LGPD (Lei nº 13.709/2018)",
        body: `${SITE_COMPANY.legalName} (CNPJ ${SITE_COMPANY.cnpj}) trata dados cadastrais dos profissionais assinantes e viabiliza o armazenamento seguro de dados pessoais e dados pessoais sensíveis de saúde (Art. 5º, II e Art. 11 da LGPD) sob os princípios de finalidade, adequação, necessidade, transparência e segurança.`,
      },
      {
        heading: "2. Definição Expressa de Papéis: Controlador vs. Operador",
        body: "Para todos os fins da Lei nº 13.709/2018 (LGPD), o Fisioterapeuta ou Clínica assinante é o único CONTROLADOR dos dados pessoais e dados sensíveis de saúde de seus pacientes inseridos na plataforma, cabendo-lhe definir as finalidades do atendimento clínico e assegurar a base legal aplicável (tutela da saúde — Art. 7º, VIII e Art. 11, II, 'f', ou consentimento do titular). O SASYRA atua exclusivamente como OPERADOR tecnológico, processando e armazenando tais informações unicamente sob as instruções e em benefício do Controlador.",
      },
      {
        heading: "3. Anonimização Obrigatória Prévia à Inteligência Artificial Externa",
        body: "Antes de enviar qualquer resumo clínico para processamento por provedor externo de Inteligência Artificial (Google Gemini API), o servidor do SASYRA executa camada automática de anonimização (LGPD De-Identification), removendo nome completo do paciente, e-mail, telefone, CPF, RG e CNS, transmitindo exclusivamente parâmetros clínicos estruturados e não identificáveis.",
      },
      {
        heading: "4. Segurança da Informação, Criptografia e Isolamento por Usuário (RLS)",
        body: "Todo o tráfego de dados entre navegador, API e banco de dados utiliza criptografia em trânsito via HTTPS/TLS. No banco de dados (PostgreSQL/Supabase), todas as tabelas clínicas aplicam políticas estritas de isolamento lógico por usuário (Row-Level Security — RLS com auth.uid()), impedindo tecnicamente que um profissional ou clínica acesse registros de outro assinante. Dados de pagamento são processados diretamente por gateways certificados (Asaas/Stripe), sem armazenamento de dados completos de cartão no SASYRA.",
      },
      {
        heading: "5. Portabilidade, Download no Cancelamento e Guarda Legal de 5 Anos (COFFITO)",
        body: "Mesmo após solicitação de cancelamento da assinatura ou encerramento do Trial (modo somente leitura), o assinante Controlador possui direito garantido e funcional de realizar a exportação e o download gratuito de todos os prontuários, avaliações, evoluções e laudos em texto simples (.txt) e backup estruturado (JSON) na seção Configurações da Assinatura e nos relatórios em tela, garantindo a continuidade da guarda documental mínima de 5 anos exigida pela Resolução COFFITO nº 414/2012. A emissão de PDF timbrado, impressão formatada e envio por WhatsApp são exclusivos de planos pagos.",
      },
      {
        heading: "6. Direitos dos Titulares e Encarregado pelo Tratamento de Dados (DPO)",
        body: "Requisições referentes ao Art. 18 da LGPD (confirmação de tratamento, acesso, correção, portabilidade, revogação de consentimento ou eliminação após os prazos legais) podem ser enviadas diretamente ao nosso Encarregado de Dados (DPO) pelo canal",
        emailKey: "privacy",
        bodyAfter: ".",
      },
    ],
    consent: [
      {
        heading: "1. Ciência e Aceite do Profissional Controlador (LGPD — Lei nº 13.709/2018)",
        body: `Ao criar sua conta e marcar o aceite eletrônico no SASYRA (${SITE_COMPANY.legalName}, CNPJ ${SITE_COMPANY.cnpj}), o profissional assinante declara estar regularmente habilitado para o exercício profissional e reconhece atuar como CONTROLADOR dos dados pessoais e sensíveis de saúde de seus pacientes, comprometendo-se a informar os pacientes e colher o respectivo amparo legal/consentimento antes do registro em prontuário eletrônico.`,
      },
      {
        heading: "2. Autorização de Operação Tecnológica pelo SASYRA (Operador)",
        body: "O assinante consente que o SASYRA, na qualidade exclusiva de OPERADOR, armazene, organize, criptografe em trânsito (HTTPS/TLS), aplique anonimização prévia em chamadas de IA e processe seus dados cadastrais (nome, e-mail, registro CREFITO) bem como os registros clínicos inseridos sob isolamento estrito por conta (Row-Level Security).",
      },
      {
        heading: "3. Ciência sobre Uso Auxiliar de Inteligência Artificial (Não-SaMD)",
        body: "O assinante declara plena ciência de que todas as análises, protocolos, metas e códigos CIF gerados por Inteligência Artificial no SASYRA constituem ferramenta auxiliar de apoio documental, não substituem a avaliação clínica presencial, não configuram diagnóstico médico autônomo e dependem de conferência e assinatura obrigatória do fisioterapeuta habilitado.",
      },
      {
        heading: "4. Portabilidade Garantida e Guarda Mínima COFFITO (5 Anos)",
        body: "O assinante declara ciência de que pode cancelar sua assinatura a qualquer momento sem burocracia e exercer imediatamente a visualização, cópia em texto simples e exportação integral de todos os prontuários, avaliações, evoluções e laudos em texto simples (.txt) e JSON (sendo PDF timbrado, impressão e envio por WhatsApp exclusivos de planos pagos), mantendo autonomia para cumprir a guarda mínima de 5 anos prevista na Resolução COFFITO nº 414/2012. Solicitações de privacidade e revogação podem ser enviadas para",
        emailKey: "privacy",
        bodyAfter: ".",
      },
    ],
  },
  en: {
    terms: [
      {
        heading: "1. Company Identification",
        body: `${SITE_COMPANY.legalName} ("SASYRA"), Brazilian Corporate Tax ID (CNPJ) ${SITE_COMPANY.cnpj}, operates the clinical platform at ${SITE_COMPANY.domain}, with official customer support at ${SITE_EMAILS.contact}.`,
      },
      {
        heading: "2. Scope, Non-Diagnostic Status (Non-SaMD)",
        body: "SASYRA is a SaaS electronic health record (EHR) and evidence-based decision-support platform designed exclusively for licensed healthcare professionals. The software does NOT perform autonomous medical diagnosis and is not a Software as a Medical Device (SaMD).",
      },
      {
        heading: "3. AI Clinical Responsibility Disclaimer",
        body: "AI outputs follow strict scientific curation (PubMed/MEDLINE, PEDro, Cochrane, JOSPT, BJSM, Spine, Stroke, ERJ, ATS/ERS, ASSOBRAFIR, and SBC) strictly as informational assistance. Every clinical note, ICF code, and intervention must be reviewed, validated, and signed by a licensed clinician.",
      },
      {
        heading: "4. Electronic Health Record Compliance (COFFITO Resolution No. 414/2012)",
        body: "Reports display clinician full name and license number (CREFITO) plus chronological timestamps on session notes. The subscribing clinician/clinic (Controller) remains responsible for mandatory minimum 5-year medical record retention.",
      },
      {
        heading: "5. Free Trial, Subscriptions & Hassle-Free Cancellation",
        body: "New accounts receive a Free Trial (7 days or 5 full AI assessments). Paid plans renew per the chosen cycle and may be canceled at any time without penalty directly in Subscription Settings or via support email, observing the 7-day statutory withdrawal right.",
      },
      {
        heading: "6. Guaranteed Data Portability & Full Export on Cancellation",
        body: "Upon cancellation or trial expiration, SASYRA guarantees unrestricted access to export and download 100% of patient charts, assessments, progress notes, and reports in readable formats (printable PDF/HTML dossier and structured JSON) with zero data lock-in so clinicians comply with the 5-year statutory retention period.",
      },
      {
        heading: "7. Contact & Support",
        body: "For support, contractual inquiries, or cancellation assistance, contact",
        emailKey: "contact",
        bodyAfter: ".",
      },
    ],
    privacy: [
      {
        heading: "1. Data Protection Compliance (LGPD — Law No. 13.709/2018)",
        body: `${SITE_COMPANY.legalName} (CNPJ ${SITE_COMPANY.cnpj}) processes professional account data and hosts sensitive patient health records under strict purpose limitation, minimization, and security safeguards.`,
      },
      {
        heading: "2. Controller and Processor Roles",
        body: "The subscribing clinician or clinic is expressly the Data Controller of all patient personal and sensitive health data, responsible for clinical legal basis. SASYRA acts strictly as a technological Data Processor operating solely under the Controller's instructions.",
      },
      {
        heading: "3. Mandatory De-Identification Prior to External AI",
        body: "Before any external AI inference (Google Gemini API), SASYRA server-side middleware strips patient full names, emails, phones, and national IDs, transmitting strictly de-identified clinical metrics.",
      },
      {
        heading: "4. Security, Encryption, and Row-Level Isolation",
        body: "All traffic is encrypted in transit via HTTPS/TLS, and database tables enforce per-user Row-Level Security (Postgres RLS), preventing cross-account data access. Payments are handled directly by certified gateways (Asaas/Stripe).",
      },
      {
        heading: "5. Portability & 5-Year Statutory Retention Export",
        body: "Subscribers may download all EHR records in readable PDF/HTML and JSON formats at any time — including upon cancellation — via Subscription Settings. Requests under LGPD Art. 18 may be submitted to our DPO at",
        emailKey: "privacy",
        bodyAfter: ".",
      },
    ],
    consent: [
      {
        heading: "1. Data Controller Acknowledgment (LGPD)",
        body: `By creating an account with ${SITE_COMPANY.legalName} (CNPJ ${SITE_COMPANY.cnpj}), the licensed clinician acknowledges acting as Data Controller for patient health records and agrees to secure appropriate patient legal basis/consent prior to entry.`,
      },
      {
        heading: "2. Authorization of Technological Processing (Data Processor)",
        body: "The subscriber authorizes SASYRA, acting strictly as Data Processor, to store, encrypt in transit (HTTPS/TLS), enforce per-user isolation (RLS), and de-identify clinical parameters prior to AI processing.",
      },
      {
        heading: "3. AI Decision-Support & Portability Acknowledgment",
        body: "The subscriber acknowledges that AI outputs are strictly informational and require clinician validation/signature, and confirms awareness of guaranteed full EHR download upon cancellation. DPO contact:",
        emailKey: "privacy",
        bodyAfter: ".",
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
  const resolvedType = type === "privacy" ? "privacy" : (type === "consent" ? "consent" : "terms");
  const isPrivacy = resolvedType === "privacy";
  const isConsent = resolvedType === "consent";
  const sections = LEGAL_CONTENT[lang][resolvedType];

  const pageTitle = isPrivacy
    ? t("legal.privacyTitle")
    : (isConsent ? t("legal.consentTitle") : t("legal.termsTitle"));
  const pageSubtitle = isPrivacy
    ? t("legal.privacySubtitle")
    : (isConsent ? t("legal.consentSubtitle") : t("legal.termsSubtitle"));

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
              color: isPrivacy || isConsent ? "var(--emerald)" : "var(--primary)",
              background: isPrivacy || isConsent ? "var(--emeraldBg)" : "var(--greenBg)",
              padding: "4px 10px",
              borderRadius: 999,
            }}>
              {isPrivacy ? <ShieldCheck size={14} strokeWidth={1.8} /> : (isConsent ? <FileCheck2 size={14} strokeWidth={1.8} /> : <FileText size={14} strokeWidth={1.8} />)}
              {t("legal.lastUpdated")}
            </span>

            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              {!isPrivacy && (
                <Link to="/privacidade" style={{ fontSize: 12, fontWeight: 600, color: "var(--primary)", textDecoration: "none" }}>
                  {t("legal.switchToPrivacy")}
                </Link>
              )}
              {resolvedType !== "terms" && (
                <Link to="/termos" style={{ fontSize: 12, fontWeight: 600, color: "var(--primary)", textDecoration: "none" }}>
                  {t("legal.switchToTerms")}
                </Link>
              )}
              {!isConsent && (
                <Link to="/consentimento" style={{ fontSize: 12, fontWeight: 600, color: "var(--primary)", textDecoration: "none" }}>
                  {t("legal.switchToConsent")}
                </Link>
              )}
            </div>
          </div>

          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 8px", letterSpacing: "-0.02em", color: "var(--text)" }}>
            {pageTitle}
          </h1>
          <p style={{ fontSize: 14, color: "var(--textSub)", lineHeight: 1.55, margin: "0 0 24px" }}>
            {pageSubtitle}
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

          <div style={{
            marginTop: 24,
            paddingTop: 16,
            borderTop: "1px solid var(--border)",
            fontSize: 12,
            color: "var(--textMuted)",
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}>
            <span>
              <strong>{SITE_COMPANY.legalName}</strong> · CNPJ {SITE_COMPANY.cnpj}
            </span>
            <span>
              Suporte:{" "}
              <a href={SITE_MAILTO.contact} style={{ color: "var(--primary)", fontWeight: 600, textDecoration: "none" }}>
                {SITE_EMAILS.contact}
              </a>
              {" · "}DPO/LGPD:{" "}
              <a href={SITE_MAILTO.privacy} style={{ color: "var(--primary)", fontWeight: 600, textDecoration: "none" }}>
                {SITE_EMAILS.privacy}
              </a>
            </span>
          </div>
        </article>
      </main>
    </div>
  );
}
