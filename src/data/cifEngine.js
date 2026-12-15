import { CIF, CIF_DOMAINS } from "./cif.js";

/**
 * Motor Clínico CIF (OMS / COFFITO) para os 3 módulos ativos:
 *  - Ortopedia (`generateOrthoCIF` e `generateCIF`)
 *  - Neurofuncional (`generateNeuroCIF`)
 *  - Cardiorrespiratória (`generateCardioCIF`)
 *
 * Qualificadores oficiais OMS:
 *  0 = Nenhuma (0–4%), 1 = Ligeira (5–24%), 2 = Moderada (25–49%),
 *  3 = Grave (50–95%), 4 = Completa (96–100%), 8 = Não especificada, 9 = Não aplicável.
 * Fatores ambientais (`e`): barreira `.1` a `.4` | facilitador `+1` a `+4`.
 */

export function getCifDomain(code = "") {
  const letter = String(code).trim().charAt(0).toLowerCase();
  return CIF_DOMAINS[letter] ? letter : "b";
}

export function formatCifCode({ code, qualifier, polarity = "barrier" }) {
  if (!code) return "";
  if (qualifier === null || qualifier === undefined || qualifier === "") return String(code);
  const q = Number(qualifier);
  const domain = getCifDomain(code);
  if (domain === "e" && polarity === "facilitator" && q >= 0 && q <= 4) {
    return `${code}+${q}`;
  }
  return `${code}.${Number.isFinite(q) ? q : 8}`;
}

export function evaToQualifier(eva) {
  if (eva === null || eva === undefined || eva === "") return 8;
  const n = Number(eva);
  if (!Number.isFinite(n)) return 8;
  if (n <= 0) return 0;
  if (n <= 3) return 1;
  if (n <= 6) return 2;
  if (n <= 8) return 3;
  return 4;
}

export function romLossToQualifier(measured, ref) {
  const m = Number(measured);
  const r = Number(ref);
  if (!Number.isFinite(m) || !Number.isFinite(r) || r <= 0 || m < 0) return 8;
  const lossPct = Math.max(0, ((r - m) / r) * 100);
  if (lossPct < 5) return 0;
  if (lossPct < 25) return 1;
  if (lossPct < 50) return 2;
  if (lossPct < 96) return 3;
  return 4;
}

export function mrcToQualifier(mrc) {
  if (mrc === null || mrc === undefined || mrc === "") return 8;
  const n = Number(mrc);
  if (!Number.isFinite(n) || n < 0 || n > 5) return 8;
  if (n >= 5) return 0;
  if (n === 4) return 1;
  if (n === 3) return 2;
  if (n >= 1) return 3;
  return 4;
}

export function masToQualifier(mas) {
  if (mas === null || mas === undefined || mas === "") return 0;
  const s = String(mas).trim().toLowerCase();
  if (s === "0") return 0;
  if (s === "1" || s === "1+") return 1;
  if (s === "2") return 2;
  if (s === "3") return 3;
  if (s === "4") return 4;
  return 2;
}

export function bbsToQualifier(bbs) {
  const n = Number(bbs);
  if (!Number.isFinite(n)) return 8;
  if (n >= 45) return 0;
  if (n >= 41) return 1;
  if (n >= 21) return 2;
  if (n >= 10) return 3;
  return 4;
}

export function mifToQualifier(mif) {
  const n = Number(mif);
  if (!Number.isFinite(n)) return 8;
  if (n >= 108) return 0;
  if (n >= 90) return 1;
  if (n >= 54) return 2;
  if (n >= 27) return 3;
  return 4;
}

export function glasgowToQualifier(gcs) {
  const n = Number(gcs);
  if (!Number.isFinite(n)) return 8;
  if (n === 15) return 0;
  if (n >= 13) return 1;
  if (n >= 9) return 2;
  if (n >= 4) return 3;
  return 4;
}

export function tc6mPctToQualifier(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return 8;
  if (n >= 85) return 0;
  if (n >= 70) return 1;
  if (n >= 50) return 2;
  if (n >= 25) return 3;
  return 4;
}

export function nyhaToQualifier(nyha) {
  const s = String(nyha || "").trim().toUpperCase();
  if (!s) return 8;
  if (s === "I" || s === "1" || s.includes("CLASSE I ")) return 1;
  if (s === "IV" || s === "4") return 4;
  if (s === "III" || s === "3") return 3;
  if (s === "II" || s === "2") return 2;
  if (s.includes("I")) return 1;
  return 8;
}

export function borgToQualifier(borg) {
  const n = Number(borg);
  if (!Number.isFinite(n)) return 8;
  if (n <= 1) return 0;
  if (n <= 3) return 1;
  if (n <= 5) return 2;
  if (n <= 8) return 3;
  return 4;
}

export function vef1PctToQualifier(vef1Pct) {
  const n = Number(vef1Pct);
  if (!Number.isFinite(n)) return 8;
  if (n >= 80) return 0;
  if (n >= 50) return 2; // GOLD II moderado
  if (n >= 30) return 3; // GOLD III grave
  return 4;              // GOLD IV muito grave
}

function makeItem({ code, desc, qualifier, polarity }) {
  const domain = getCifDomain(code);
  const resolvedPolarity = domain === "e" ? (polarity || "barrier") : undefined;
  return {
    code,
    domain,
    desc: desc || CIF[code] || code,
    qualifier,
    ...(resolvedPolarity ? { polarity: resolvedPolarity } : {}),
    formatted: formatCifCode({ code, qualifier, polarity: resolvedPolarity }),
  };
}

function dedupeAndSortCif(items) {
  const map = new Map();
  for (const item of items) {
    if (!item?.code) continue;
    const prev = map.get(item.code);
    if (!prev || Number(item.qualifier) > Number(prev.qualifier)) {
      map.set(item.code, item);
    }
  }
  const order = { b: 0, s: 1, d: 2, e: 3 };
  return Array.from(map.values()).sort((a, b) => (order[a.domain] ?? 9) - (order[b.domain] ?? 9));
}

function inferOrthoStructureCodes({ localDor = [], queixaKeys = [], gonio = [], tests = {} }) {
  const structures = [];
  const regions = (localDor || []).join(" ").toLowerCase();
  const keys = (queixaKeys || []).join(" ").toLowerCase();
  const joints = (gonio || []).map(g => String(g?.joint || "").toLowerCase()).join(" ");
  const joined = `${regions} ${keys} ${joints}`;

  if (/lombar|lombociat|hernia-disco-lombar/.test(joined)) structures.push({ code: "s76002", q: 2 });
  if (/cervic/.test(joined)) structures.push({ code: "s76000", q: 2 });
  if (/tor[aá]cic/.test(joined)) structures.push({ code: "s76001", q: 2 });
  if (/ombro|manguito|subacrom|ombralgia|bra[çc]o/.test(joined)) structures.push({ code: "s720", q: 2 });
  if (/cotovelo|antebra[çc]o|punho|m[ãa]o|carpo/.test(joined)) structures.push({ code: "s730", q: 2 });
  if (/quadril|pelv|sacro|coxartrose|gl[uú]teo/.test(joined)) structures.push({ code: "s740", q: 2 });
  if (/joelho|lca|lcp|menisc|patel|gonalgia|artrose-joelho/.test(joined)) structures.push({ code: "s75011", q: 2 });
  if (/tornozelo|p[eé]|fascite|aquiles/.test(joined)) structures.push({ code: "s7502", q: 2 });

  const hasPositiveTest = Object.values(tests || {}).some(v => v === "Positivo");
  const hasLigamentTest = Object.entries(tests || {}).some(
    ([k, v]) => v === "Positivo" && /lachman|gaveta|pivot|valgo|varo|estabilidade|thompson/i.test(k)
  );
  if (hasLigamentTest) {
    structures.push({ code: "s7703", q: 3 });
  } else if (hasPositiveTest && structures.length === 0) {
    structures.push({ code: "s770", q: 2 });
  }
  return structures;
}

/**
 * Gerador CIF completo (4 domínios b/s/d/e + qualificadores OMS) para Ortopedia.
 */
export function generateOrthoCIF({
  evaMov,
  evaRep,
  avds = [],
  localDor = [],
  gonio = [],
  forca = [],
  tests = {},
  yellowFlags = [],
  tempoDor = "",
  queixaKeys = [],
  environmentalFactors = null,
} = {}) {
  void tempoDor;
  const items = [];

  // 1. Dor (b280 + topografia)
  const painMax = Math.max(
    evaMov !== null && evaMov !== undefined && evaMov !== "" ? Number(evaMov) : -1,
    evaRep !== null && evaRep !== undefined && evaRep !== "" ? Number(evaRep) : -1
  );
  if (painMax >= 1) {
    const qPain = evaToQualifier(painMax);
    items.push(makeItem({ code: "b280", desc: CIF.b280, qualifier: qPain }));

    const locText = (localDor || []).join(" ").toLowerCase();
    if (/cervic|cabe[çc]a/.test(locText)) items.push(makeItem({ code: "b28010", qualifier: qPain }));
    if (/lombar|tor[aá]cic|sacro/.test(locText)) items.push(makeItem({ code: "b28013", qualifier: qPain }));
    if (/ombro|bra[çc]o|cotovelo|antebra[çc]o|m[ãa]o|punho/.test(locText)) items.push(makeItem({ code: "b28014", qualifier: qPain }));
    if (/quadril|joelho|perna|tornozelo|p[eé]|gl[uú]teo/.test(locText)) items.push(makeItem({ code: "b28015", qualifier: qPain }));
  }

  // 2. Mobilidade articular (Goniometria — b710)
  const gonioLosses = (gonio || [])
    .filter(g => g?.value !== "" && g?.value !== null && g?.value !== undefined)
    .map(g => (g.ref ? romLossToQualifier(g.value, g.ref) : (Number(g.value) < 60 ? 2 : 1)));
  if (gonioLosses.length > 0) {
    const maxRomQ = Math.max(...gonioLosses);
    if (maxRomQ > 0) {
      items.push(makeItem({ code: "b710", qualifier: maxRomQ }));
    }
  }

  // 3. Força muscular (MRC — b730)
  const mrcValues = (forca || [])
    .filter(r => r?.value !== "" && r?.value !== null && r?.value !== undefined)
    .map(r => mrcToQualifier(r.value));
  if (mrcValues.length > 0) {
    const maxMrcQ = Math.max(...mrcValues.filter(q => q !== 8), 0);
    if (maxMrcQ > 0) {
      items.push(makeItem({ code: "b730", qualifier: maxMrcQ }));
    }
  }

  // 4. Estabilidade articular (b715) quando testes ligamentares/instabilidade forem positivos
  const hasStabilityPositive = Object.entries(tests || {}).some(
    ([k, v]) => v === "Positivo" && /lachman|gaveta|pivot|apreens[ãa]o|instabil|valgo|varo/i.test(k)
  );
  if (hasStabilityPositive) {
    items.push(makeItem({ code: "b715", qualifier: 3 }));
  }

  // 5. Sono (b134 — corrigido do código errado d4702) e fatores psicossociais (b1265 / b152)
  if (avds?.includes("Dormir")) {
    items.push(makeItem({ code: "b134", qualifier: painMax >= 7 ? 3 : 2 }));
  }
  if ((yellowFlags || []).length >= 2) {
    items.push(makeItem({ code: "b1265", qualifier: yellowFlags.length >= 4 ? 3 : 2 }));
  }

  // 6. Estruturas do Corpo (s)
  const orthoStructures = inferOrthoStructureCodes({ localDor, queixaKeys, gonio, tests });
  for (const st of orthoStructures) {
    items.push(makeItem({ code: st.code, qualifier: Math.max(st.q, painMax >= 7 ? 3 : 2) }));
  }

  // 7. Atividades e Participação (d)
  const qAct = painMax >= 7 ? 3 : 2;
  if (avds?.includes("Andar")) items.push(makeItem({ code: "d450", qualifier: qAct }));
  if (avds?.includes("Subir escadas")) items.push(makeItem({ code: "d4551", qualifier: qAct }));
  if (avds?.includes("Agachar") || avds?.includes("Sentar/levantar")) items.push(makeItem({ code: "d410", qualifier: qAct }));
  if (avds?.includes("Carregar peso")) items.push(makeItem({ code: "d430", qualifier: qAct }));
  if (avds?.includes("Trabalho manual")) items.push(makeItem({ code: "d850", qualifier: qAct }));
  if (avds?.includes("Esporte")) items.push(makeItem({ code: "d920", qualifier: qAct }));
  if (avds?.includes("Vestir-se")) items.push(makeItem({ code: "d540", qualifier: 2 }));
  if (avds?.includes("Higiene pessoal")) items.push(makeItem({ code: "d510", qualifier: 2 }));

  // 8. Fatores Ambientais (e)
  if (Array.isArray(environmentalFactors)) {
    for (const ef of environmentalFactors) {
      if (ef?.code) items.push(makeItem(ef));
    }
  } else {
    if (avds?.includes("Subir escadas")) {
      items.push(makeItem({ code: "e150", qualifier: qAct, polarity: "barrier" }));
    }
    if (items.length > 0) {
      items.push(makeItem({ code: "e355", qualifier: 3, polarity: "facilitator" }));
    }
  }

  return dedupeAndSortCif(items);
}

/**
 * Assinatura compatível com `src/data/__tests__/cifEngine.test.js` e uso clínico completo em `Orthopedics.jsx`.
 */
export function generateCIF({ evaMov, avds = [], localDor = [], ...rest } = {}) {
  const hasExtendedInput =
    rest.evaRep !== undefined ||
    (Array.isArray(rest.gonio) && rest.gonio.some(g => g?.value)) ||
    (Array.isArray(rest.forca) && rest.forca.some(r => r?.value)) ||
    (rest.tests && Object.values(rest.tests).some(v => v && v !== "Não realizado")) ||
    (Array.isArray(rest.yellowFlags) && rest.yellowFlags.length > 0) ||
    (Array.isArray(rest.queixaKeys) && rest.queixaKeys.length > 0) ||
    (Array.isArray(rest.environmentalFactors) && rest.environmentalFactors.length > 0);

  if (!hasExtendedInput) {
    // Preserva exatamente o contrato unitário clássico de triagem rápida
    const result = [];
    if (evaMov >= 7) {
      result.push({ code: "b280", desc: "Sensação de dor", qualifier: 3 });
    } else if (evaMov >= 4) {
      result.push({ code: "b280", desc: "Sensação de dor", qualifier: 2 });
    }
    if (avds?.includes("Andar")) {
      result.push({ code: "d450", desc: "Andar", qualifier: evaMov >= 7 ? 3 : 2 });
    }
    if (avds?.includes("Subir escadas")) {
      result.push({ code: "d4551", desc: "Subir escadas", qualifier: 2 });
    }
    if (avds?.includes("Trabalho manual")) {
      result.push({ code: "d850", desc: "Trabalho remunerado", qualifier: 2 });
    }
    void localDor;
    return result;
  }

  return generateOrthoCIF({ evaMov, avds, localDor, ...rest });
}

/**
 * Gerador CIF completo (4 domínios b/s/d/e + qualificadores OMS) para Neurofuncional.
 */
export function generateNeuroCIF({
  evaMov,
  tono = "",
  tipoMarcha = [],
  forcaNeuro = {},
  bbsResult = null,
  masResult = null,
  mifResult = null,
  gcsResult = null,
  tisResult = null,
  savedScales = [],
  avdsNeuro = [],
  sintomas = [],
  comunicacao = "",
  orteses = [],
  ladoAfetado = "",
  queixa = "",
  conditionKey = "",
  environmentalFactors = null,
} = {}) {
  const items = [];
  const ck = String(conditionKey || "").toLowerCase();
  const qLower = String(queixa || "").toLowerCase();
  const isHemiparesis = Boolean(ladoAfetado && /direit|esquerd/i.test(ladoAfetado)) ||
    /hemipares|hemipleg|avc|ave/.test(`${ck} ${qLower}`) ||
    (tipoMarcha || []).some(m => /hemipar|ceifante/i.test(m));

  // Funções do Corpo (b)
  if (gcsResult?.total !== undefined && gcsResult?.total !== null) {
    const qGcs = glasgowToQualifier(gcsResult.total);
    if (qGcs > 0 && qGcs < 8) items.push(makeItem({ code: "b110", qualifier: qGcs }));
  }
  if (comunicacao && !/fluente|normal/i.test(comunicacao)) {
    items.push(makeItem({ code: "b167", qualifier: /afasia global|ausente/i.test(comunicacao) ? 4 : 2 }));
  }
  if (sintomas?.some(s => /cognitiv|mem[oó]ria/i.test(s))) {
    items.push(makeItem({ code: "b144", qualifier: 2 }));
  }

  // Tônus / Espasticidade (b7350 + b7352 em hemiparesia)
  let resolvedTonusQ = 0;
  if (masResult?.maxScore !== undefined && masResult?.maxScore !== null) {
    const qMas = masToQualifier(masResult.maxScore);
    if (qMas > 0) {
      resolvedTonusQ = qMas;
      items.push(makeItem({ code: "b7350", qualifier: qMas }));
    }
  } else if (tono && !/^normal$/i.test(tono)) {
    resolvedTonusQ = /grave|acentuad|rigidez/i.test(tono) ? 3 : 2;
    items.push(makeItem({ code: "b7350", qualifier: resolvedTonusQ }));
  }
  if (isHemiparesis && (resolvedTonusQ > 0 || sintomas?.some(s => /espastic/i.test(s)))) {
    items.push(makeItem({ code: "b7352", qualifier: resolvedTonusQ || 2 }));
  }

  // Força muscular neurofuncional (MRC / Fugl-Meyer — b7300 e b7302 em hemiparesia)
  const fuglEntry = (savedScales || []).find(s => /fugl|fma/i.test(`${s.name || ""} ${s.scale || ""} ${s.shortName || ""} ${s.scaleName || ""}`));
  const mrcValues = Object.values(forcaNeuro || {})
    .filter(v => v !== "" && v !== null && v !== undefined)
    .map(v => mrcToQualifier(v))
    .filter(q => q !== 8);
  let resolvedForceQ = mrcValues.length > 0 ? Math.max(...mrcValues) : 0;
  if (fuglEntry && Number.isFinite(Number(fuglEntry.pct))) {
    const fPct = Number(fuglEntry.pct);
    const qFugl = fPct >= 80 ? 1 : fPct >= 60 ? 2 : fPct >= 40 ? 3 : 4;
    resolvedForceQ = Math.max(resolvedForceQ, qFugl);
  }
  if (resolvedForceQ > 0) {
    items.push(makeItem({ code: "b7300", qualifier: resolvedForceQ }));
    if (isHemiparesis) {
      items.push(makeItem({ code: "b7302", qualifier: resolvedForceQ }));
    }
  } else if (isHemiparesis && sintomas?.some(s => /fraqueza|paresia/i.test(s))) {
    items.push(makeItem({ code: "b7302", qualifier: 3 }));
  }

  // Equilíbrio / reações posturais (b755) via BBS ou TIS
  const bbsTotal = bbsResult?.total !== undefined && bbsResult?.total !== null ? Number(bbsResult.total) : null;
  if (bbsTotal !== null && Number.isFinite(bbsTotal)) {
    const qBbs = bbsToQualifier(bbsTotal);
    if (qBbs > 0 && qBbs < 8) items.push(makeItem({ code: "b755", qualifier: qBbs }));
  } else if (tisResult?.total !== undefined && Number(tisResult.total) < 18) {
    items.push(makeItem({ code: "b755", qualifier: Number(tisResult.total) < 10 ? 3 : 2 }));
  }

  // Padrão de marcha (b770) e dor (b280)
  if ((tipoMarcha || []).some(m => m && !/^normal$/i.test(m))) {
    items.push(makeItem({ code: "b770", qualifier: bbsTotal !== null && bbsTotal <= 20 ? 3 : 2 }));
  }
  const qPain = evaToQualifier(evaMov);
  if (qPain >= 1 && qPain <= 4) {
    items.push(makeItem({ code: "b280", qualifier: qPain }));
  }

  // Estruturas do Corpo (s)
  if (/les[ãa]o medular|ela/.test(ck)) {
    items.push(makeItem({ code: "s120", qualifier: 3 }));
  } else if (/avc|ave|tce|parkinson|esclerose|ataxia/.test(ck) || items.some(i => ["b7350", "b7352", "b7300", "b7302", "b755", "b770"].includes(i.code))) {
    items.push(makeItem({ code: "s110", qualifier: 2 }));
  }

  // Atividades e Participação (d)
  if (bbsTotal !== null && Number.isFinite(bbsTotal)) {
    const qWalk = bbsToQualifier(bbsTotal);
    if (qWalk > 0 && qWalk < 8) {
      items.push(makeItem({ code: "d450", qualifier: qWalk }));
      items.push(makeItem({ code: "d415", qualifier: qWalk }));
    }
  } else if ((tipoMarcha || []).some(m => m && !/^normal$/i.test(m))) {
    items.push(makeItem({ code: "d450", qualifier: 2 }));
  }

  if (isHemiparesis && (fuglEntry || resolvedForceQ > 0)) {
    items.push(makeItem({ code: "d445", qualifier: resolvedForceQ || 2 }));
  }

  if (mifResult?.total !== undefined && mifResult?.total !== null) {
    const qMif = mifToQualifier(mifResult.total);
    if (qMif > 0 && qMif < 8) {
      items.push(makeItem({ code: "d540", qualifier: qMif }));
      items.push(makeItem({ code: "d510", qualifier: qMif }));
    }
  }
  if (avdsNeuro?.includes("Transferências")) items.push(makeItem({ code: "d420", qualifier: 2 }));
  if (avdsNeuro?.includes("Banho")) items.push(makeItem({ code: "d510", qualifier: 2 }));
  if (avdsNeuro?.includes("Vestuário")) items.push(makeItem({ code: "d540", qualifier: 2 }));
  if (avdsNeuro?.includes("Deambulação") || avdsNeuro?.includes("Marcha")) items.push(makeItem({ code: "d450", qualifier: 2 }));

  // Fatores Ambientais (e)
  if (Array.isArray(environmentalFactors)) {
    for (const ef of environmentalFactors) {
      if (ef?.code) items.push(makeItem(ef));
    }
  } else if (items.length > 0) {
    items.push(makeItem({ code: "e310", qualifier: 3, polarity: "facilitator" }));
    items.push(makeItem({ code: "e355", qualifier: 3, polarity: "facilitator" }));
    const hasMobilityAid = (orteses || []).some(o => /bengala|andador|afo|muleta|[óo]rtese/i.test(o));
    if (avdsNeuro?.includes("Transferências") || (bbsTotal !== null && bbsTotal < 41) || hasMobilityAid) {
      items.push(makeItem({ code: "e120", qualifier: 2, polarity: "facilitator" }));
      items.push(makeItem({ code: "e1201", qualifier: 2, polarity: "facilitator" }));
    }
  }

  return dedupeAndSortCif(items);
}

/**
 * Gerador CIF completo (4 domínios b/s/d/e + qualificadores OMS) para Cardiorrespiratória.
 */
export function generateCardioCIF({
  evaMov,
  sintomas = [],
  limitacoes = [],
  tc6mPct = null,
  nyha = "",
  borg = null,
  vef1Pct = null,
  spo2 = null,
  conditionKey = "",
  environmentalFactors = null,
} = {}) {
  const items = [];

  // Dor torácica ou musculoesquelética
  const qPain = evaToQualifier(evaMov);
  if (qPain >= 1 && qPain <= 4) {
    items.push(makeItem({ code: "b280", qualifier: qPain }));
  }

  // Respiração (b440) e Espirometria (VEF1) + SpO2
  let qResp = 0;
  if (vef1Pct !== null && vef1Pct !== undefined && vef1Pct !== "") {
    qResp = Math.max(qResp, vef1PctToQualifier(vef1Pct));
  }
  if (spo2 !== null && spo2 !== undefined && spo2 !== "") {
    const s = Number(spo2);
    if (Number.isFinite(s) && s < 88) qResp = Math.max(qResp, 3);
    else if (Number.isFinite(s) && s < 93) qResp = Math.max(qResp, 2);
  }
  if (sintomas?.includes("Dispneia") || sintomas?.includes("Ortopneia")) {
    qResp = Math.max(qResp, 2);
    items.push(makeItem({ code: "b460", qualifier: qResp }));
  }
  if (qResp > 0 && qResp < 8) {
    items.push(makeItem({ code: "b440", qualifier: qResp }));
  }

  // Tosse / secreção -> b450 (Funções respiratórias adicionais)
  if (sintomas?.includes("Tosse") || sintomas?.includes("Chiado")) {
    items.push(makeItem({ code: "b450", qualifier: 2 }));
  }

  // Tolerância ao exercício -> b455 (via TC6M%, NYHA e Borg)
  const tolQualifiers = [];
  if (tc6mPct !== null && tc6mPct !== undefined && tc6mPct !== "") {
    const q6 = tc6mPctToQualifier(tc6mPct);
    if (q6 > 0 && q6 < 8) tolQualifiers.push(q6);
  }
  if (nyha) {
    const qN = nyhaToQualifier(nyha);
    if (qN > 0 && qN < 8) tolQualifiers.push(qN);
  }
  if (borg !== null && borg !== undefined && borg !== "") {
    const qB = borgToQualifier(borg);
    if (qB > 0 && qB < 8) tolQualifiers.push(qB);
  }
  if (tolQualifiers.length > 0) {
    items.push(makeItem({ code: "b455", qualifier: Math.max(...tolQualifiers) }));
  } else if (sintomas?.includes("Fadiga") || limitacoes?.includes("Exercício físico")) {
    items.push(makeItem({ code: "b455", qualifier: 2 }));
  }

  if (sintomas?.includes("Fadiga")) {
    items.push(makeItem({ code: "b130", qualifier: tolQualifiers.length ? Math.max(...tolQualifiers) : 2 }));
  }

  // Estruturas (s430 respiratório / s410 cardiovascular)
  const ck = String(conditionKey || "").toLowerCase();
  const hasCardiac = /card|icc|has|angina/.test(ck) || Boolean(nyha) || sintomas?.includes("Palpitações") || sintomas?.includes("Edema MMII");
  const hasResp = /dpoc|asma|fibrose|covid|pulm/.test(ck) || qResp > 0 || sintomas?.includes("Tosse") || Boolean(vef1Pct);
  if (hasResp) items.push(makeItem({ code: "s430", qualifier: qResp > 0 && qResp < 8 ? qResp : 2 }));
  if (hasCardiac) items.push(makeItem({ code: "s410", qualifier: nyha ? nyhaToQualifier(nyha) : 2 }));

  // Atividades e Participação (d)
  const qAct = tolQualifiers.length ? Math.max(...tolQualifiers) : 2;
  if (limitacoes?.includes("Deambular")) items.push(makeItem({ code: "d450", qualifier: qAct }));
  if (limitacoes?.includes("Subir escadas")) items.push(makeItem({ code: "d4551", qualifier: qAct }));
  if (limitacoes?.includes("AVDs domésticas")) items.push(makeItem({ code: "d640", qualifier: 2 }));
  if (limitacoes?.includes("Trabalho")) items.push(makeItem({ code: "d850", qualifier: 2 }));
  if (limitacoes?.includes("Exercício físico")) items.push(makeItem({ code: "d460", qualifier: qAct }));

  // Fatores Ambientais (e)
  if (Array.isArray(environmentalFactors)) {
    for (const ef of environmentalFactors) {
      if (ef?.code) items.push(makeItem(ef));
    }
  } else if (items.length > 0) {
    items.push(makeItem({ code: "e355", qualifier: 3, polarity: "facilitator" }));
    items.push(makeItem({ code: "e1101", qualifier: 2, polarity: "facilitator" }));
    if (limitacoes?.includes("Subir escadas")) {
      items.push(makeItem({ code: "e150", qualifier: qAct, polarity: "barrier" }));
    }
  }

  return dedupeAndSortCif(items);
}
