/**
 * Anonimização LGPD obrigatória antes de enviar dados clínicos a APIs externas de IA.
 * Remove nome completo, e-mail, telefone e documentos (CPF, RG, CNS),
 * preservando integralmente parâmetros clínicos (idade, sexo, lateralidade, EVA, ADM, MRC, escalas e flags).
 */

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function calculateAgeYears(birthDate, now = new Date()) {
  if (!birthDate) return "";
  const ts = new Date(birthDate).getTime();
  if (!Number.isFinite(ts)) return "";
  const years = Math.floor((now.getTime() - ts) / 31557600000);
  if (!Number.isFinite(years) || years < 0 || years > 130) return "";
  return `${years} anos`;
}

export function buildAnonymizedPatientHeader({ sexo, idade, dataNasc, lateralidade, profissao } = {}) {
  const ageLabel = idade || calculateAgeYears(dataNasc) || "Não informada";
  const parts = [
    `Paciente: [ANONIMIZADO]`,
    `Idade: ${ageLabel}`,
    `Sexo: ${sexo || "Não informado"}`,
  ];
  if (lateralidade) parts.push(`Lateralidade: ${lateralidade}`);
  if (profissao) parts.push(`Ocupação: ${profissao}`);
  return parts.join(", ");
}

export function anonymizeClinicalText(text, knownPii = {}) {
  if (!text || typeof text !== "string") return "";
  let out = text;

  // 1. Remover campos explícitos conhecidos do paciente (se fornecidos)
  const knownFields = [
    { val: knownPii.patientName, repl: "[PACIENTE_ANONIMIZADO]" },
    { val: knownPii.email, repl: "[EMAIL_REMOVIDO]" },
    { val: knownPii.phone, repl: "[TELEFONE_REMOVIDO]" },
    { val: knownPii.cpf, repl: "[CPF_REMOVIDO]" },
    { val: knownPii.document, repl: "[DOCUMENTO_REMOVIDO]" },
  ];

  for (const { val, repl } of knownFields) {
    if (!val || typeof val !== "string") continue;
    const trimmed = val.trim();
    if (trimmed.length >= 2 && !/^paciente(\s+anonimizado)?$/i.test(trimmed)) {
      out = out.replace(new RegExp(escapeRegExp(trimmed), "gi"), repl);
    }
  }

  // 2. Mascarar cabeçalho "Paciente: <Nome>" mantendo demais campos clínicos da linha
  out = out.replace(
    /\b(Paciente\s*:\s*)([^,\n|;]+)/gi,
    (_m, prefix, rawVal) => {
      const cleanVal = String(rawVal || "").trim();
      if (/^\[?(?:ANONIMIZADO|PACIENTE_ANONIMIZADO)\]?$/i.test(cleanVal)) {
        return `${prefix}[ANONIMIZADO]`;
      }
      return `${prefix}[ANONIMIZADO]`;
    }
  );

  // 3. Remover e-mails
  out = out.replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, "[EMAIL_REMOVIDO]");

  // 4. Remover CPF (000.000.000-00 ou 11 dígitos rotulados)
  out = out.replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF_REMOVIDO]");
  out = out.replace(/\bCPF\s*[:#-]?\s*\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/gi, "CPF: [CPF_REMOVIDO]");

  // 5. Remover RG / CNS / Cartão SUS / Prontuário documental rotulado
  out = out.replace(/\b(?:RG|CNH|CNS|Cart[ãa]o\s+SUS)\s*[:#-]?\s*[\d.\-XxA-Za-z]{5,20}\b/gi, "[DOCUMENTO_REMOVIDO]");

  // 6. Remover telefones (com DDD ou formato XXXX-XXXX / XXXXX-XXXX, sem afetar datas YYYY-MM-DD)
  out = out.replace(
    /(?:\+?\d{1,3}[\s.-])?(?:\(\d{2}\)\s?|\b\d{2}\s)(?:9?\d{4})[-\s.]?\d{4}\b/g,
    "[TELEFONE_REMOVIDO]"
  );
  out = out.replace(/\b9?\d{4}-\d{4}\b/g, "[TELEFONE_REMOVIDO]");
  out = out.replace(/\b(?:Tel(?:efone)?|Cel(?:ular)?|WhatsApp)\s*[:#-]?\s*[\d()\s+.-]{8,20}/gi, "[TELEFONE_REMOVIDO]");

  // 7. Remover data de nascimento literal caso apareça após "nasc."
  out = out.replace(/\bnasc\.?\s*[:=]?\s*\d{4}-\d{2}-\d{2}\b/gi, "nasc.: [ANONIMIZADO]");
  out = out.replace(/\bnasc\.?\s*[:=]?\s*\d{2}\/\d{2}\/\d{4}\b/gi, "nasc.: [ANONIMIZADO]");

  return out;
}

export function anonymizeMessagesForExternalAI(messages = [], knownPii = {}) {
  return (messages || []).map(msg => ({
    ...msg,
    content: typeof msg?.content === "string"
      ? anonymizeClinicalText(msg.content, knownPii)
      : anonymizeClinicalText(JSON.stringify(msg?.content ?? ""), knownPii),
  }));
}
