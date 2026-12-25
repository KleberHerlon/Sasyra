/**
 * Mapeamento interno entre itens do plano estruturado / roteiro guiado
 * e os painéis de procedimentos existentes (Orto, Neuro, Cardio).
 * Usado apenas na tela interna de trabalho — nunca exposto em relatórios/PDF/WhatsApp.
 */

function normText(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

const CATEGORY_RULES = [
  // Ortopedia / Geral
  {
    category: "Cinesioterapia e Exercícios",
    keywords: ["cinesio", "exerc", "forca", "fortalec", "carga", "resist", "proprio", "funcional", "neuromotor", "pilates", "rpg", "manguito", "rotador", "isometr", "ativo-assist", "ativo assist", "escapul", "excentr", "concentr", "mobilidade", "pendular", "elevacao", "acima da cabeca"],
  },
  {
    category: "Terapia Manual",
    keywords: ["manual", "mobiliza", "manipula", "libera", "miofasc", "massagem", "dry needling", "agulha", "ventosa", "tracao", "deslizamento", "artrocinem"],
  },
  {
    category: "Eletroterapia",
    keywords: ["eletro", "tens", "fes", "ultrassom", "laser", "magneto", "corrente"],
  },
  {
    category: "Termoterapia",
    keywords: ["termo", "crio", "gelo", "calor", "bolsa termica"],
  },
  {
    category: "Alongamento",
    keywords: ["alongamento", "alongar", "flexibilidade", "stretching", "peitoral", "capsula", "encurtamento"],
  },
  {
    category: "Bandagens Funcionais",
    keywords: ["bandagem", "kinesio", "taping"],
  },
  {
    category: "Hidroterapia",
    keywords: ["hidro", "piscina", "aquatic"],
  },
  {
    category: "Abordagens Cognitivo-Comportamentais",
    keywords: ["pne", "educa", "ergonom", "domiciliar", "casa", "graded", "exposicao", "cft", "cognitiv"],
  },
  // Neurofuncional
  {
    category: "Treino de Marcha",
    keywords: ["marcha", "deambula", "esteira", "tandem", "obstacul", "passo"],
  },
  {
    category: "Controle de Tronco & Equilíbrio",
    keywords: ["tronco", "equilib", "berg", "bipedest", "unipodal", "dupla tarefa", "instavel", "alcance", "postural"],
  },
  {
    category: "Facilitação Neuromuscular",
    keywords: ["pnf", "fnp", "tarefa", "cimt", "sensori", "espelho", "biofeedback", "neuromuscular", "controle motor"],
  },
  {
    category: "Fortalecimento Funcional",
    keywords: ["fortalec", "forca", "resist", "potencia", "cadencia", "mmss", "mmii"],
  },
  {
    category: "Transferências",
    keywords: ["transfer", "cadeira", "cama", "sentar", "levantar", "chao"],
  },
  {
    category: "Recursos Adjuvantes",
    keywords: ["fes", "realidade virtual", "ortese", "afo", "assistiva", "cortical"],
  },
  {
    category: "Manutenção e Suporte",
    keywords: ["alongamento", "posicionamento", "mobiliza", "ventila", "cutanea"],
  },
  {
    category: "Educação e Orientação",
    keywords: ["cuidador", "domiciliar", "queda", "adesao", "pne", "educa"],
  },
];

export function matchItemToCategories(item, categories = []) {
  const haystack = normText(`${item?.name || ""} ${item?.phase || ""}`);
  if (!haystack) return [];
  const availableNames = new Set((categories || []).map((c) => c.category));
  const matched = [];
  for (const rule of CATEGORY_RULES) {
    if (!availableNames.has(rule.category)) continue;
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      matched.push(rule.category);
    }
  }
  return matched;
}

function splitClinicalClauses(text) {
  return String(text || "")
    .split(/[;\n]+|,\s*(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇa-záéíóúâêôãõç]{4,})|\s+\+\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

function pickPrimaryCategoryForClause(clause, categories = []) {
  const norm = normText(clause);
  if (!norm) return null;
  const availableNames = new Set((categories || []).map((c) => c.category));
  let bestCat = null;
  let bestScore = 0;
  for (const rule of CATEGORY_RULES) {
    if (!availableNames.has(rule.category)) continue;
    let score = 0;
    for (const kw of rule.keywords) {
      if (norm.includes(kw)) score += kw.length >= 7 ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = rule.category;
    }
  }
  return bestCat;
}

function extractInlineDose(clause, item = {}) {
  const text = String(clause || "");
  const rxMatch = text.match(/(\d+)\s*[x×]\s*(\d+)/i);
  const series = item.sets ? String(item.sets) : (rxMatch ? rxMatch[1] : "");
  const repeticoes = item.reps ? String(item.reps) : (rxMatch ? rxMatch[2] : "");
  const loadMatch = text.match(/(\d+(?:[.,]\d+)?\s*(?:kg|g|lb)|faixa(?:\s+el[áa]stica)?(?:\s+(?:leve|m[ée]dia|forte))?|theraband)/i);
  const carga = item.load ? String(item.load) : (loadMatch ? loadMatch[1].trim() : "");
  const timeMatch = text.match(/(\d+\s*(?:min|seg|s\b))/i);
  const tempo = item.time ? String(item.time) : (timeMatch ? timeMatch[1].trim() : "");
  return { series, repeticoes, carga, tempo };
}

export function mapChecklistToCategories(items = [], categories = []) {
  const matchedSet = new Set();
  for (const it of items || []) {
    for (const cat of matchItemToCategories(it, categories)) {
      matchedSet.add(cat);
    }
  }
  return Array.from(matchedSet);
}

const SPECIFIC_TAG_KEYWORDS = [
  { tag: "Exercício isométrico", keywords: ["isometr"] },
  { tag: "Exercício ativo-assistido", keywords: ["ativo-assist", "ativo assist", "pendular"] },
  { tag: "Fortalecimento de manguito rotador", keywords: ["manguito", "rotador"] },
  { tag: "Controle escapular", keywords: ["escapul"] },
  { tag: "Elevação acima da cabeça", keywords: ["acima da cabeca", "elevacao", "overhead"] },
  { tag: "Alongamento específico", keywords: ["alongamento especific", "peitoral", "capsula posterior", "seletivo"] },
  { tag: "Educação em ergonomia", keywords: ["ergonom", "postura laboral", "posto de trabalho"] },
  { tag: "Programa domiciliar", keywords: ["domiciliar", "em casa", "autocuidado"] },
];

export function matchProcedureTagsForItem(item, categories = []) {
  const haystack = normText(item?.name || "");
  if (!haystack) return [];
  const tags = [];
  for (const cat of categories || []) {
    const catMatched = matchItemToCategories(item, [cat]).length > 0;
    const itemHits = (cat.items || []).filter((proc) => haystack.includes(normText(proc)));
    const specHits = SPECIFIC_TAG_KEYWORDS
      .filter((r) => (cat.items || []).includes(r.tag) && r.keywords.some((kw) => haystack.includes(kw)))
      .map((r) => r.tag);
    if (itemHits.length > 0 || specHits.length > 0) {
      tags.push(...itemHits, ...specHits);
    } else if (catMatched && cat.items?.length > 0) {
      const primary = cat.items.find((p) => normText(p) === "cinesioterapia") || cat.items[0];
      tags.push(primary);
    }
  }
  return Array.from(new Set(tags));
}

export function buildDosePatchFromItem(item, currentStructured = {}, plan = null) {
  if (!item && !plan) return currentStructured;
  const sd = { ...(currentStructured || {}) };
  if (item) {
    if (!sd.exercicio && item.name) sd.exercicio = item.name;
    if (!sd.series && item.sets) sd.series = String(item.sets);
    if (!sd.repeticoes && item.reps) sd.repeticoes = String(item.reps);
    if (!sd.carga && item.load) sd.carga = String(item.load);
    if (!sd.tempo && item.time) sd.tempo = String(item.time);
    if (!sd.borgAlvo && item.targetIntensity) sd.borgAlvo = String(item.targetIntensity);
    if (!sd.borgRealizado && item.realizedIntensity) sd.borgRealizado = String(item.realizedIntensity);
  }
  if (plan) {
  const normalizeList = (val) =>
    (Array.isArray(val) ? val : [val])
      .flatMap((v) => String(v || "").split(/\s*[•\n]\s*|\.(?=\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/))
      .map((s) => s.replace(/^[\s.,:;•-]+|[\s.,:;]+$/g, "").trim())
      .filter((s) => s.length > 2 && !/^(?:crit[eé]rios?\s+de\s+(?:avan[cç]o|alta|encaminhamento)|red\s*flags?)$/i.test(s));
    if (!sd.faseAtual && plan.currentPhase) sd.faseAtual = plan.currentPhase;
    const freqDur = [plan.sessionFrequency, plan.sessionDuration].filter(Boolean).join(" · ");
    if (!sd.frequenciaDuracaoPresenca && freqDur) sd.frequenciaDuracaoPresenca = `${freqDur} · Presente`;
    const homeRaw = plan.homeGuidelines || (Array.isArray(plan.homeGuidance) ? normalizeList(plan.homeGuidance).join(" · ") : "");
    if (!sd.programaDomiciliarDetalhado && homeRaw) sd.programaDomiciliarDetalhado = homeRaw;
    const criteriaItems = Array.from(new Set([
      ...normalizeList(plan.progressionCriteria),
      ...normalizeList(plan.dischargeCriteria),
      ...normalizeList(plan.referralCriteria),
    ]));
    const criteria = criteriaItems.join(" · ");
    if (!sd.criteriosAvancoAltaEncaminhamento && criteria) sd.criteriosAvancoAltaEncaminhamento = criteria;
    if (!sd.redFlagsItemizados && Array.isArray(plan.redFlags) && plan.redFlags.length > 0) {
      const cleanFlags = Array.from(new Set(normalizeList(plan.redFlags)));
      if (cleanFlags.length > 0) sd.redFlagsItemizados = cleanFlags.join(" · ");
    }
  }
  return sd;
}

export function buildPreFilledSessionPatch(items = [], categories = [], currentProcs = [], currentStructured = {}, plan = null) {
  const tags = [];
  const prevSd = currentStructured || {};
  const byCategory = { ...(prevSd.byCategory || {}) };
  let primaryExerciseItem = null;

  // Agrupa cláusulas atômicas por categoria única (cada cláusula vai para NO MÁXIMO uma categoria)
  const clausesByCat = new Map();
  for (const it of items || []) {
    if (it.status === "nao_feito") continue;
    const clauses = splitClinicalClauses(it.name);
    for (const clause of clauses) {
      const catName = pickPrimaryCategoryForClause(clause, categories);
      if (!catName) continue;
      if (!clausesByCat.has(catName)) clausesByCat.set(catName, []);
      clausesByCat.get(catName).push({ clause, item: it, dose: extractInlineDose(clause, it) });
    }
  }

  for (const cat of categories || []) {
    const entries = clausesByCat.get(cat.category) || [];
    if (entries.length === 0) continue;
    for (const entry of entries) {
      for (const tag of matchProcedureTagsForItem({ name: entry.clause }, [cat])) {
        if (!tags.includes(tag)) tags.push(tag);
      }
    }
    const first = entries[0];
    const withDose = (field) => entries.map((e) => e.dose?.[field]).find(Boolean) || "";
    const existingCat = byCategory[cat.category] || {};
    const catPatch = { ...existingCat };
    if (!catPatch.exercicio) catPatch.exercicio = entries.map((e) => e.clause).filter(Boolean).join(" · ");
    const dSeries = withDose("series");
    const dReps = withDose("repeticoes");
    const dCarga = withDose("carga");
    const dTempo = withDose("tempo");
    if (!catPatch.series && dSeries) catPatch.series = dSeries;
    if (!catPatch.repeticoes && dReps) catPatch.repeticoes = dReps;
    if (!catPatch.carga && dCarga) catPatch.carga = dCarga;
    if (!catPatch.tempo && dTempo) catPatch.tempo = dTempo;
    if (!catPatch.borgAlvo && first.item.targetIntensity) catPatch.borgAlvo = String(first.item.targetIntensity);
    if (!catPatch.borgRealizado && first.item.realizedIntensity) catPatch.borgRealizado = String(first.item.realizedIntensity);

    if (cat.category === "Terapia Manual" && !catPatch.manualTecnicaGrauDose) {
      const dose = [catPatch.series && catPatch.repeticoes ? `${catPatch.series}x${catPatch.repeticoes}` : "", catPatch.carga, catPatch.tempo].filter(Boolean).join(" · ");
      catPatch.manualTecnicaGrauDose = [first.clause, dose].filter(Boolean).join(" · ");
    }
    if ((cat.category === "Eletroterapia" || cat.category === "Termoterapia") && !catPatch.eletroTermoParametros) {
      catPatch.eletroTermoParametros = [first.clause, catPatch.tempo, catPatch.carga].filter(Boolean).join(" · ");
    }

    byCategory[cat.category] = catPatch;
    if (!primaryExerciseItem && (cat.category === "Cinesioterapia e Exercícios" || cat.category === "Fortalecimento Funcional" || cat.category === "Treino de Marcha")) {
      primaryExerciseItem = {
        name: catPatch.exercicio,
        sets: catPatch.series,
        reps: catPatch.repeticoes,
        load: catPatch.carga,
        time: catPatch.tempo,
        targetIntensity: catPatch.borgAlvo,
        realizedIntensity: catPatch.borgRealizado,
      };
    }
  }

  const mergedProcs = Array.from(new Set([...(Array.isArray(currentProcs) ? currentProcs : []), ...tags]));
  const nextStructured = buildDosePatchFromItem(primaryExerciseItem, { ...prevSd, byCategory }, plan);
  if (!nextStructured.manualTecnicaGrauDose && byCategory["Terapia Manual"]?.manualTecnicaGrauDose) {
    nextStructured.manualTecnicaGrauDose = byCategory["Terapia Manual"].manualTecnicaGrauDose;
  }
  const eletroParam = byCategory["Eletroterapia"]?.eletroTermoParametros || byCategory["Termoterapia"]?.eletroTermoParametros;
  if (!nextStructured.eletroTermoParametros && eletroParam) {
    nextStructured.eletroTermoParametros = eletroParam;
  }
  return { procedimentos: mergedProcs, structuredDetails: nextStructured };
}
