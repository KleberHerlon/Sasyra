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
    if (!sd.faseAtual && plan.currentPhase) sd.faseAtual = plan.currentPhase;
    const freqDur = [plan.sessionFrequency, plan.sessionDuration].filter(Boolean).join(" · ");
    if (!sd.frequenciaDuracaoPresenca && freqDur) sd.frequenciaDuracaoPresenca = `${freqDur} · Presente`;
    if (!sd.programaDomiciliarDetalhado && plan.homeGuidelines) sd.programaDomiciliarDetalhado = plan.homeGuidelines;
    const criteria = [plan.progressionCriteria, plan.dischargeCriteria, plan.referralCriteria].filter(Boolean).join(" | ");
    if (!sd.criteriosAvancoAltaEncaminhamento && criteria) sd.criteriosAvancoAltaEncaminhamento = criteria;
    if (!sd.redFlagsItemizados && Array.isArray(plan.redFlags) && plan.redFlags.length > 0) {
      sd.redFlagsItemizados = plan.redFlags.join("; ");
    }
  }
  return sd;
}

export function buildPreFilledSessionPatch(items = [], categories = [], currentProcs = [], currentStructured = {}, plan = null) {
  const tags = [];
  const prevSd = currentStructured || {};
  const byCategory = { ...(prevSd.byCategory || {}) };
  let primaryExerciseItem = null;

  for (const cat of categories || []) {
    const catItems = (items || []).filter(
      (it) => it.status !== "nao_feito" && matchItemToCategories(it, [cat]).length > 0
    );
    if (catItems.length === 0) continue;
    for (const it of catItems) {
      for (const tag of matchProcedureTagsForItem(it, [cat])) {
        if (!tags.includes(tag)) tags.push(tag);
      }
    }
    const first = catItems[0];
    const existingCat = byCategory[cat.category] || {};
    const catPatch = { ...existingCat };
    if (!catPatch.exercicio) catPatch.exercicio = catItems.map((i) => i.name).filter(Boolean).join(" · ");
    if (!catPatch.series && first.sets) catPatch.series = String(first.sets);
    if (!catPatch.repeticoes && first.reps) catPatch.repeticoes = String(first.reps);
    if (!catPatch.carga && first.load) catPatch.carga = String(first.load);
    if (!catPatch.tempo && first.time) catPatch.tempo = String(first.time);
    if (!catPatch.borgAlvo && first.targetIntensity) catPatch.borgAlvo = String(first.targetIntensity);
    if (!catPatch.borgRealizado && first.realizedIntensity) catPatch.borgRealizado = String(first.realizedIntensity);

    if (cat.category === "Terapia Manual" && !catPatch.manualTecnicaGrauDose) {
      const dose = [first.sets && first.reps ? `${first.sets}x${first.reps}` : "", first.load, first.time].filter(Boolean).join(" · ");
      catPatch.manualTecnicaGrauDose = [first.name, dose].filter(Boolean).join(" · ");
    }
    if ((cat.category === "Eletroterapia" || cat.category === "Termoterapia") && !catPatch.eletroTermoParametros) {
      const params = [first.name, first.time, first.load].filter(Boolean).join(" · ");
      catPatch.eletroTermoParametros = params;
    }

    byCategory[cat.category] = catPatch;
    if (!primaryExerciseItem && (cat.category === "Cinesioterapia e Exercícios" || cat.category === "Fortalecimento Funcional" || cat.category === "Treino de Marcha")) {
      primaryExerciseItem = first;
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
