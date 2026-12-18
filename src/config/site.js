export const SITE_EMAILS = Object.freeze({
  contact: "contato@sasyra.com.br",
  privacy: "privacidade@sasyra.com.br",
});

export const SITE_MAILTO = Object.freeze({
  contact: `mailto:${SITE_EMAILS.contact}`,
  privacy: `mailto:${SITE_EMAILS.privacy}`,
});

export const SITE_COMPANY = Object.freeze({
  brandName: "SASYRA",
  legalName: "SASYRA Tecnologia em Saúde",
  cnpj: "69.397.814/0001-08",
  domain: "https://sasyra.com.br",
  supportHours: "Segunda a sexta, das 9h às 18h (horário de Brasília)",
  termsVersion: "2026-12-v2",
});

export const SITE_SOCIAL = Object.freeze({
  instagramUrl: "https://instagram.com/sasyra.app",
  instagramHandle: "@sasyra.app",
});

export const AI_CLINICAL_DISCLAIMER_PT =
  "Aviso Clínico (IA e COFFITO): Este conteúdo gerado com apoio de Inteligência Artificial tem caráter estritamente auxiliar/sugestivo, não constitui diagnóstico médico ou prescrição autônoma (software de apoio documental — não classificado como dispositivo médico/SaMD) e exige revisão técnica, validação clínica e assinatura obrigatória do fisioterapeuta habilitado (CREFITO).";

export const AI_CLINICAL_DISCLAIMER_EN =
  "Clinical Notice (AI & Professional Responsibility): AI-assisted output is strictly an informational decision-support suggestion, does not constitute autonomous medical diagnosis (non-SaMD documentation tool), and requires mandatory clinical review, validation, and signature by a licensed clinician.";

const PRODUCTION_HOSTS = ["sasyra.com.br", "www.sasyra.com.br", "kleberherlon.github.io"];

export function getEnvironmentInfo() {
  const host = typeof window !== "undefined" ? (window.location?.hostname || "") : "";
  const isProduction = PRODUCTION_HOSTS.some((h) => host === h || host.endsWith("." + h));
  return {
    host,
    isProduction,
    label: isProduction ? "Produção" : "Ambiente de Testes",
  };
}

export function buildSupportMailto(subject = "Suporte SASYRA", body = "") {
  const params = new URLSearchParams();
  if (subject) params.set("subject", subject);
  if (body) params.set("body", body);
  const query = params.toString();
  return `${SITE_MAILTO.contact}${query ? `?${query}` : ""}`;
}
