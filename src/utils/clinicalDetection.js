import {
  dedupeCifHierarchy,
  dedupeCifCodeStrings,
  selectBalancedCifCodes,
  groupCifByDomain,
} from "../data/cifEngine.js";

// ── Special compound region expansions ───────────────────────────────────────
const MSD_REGIONS = ["Ombro D", "Braço D", "Antebraço D", "Mão D"];
const MSE_REGIONS = ["Ombro E", "Braço E", "Antebraço E", "Mão E"];
const MID_REGIONS = ["Quadril D", "Joelho D", "Perna D", "Tornozelo D", "Pé D", "Adutores D"];
const MIE_REGIONS = ["Quadril E", "Joelho E", "Perna E", "Tornozelo E", "Pé E", "Adutores E"];

const LEFT_REGIONS = [...MSE_REGIONS, ...MIE_REGIONS];
const RIGHT_REGIONS = [...MSD_REGIONS, ...MID_REGIONS];
const MMSS_REGIONS = [...MSD_REGIONS, ...MSE_REGIONS];
const MMII_REGIONS = [...MID_REGIONS, ...MIE_REGIONS];

function normalizeText(txt = "") {
  return String(txt).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function expandLaterality(t) {
  const hasRight = /\bmsd\b|\bmid\b|membro\s*superior\s*direito|membro\s*inferior\s*direito|direit[ao]|\bd\b(?!\s+[aáàâãeéêiíoóôõuú])/i.test(t);
  const hasLeft = /\bmse\b|\bmie\b|membro\s*superior\s*esquerdo|membro\s*inferior\s*esquerdo|esquerd[ao]|\be\b/i.test(t);
  if (/bilateral|ambos|dos\s*dois\s*lados|simetrico/i.test(t) || (hasRight && hasLeft)) return "Bilateral";
  if (hasLeft) return "Esquerdo";
  if (hasRight) return "Direito";
  return "";
}

// ── DOR_KEYWORDS: mapeia texto da queixa a regiões anatômicas ────────────────
const DOR_KEYWORDS = [
  { parts: ["Cabeça"],      pat: /cabeca(?!\s+(?:do\s+|da\s+)?(?:umero|umeral|femur|femoral|radio|radial|fibula|fibular|metatarso|metatarsica|biceps|triceps|ulnar|clavicula|escapula|ombro|longa|curta|medial|lateral|obliqua|transversa))|cefaleia|cranio|\batm\b|dtm|mandibular|temporal|occipital|parietal|\bface\b(?!\s+(?:posterior|anterior|lateral|medial|interna|externa|dorsal|ventral|plantar|palmar)\b)|facial|hemiface|paralisia\s*facial/i },
  { parts: ["Cervical"],    pat: /cervical|pescoco|nuca|cervicalgia|radiculopatia\s*cervical|cervicobraquialgia|cervicobraquial/i },
  { parts: ["Trapézio"],    pat: /trapezio|cintura\s*escapular/i },
  { parts: ["Torácica"],    pat: /toracica|dorsal|coluna\s*toracica|toracica\s*alta|dorsalgia|desfiladeiro|precordial|dor\s*toracica|aperto\s*no\s*peito|dpoc/i },
  { parts: ["Lombar"],      pat: /lombar|lombalgia|ciatica|ciatalgia|isquialgia|lombociatalgia|hernia\s*(de\s*)?discal|hernia\s*(de\s*)?disco(?!.*cerv)/i },
  { parts: ["Sacroilíaca"], pat: /sacroiliaca|sacro|iliaca|crista\s*iliaca|cintura\s*pelvica/i },
  { parts: ["Glúteos"],     pat: /glute|nadega|cintura\s*pelvica/i },
  { parts: ["Peitoral"],    pat: /peitoral|peito|esterno|costela|intercostal/i },
  { parts: ["Abdômen"],     pat: /abdomen|abdominal|barriga|ventre|reto\s*abdominal|obliquo/i },

  // Lateralidade específica de segmentos
  { parts: ["Ombro D"],      base: "Ombro", pat: /ombro\s*(direito|d\b)|cintura\s*escapular\s*(direita|d\b)/i },
  { parts: ["Ombro E"],      base: "Ombro", pat: /ombro\s*(esquerdo|e\b)|cintura\s*escapular\s*(esquerda|e\b)/i },
  { parts: ["Braço D"],      base: "Braço", pat: /braco\s*(direito|d\b)/i },
  { parts: ["Braço E"],      base: "Braço", pat: /braco\s*(esquerdo|e\b)/i },
  { parts: ["Antebraço D"],  base: "Antebraço", pat: /antebraco\s*(direito|d\b)|cotovelo\s*(direito|d\b)|epicondil\w*\s*(lateral|medial)?\s*(direit[ao]|d\b)/i },
  { parts: ["Antebraço E"],  base: "Antebraço", pat: /antebraco\s*(esquerdo|e\b)|cotovelo\s*(esquerdo|e\b)|epicondil\w*\s*(lateral|medial)?\s*(esquerd[ao]|e\b)/i },
  { parts: ["Mão D"],        base: "Mão",   pat: /mao\s*(direita|d\b)|dedo\s*(direito|d\b)|punho\s*(direito|d\b)/i },
  { parts: ["Mão E"],        base: "Mão",   pat: /mao\s*(esquerda|e\b)|dedo\s*(esquerdo|e\b)|punho\s*(esquerdo|e\b)/i },
  { parts: ["Quadril D"],    base: "Quadril", pat: /quadril\s*(direito|d\b)|cintura\s*pelvica\s*(direita|d\b)/i },
  { parts: ["Quadril E"],    base: "Quadril", pat: /quadril\s*(esquerdo|e\b)|cintura\s*pelvica\s*(esquerda|e\b)/i },
  { parts: ["Adutores D"],   base: "Adutores", pat: /adutor\s*(direito|d\b)/i },
  { parts: ["Adutores E"],   base: "Adutores", pat: /adutor\s*(esquerdo|e\b)/i },
  { parts: ["Joelho D"],     base: "Joelho", pat: /(joelho|patel[ao]|menisco|lca|lcp)\s*(direito|d\b)/i },
  { parts: ["Joelho E"],     base: "Joelho", pat: /(joelho|patel[ao]|menisco|lca|lcp)\s*(esquerdo|e\b)/i },
  { parts: ["Perna D"],      base: "Perna",  pat: /(perna|tibia|panturrilha)\s*(direit[ao]|d\b)/i },
  { parts: ["Perna E"],      base: "Perna",  pat: /(perna|tibia|panturrilha)\s*(esquerd[ao]|e\b)/i },
  { parts: ["Tornozelo D"],  base: "Tornozelo", pat: /(tornozelo|aquiles|entorse\s*de\s*tornozelo)\s*(direito|d\b)/i },
  { parts: ["Tornozelo E"],  base: "Tornozelo", pat: /(tornozelo|aquiles|entorse\s*de\s*tornozelo)\s*(esquerdo|e\b)/i },
  { parts: ["Pé D"],         base: "Pé",    pat: /(pe|fascite|fasciite)\s*(direit[ao]|d\b)/i },
  { parts: ["Pé E"],         base: "Pé",    pat: /(pe|fascite|fasciite)\s*(esquerd[ao]|e\b)/i },

  // Regiões bilaterais/genéricas (sem lado explícito)
  { parts: ["Ombro D", "Ombro E"],      base: "Ombro", pat: /ombro|ombralgia|deltoide|supraespinhal|manguito|subacromial|impacto.*ombro|capsulite|bursite(?!.*olecran)|desfiladeiro|cintura\s*escapular/i },
  { parts: ["Braço D", "Braço E"],      base: "Braço", pat: /braco|biceps\s*braquial|triceps\s*braquial|umero|braquial/i },
  { parts: ["Antebraço D", "Antebraço E"], base: "Antebraço", pat: /antebraco|cotovelo|epicondil|olecran|\becr\b|extensor\s*radial\s*curto/i },
  { parts: ["Mão D", "Mão E"],          base: "Mão",   pat: /\bmao\b|\bmaos\b|dedo|polegar|quervain|carpo|metacarpo|punho|tunel\s*carpo|compressao\s*mediano|rizoartrose|tenossinovite|base\s*(do\s*)?polegar/i },
  { parts: ["Quadril D", "Quadril E"],   base: "Quadril", pat: /quadril|coxartrose|trocanter|femoroacetabular|anca|psoas|iliopsoas|artrose\s*quadril|cintura\s*pelvica/i },
  { parts: ["Adutores D", "Adutores E"], base: "Adutores", pat: /adutor|virilha|pubalgia|inguinal|pubis/i },
  { parts: ["Joelho D", "Joelho E"],    base: "Joelho", pat: /joelho|gonalgia|patel[ao]|menisco|femoro|femur|popliteo|artrose\s*joelho|gonartrose|tendinopatia\s*patelar|joelho\s*saltador|condromalacia|patelofemoral|\blca\b|\blcp\b|cruzado\s*anterior|cruzado\s*posterior/i },
  { parts: ["Perna D", "Perna E"],      base: "Perna",  pat: /perna|tibia|canelite|panturrilha|gastrocnemio|gemeos|soleo|isquiotibiais|fibular|tibial\s*anterior|tensor\s*da\s*fascia\s*lata|\btfl\b|trato\s*iliotibial|banda\s*iliotibial|coxa/i },
  { parts: ["Tornozelo D", "Tornozelo E"], base: "Tornozelo", pat: /tornozelo|entorse|ltfa|aquiles|aquileu|calcaneo|talofibular|fibulares/i },
  { parts: ["Pé D", "Pé E"],            base: "Pé",    pat: /\bpe\b|fascite|fasciite|fascia\s*plantar|metatarso|morton|esporao|dedo.*gatilho|halux|hallux|pododactilo|metatarsalgia|neuroma/i },
];

export function detectLocalDor(txt) {
  if (!txt) return [];
  const t = normalizeText(txt);
  const found = new Set();
  const resolvedBases = new Set();

  DOR_KEYWORDS.forEach(({ parts, pat, base }) => {
    if (base && parts.length === 1 && pat.test(t)) {
      parts.forEach(p => found.add(p));
      resolvedBases.add(base);
    }
  });
  DOR_KEYWORDS.forEach(({ parts, pat, base }) => {
    if (!base) {
      if (pat.test(t)) parts.forEach(p => found.add(p));
    } else if (!resolvedBases.has(base)) {
      if (pat.test(t)) parts.forEach(p => found.add(p));
    }
  });

  // ── Expansões diretas de siglas de segmento com lateralidade ───────────
  if (/\bmsd\b|membro\s*superior\s*direito/i.test(t)) MSD_REGIONS.forEach(r => found.add(r));
  if (/\bmse\b|membro\s*superior\s*esquerdo/i.test(t)) MSE_REGIONS.forEach(r => found.add(r));
  if (/\bmid\b|membro\s*inferior\s*direito/i.test(t)) MID_REGIONS.forEach(r => found.add(r));
  if (/\bmie\b|membro\s*inferior\s*esquerdo/i.test(t)) MIE_REGIONS.forEach(r => found.add(r));

  const hasHemiparesia = /hemiparesi[ea]|hemiplegi[ea]|hemi-?corpo|hemiparetic[ao]|hemi\s*esquerdo|hemi\s*direito|paralisia\s*(de\s*)?(bell|face|facial)/i.test(t);
  const hasMMSS = /\bmmss\b|membros?\s*superiores?/i.test(t);
  const hasMMII = /\bmmii\b|membros?\s*inferiores?/i.test(t);

  if (hasHemiparesia) {
    const lat = expandLaterality(t);
    if (lat === "Direito") RIGHT_REGIONS.forEach(r => found.add(r));
    if (lat === "Esquerdo") LEFT_REGIONS.forEach(r => found.add(r));
    if (lat === "Bilateral" || !lat) {
      RIGHT_REGIONS.forEach(r => found.add(r));
      LEFT_REGIONS.forEach(r => found.add(r));
    }
  }

  if (hasMMSS) {
    const latMMSS = expandLaterality(t);
    if (latMMSS === "Direito") MSD_REGIONS.forEach(r => found.add(r));
    else if (latMMSS === "Esquerdo") MSE_REGIONS.forEach(r => found.add(r));
    else MMSS_REGIONS.forEach(r => found.add(r));
  }

  if (hasMMII) {
    const latMMII = expandLaterality(t);
    if (latMMII === "Direito") MID_REGIONS.forEach(r => found.add(r));
    else if (latMMII === "Esquerdo") MIE_REGIONS.forEach(r => found.add(r));
    else MMII_REGIONS.forEach(r => found.add(r));
  }

  // Limpeza de lateralidade unilateral quando o usuário explicitou MSD/MSE/MID/MIE sem menção bilateral/contralateral
  const hasExplicitMSD = /\bmsd\b|membro\s*superior\s*direito/i.test(t);
  const hasExplicitMSE = /\bmse\b|membro\s*superior\s*esquerdo/i.test(t);
  const hasExplicitMID = /\bmid\b|membro\s*inferior\s*direito/i.test(t);
  const hasExplicitMIE = /\bmie\b|membro\s*inferior\s*esquerdo/i.test(t);
  const hasBilateralHint = /bilateral|ambos|dos\s*dois\s*lados|simetrico/i.test(t);

  if (!hasBilateralHint) {
    if (hasExplicitMSD && !hasExplicitMSE) MSE_REGIONS.forEach(r => found.delete(r));
    if (hasExplicitMSE && !hasExplicitMSD) MSD_REGIONS.forEach(r => found.delete(r));
    if (hasExplicitMID && !hasExplicitMIE) MIE_REGIONS.forEach(r => found.delete(r));
    if (hasExplicitMIE && !hasExplicitMID) MID_REGIONS.forEach(r => found.delete(r));
  }

  // Respeita a lateralidade descrita na queixa para regiões resolvidas de forma
  // genérica (ex.: "face posterior da coxa direita" não pode marcar "Perna E").
  const detectedLat = detectLaterality(t);
  if (detectedLat === "Direito") LEFT_REGIONS.forEach(r => found.delete(r));
  else if (detectedLat === "Esquerdo") RIGHT_REGIONS.forEach(r => found.delete(r));

  return [...found];
}

// ── Shared detection constants ──────────────────────────────────────────────
const KB_CONDS = [
  // ── Neurological conditions ───────────────────────────────────
  ["avc",                  /\bavc\b|\bave\b|acidente\s*vascular\s*(cerebral|encefalico)|derrame|isquemia\s*cerebral|hemorragia\s*cerebral|hemiparesi[ea]|hemiplegi[ea]/i],
  ["parkinson",            /parkinson|doenca\s*de\s*parkinson|mal\s*de\s*parkinson|lsvt|rigidez\s*plastica|roda\s*denteada/i],
  ["esclerose-multipla",   /esclerose\s*multipla|neurite\s*optica|desmielinizante/i],
  ["ela",                  /\bela\b|esclerose\s*lateral\s*amiotrofica|doenca\s*do\s*neuronio\s*motor/i],
  ["tce",                  /\btce\b|traumatismo\s*cranioencefalico|trauma\s*craniano|concussao|lesao\s*cerebral\s*traumatica/i],
  ["ataxia",               /ataxia|cerebelar|dismetria|disfuncao\s*cerebelar|frenkel|diadococinesia/i],
  ["neuropatia-periferica",/neuropatia\s*periferica|polineuropatia|charcot.*marie|monofilamento/i],
  ["distrofia-muscular",   /distrofia\s*muscular|duchenne|becker|\bdmd\b/i],
  ["paralisia-facial",     /paralisia\s*facial|paralisia\s*de\s*bell|paresia\s*facial|\bbell\b/i],
  ["lesao-medular",        /lesao\s*medular|paraplegi[ao]|tetraplegi[ao]|trauma\s*raquimedular/i],
  ["hernia-disco-cervical",/hernia\s*(de\s*)?disc(?:o|al)\s*cervical|protrusao\s*discal\s*cervical/i],
  ["radiculopatia-cervical",/radiculopatia\s*cervical|cervicobraquialgia|cervicobraquial|foraminal|esporao\s*cervical|estenose\s*(de\s*canal\s*)?cervical/i],

  // ── Specific pathologies (checked before generic regions) ───
  ["estenose-lombar",      /estenose\s*(do\s*)?(canal\s*)?lombar|piora.*andar.*melhora.*sentar/i],
  ["hernia-disco-lombar",  /hernia\s*(de\s*)?disc(?:o|al)(?!.*cerv)|protrusao\s*discal\s*lombar|lombociatalgia/i],
  ["espondilolistese",     /espondilolistese|espondilolise/i],
  ["capsulite-adesiva",    /capsulite\s*adesiva|ombro\s*congelado|aderencia\s*articular|rigidez.*capsular|perda.*movimento.*ombro/i],
  ["instabilidade-ombro",  /instabilidade\s*anterior\s*(do\s*)?ombro|luxacao\s*glenoumeral|bankart|saiu\s*do\s*lugar|frouxidao/i],
  ["manguito-rotador",     /lesao\s*(do\s*)?manguito\s*rotador|manguito|ruptura\s*manguito|supraespinhal/i],
  ["impacto-ombro",        /sindrome\s*(do\s*)?impacto\s*(do\s*)?ombro|impacto\s*subacromial|pinzamento|impacto.*ombro/i],
  ["lca",                  /\blca\b|\blcp\b|lesao\s*(do\s*)?(lca|lcp)|ruptura\s*(lca|lcp)|reconstrucao\s*(lca|lcp)|cruzado\s*anterior|cruzado\s*posterior/i],
  ["lesao-meniscal",       /lesao\s*meniscal|menisco|meniscectomia|travamento.*(mecanico|joelho)/i],
  ["artrose-joelho",       /artrose\s*(de\s*)?joelho|osteoartrite\s*joelho|oa\s*joelho|gonartrose/i],
  ["condromalacia",        /condromalacia\s*patelar|amolecimento\s*patela|dor\s*patelofemoral|sindrome\s*patelofemoral|patelofemoral/i],
  ["tendinopatia-patelar", /tendinopatia\s*patelar|tendao\s*patelar|joelho\s*(de\s*)?saltador/i],
  ["subluxacao-patelar",   /subluxacao\s*patelar|instabilidade\s*patelar/i],
  ["tendinopatia-gluteo",  /tendinopatia\s*(de\s*)?gluteo|bursite\s*trocanterica|sindrome\s*dolorosa\s*trocanter/i],
  ["impacto-femoroacetabular", /impacto\s*femoroacetabular|pincer|cam\s*lesao|pincamento/i],
  ["coxartrose",           /artrose\s*(de\s*)?quadril|osteoartrite\s*quadril|coxartrose|\bquadril\b|cintura\s*pelvica/i],
  ["tendinopatia-aquiles", /tendinopatia\s*(de\s*)?(aquiles|calcaneo)|tendao\s*(de\s*)?aquiles|aquileu/i],
  ["entorse-tornozelo",    /entorse\s*(de\s*)?(tornozelo|pe)?|torcao\s*tornozelo|\bltfa\b/i],
  ["fascite-plantar",      /fascite\s*plantar|fasciite\s*(plantar)?|fasceite|windlass|sola.*pe.*primeiros.*passos|dor.*sola.*pe/i],
  ["fratura-colles",       /fratura\s*(de\s*)?colles|fratura\s*radio\s*distal|fratura\s*punho/i],
  ["epicondilite-lateral", /epicondilite\s*lateral|cotovelo\s*(de\s*)?tenista|epicondilalgia\s*lateral|\becr\b|extensor\s*radial\s*curto/i],
  ["epicondilite-medial",  /epicondilite\s*medial|cotovelo\s*(de\s*)?golfista|epicondilalgia\s*medial/i],
  ["bursite-olecraniana",  /bursite\s*olecraniana/i],
  ["tunel-carpo",          /sindrome\s*(do\s*)?tunel\s*(do\s*)?carpo|tunel\s*carpo|compressao\s*mediano|formigamento.*(dedo|mao|palma)/i],
  ["de-quervain",          /tenossinovite\s*(de\s*)?quervain|de\s*quervain|base\s*(do\s*)?polegar/i],
  ["osteoartrite-mao",     /rizartrose|artrose\s*(de\s*)?mao|artrose\s*dedos/i],
  ["dedo-gatilho",         /dedo\s*gatilho|dedos\s*gatilho|tenossinovite\s*flexor/i],
  ["desfiladeiro-toracico",/desfiladeiro\s*toracico|sindrome\s*do\s*desfiladeiro/i],
  ["pos-artroplastia-joelho", /artroplastia\s*(de\s*)?joelho|protese\s*(de\s*)?joelho|(pos-?operatorio|\bpo\b).*joelho/i],
  ["pos-artroplastia-quadril", /artroplastia\s*(de\s*)?quadril|protese\s*(de\s*)?quadril|(pos-?operatorio|\bpo\b).*quadril/i],
  ["estiramento-isquiotibiais", /estiramento\s*(de\s*)?isquiotibiais|isquiotibiais|distensao\s*isquio|posterior\s*coxa/i],
  ["distensao-gemeos",     /distensao\s*(de\s*)?gemeos|panturrilha|gastrocnemio\s*lesao/i],
  ["trato-iliotibial",     /sindrome\s*(do\s*)?trato\s*iliotibial|banda\s*iliotibial|\btfl\b|iliotibial/i],
  ["pubalgia",             /pubalgia|osteite\s*pubica|dor\s*inguinal\s*esforco/i],
  ["canelite",             /canelite|sindrome\s*(do\s*)?estresse\s*tibial|shin\s*splint/i],
  ["miosite-ossificante",  /miosite\s*ossificante/i],
  ["tendinopatia-biceps",  /tendinopatia\s*(do\s*)?biceps\s*braquial|tendao\s*(da\s*)?cabeca\s*longa/i],
  ["metatarsalgia",        /metatarsalgia|dor\s*metatarso/i],
  ["neuroma-morton",       /neuroma\s*(de\s*)?morton|neuroma/i],
  ["esporao-calcaneo",     /esporao\s*(de\s*)?calcaneo|calcaneo\s*dor/i],
  ["artrite-reumatoide",   /artrite\s*reumatoide/i],
  ["dtm",                  /\bdtm\b|\batm\b|disfuncao\s*temporomandibular/i],
  // ── Cardiorespiratory conditions ──────────────────────────────
  ["insuficiencia-cardiaca", /insuficiencia\s*cardiaca|\bicc\b|dispneia\s*esforco|ortopneia/i],
  ["dpoc",                 /\bdpoc\b|doenca\s*pulmonar\s*obstrutiva\s*cronica|enfisema|bronquite\s*cronica/i],
  ["asma",                 /asma|sibilo|chiado|broncoespasmo|crise\s*asmatica/i],
  ["pos-covid",            /pos\s*covid|covid-19|covid\s*longo|sequela\s*covid|sindrome\s*pos\s*covid/i],
  // ── Pediatric conditions ──────────────────────────────────────
  ["paralisia-cerebral",   /paralisia\s*cerebral|encefalopatia\s*cronica/i],
  ["torcicolo-congenito",  /torcicolo\s*muscular|torcicolo\s*congenito|torcicolo\s*infantil/i],
  ["atraso-motor",         /atraso\s*motor|atraso\s*do\s*desenvolvimento|desenvolvimento\s*neuropsicomotor|\bdnpm\b|marco\s*motor/i],
  ["mielomeningocele",     /mielomeningocele|espinha\s*bifida/i],
  // ── Generic / broad regions (checked last) ────────────────────
  ["lombalgia",            /ciatica|ciatalgia|dor\s*ciatica|isquialgia|lombociatalgia|lomb[aeio]|dor\s*lombar|lombalgia/i],
  ["cervicalgia",          /cervical|pescoco|cervicalgia|cervicobraquial/i],
  ["gonalgia",             /joelho|gonalgia/i],
  ["ombralgia",            /ombro|ombralgia|cintura\s*escapular|bursite(?!.*olecran)/i],
  ["cotovelo",             /cotovelo|olecran/i],
  ["tornozelo",            /tornozelo|\bpe\b/i],
  ["fibromialgia",         /cansaco\s*cronico|fadiga\s*cronica|dor\s*generalizada|fibromialgia/i],
  ["escoliose",            /escoliose/i],
  ["hipercifose",          /hipercifose|cifose/i],
];

const KB_MUSCLE_MAP = {
  "trapezio":"cervicalgia", "quadriceps":"gonalgia", "isquiotibiais":"gonalgia",
  "gluteo":"lombalgia", "adutores":"coxartrose", "biceps-braquial":"ombralgia",
  "triceps-braquial":"cotovelo", "gastrocnemio":"tornozelo", "soleo":"tornozelo",
  "tibial-anterior":"tornozelo", "fibulares":"tornozelo", "peitoral":"ombralgia",
  "grande-dorsal":"ombralgia", "romboides":"cervicalgia", "serratil-anterior":"ombralgia",
  "tensor-fascia-lata":"coxartrose", "piriforme":"lombalgia", "iliopsoas":"lombalgia",
  "reto-abdominal":"lombalgia", "obliquo":"lombalgia", "multifidos":"lombalgia",
  "quadrado-lombar":"lombalgia", "esternocleidomastoideo":"cervicalgia",
  "escalenos":"cervicalgia", "popliteo":"gonalgia", "quadrado-plantar":"tornozelo",
};

const KB_MUSCLE_TERMS = {
  "trapezio":/trapezio/, "quadriceps":/quadriceps/,
  "isquiotibiais":/isquiotibiais|isquio/, "gluteo":/gluteo/,
  "adutores":/adutores/, "biceps-braquial":/biceps\s*braquial/,
  "triceps-braquial":/triceps\s*braquial/, "gastrocnemio":/gastrocnemio|gemeos/,
  "soleo":/soleo/, "tibial-anterior":/tibial\s*anterior/,
  "fibulares":/fibulares|fibular/, "peitoral":/peitoral/,
  "grande-dorsal":/grande\s*dorsal|latissimo\s*do\s*dorso/, "romboides":/romboides/,
  "serratil-anterior":/serratil/, "tensor-fascia-lata":/tensor\s*da\s*fascia\s*lata|tfl/,
  "piriforme":/piriforme/, "iliopsoas":/iliopsoas/,
  "reto-abdominal":/reto\s*abdominal|abdominal|abdomen/,
  "obliquo":/obliquo/, "multifidos":/multifidos/,
  "quadrado-lombar":/quadrado\s*lombar/, "esternocleidomastoideo":/esternocleidomastoideo/,
  "escalenos":/escalenos/, "popliteo":/popliteo/,
  "quadrado-plantar":/quadrado\s*plantar/,
};

const CLINICAL_ACRONYMS = [
  { pat: /\bmmss\b/i, acronym: "MMSS", meaning: "Membros Superiores", category: "segmento" },
  { pat: /\bmmii\b/i, acronym: "MMII", meaning: "Membros Inferiores", category: "segmento" },
  { pat: /\bmsd\b/i,  acronym: "MSD",  meaning: "Membro Superior Direito", category: "segmento" },
  { pat: /\bmse\b/i,  acronym: "MSE",  meaning: "Membro Superior Esquerdo", category: "segmento" },
  { pat: /\bmid\b/i,  acronym: "MID",  meaning: "Membro Inferior Direito", category: "segmento" },
  { pat: /\bmie\b/i,  acronym: "MIE",  meaning: "Membro Inferior Esquerdo", category: "segmento" },
  { pat: /\badm\b/i,  acronym: "ADM",  meaning: "Amplitude de Movimento", category: "parametro" },
  { pat: /\bfm\b/i,   acronym: "FM",   meaning: "Força Muscular (MRC)", category: "parametro" },
  { pat: /\beva\b/i,  acronym: "EVA",  meaning: "Escala Visual Analógica", category: "parametro" },
  { pat: /\bavds?\b/i,acronym: "AVDs", meaning: "Atividades de Vida Diária", category: "funcional" },
  { pat: /\bdpoc\b/i, acronym: "DPOC", meaning: "Doença Pulmonar Obstrutiva Crônica", category: "condicao" },
  { pat: /\bave\b|\bavc\b/i, acronym: "AVE/AVC", meaning: "Acidente Vascular Encefálico / Cerebral", category: "condicao" },
  { pat: /\blca\b/i,  acronym: "LCA",  meaning: "Ligamento Cruzado Anterior", category: "condicao" },
  { pat: /\blcp\b/i,  acronym: "LCP",  meaning: "Ligamento Cruzado Posterior", category: "condicao" },
  { pat: /\becr\b/i,  acronym: "ECR",  meaning: "Extensor Radial Curto do Carpo", category: "condicao" },
  { pat: /\batm\b|\bdtm\b/i, acronym: "ATM/DTM", meaning: "Articulação / Disfunção Temporomandibular", category: "segmento" },
  { pat: /\bpo\b|pos-?\s*operatori[oa]/i, acronym: "PO", meaning: "Pós-operatório", category: "antecedente" },
];

export function detectClinicalAcronyms(txt) {
  if (!txt) return [];
  const t = normalizeText(txt);
  return CLINICAL_ACRONYMS.filter(item => item.pat.test(t)).map(({ acronym, meaning, category }) => ({
    acronym,
    meaning,
    category,
  }));
}

export function detectKB(txt) {
  if (!txt) return "";
  const t = normalizeText(txt);
  for (const [key, regex] of KB_CONDS) {
    if (regex.test(t)) return key;
  }
  for (const [mk, regex] of Object.entries(KB_MUSCLE_TERMS)) {
    if (regex.test(t)) return KB_MUSCLE_MAP[mk];
  }
  return "";
}

export function detectMultipleKB(txt) {
  if (!txt) return [];
  const t = normalizeText(txt);
  const found = [];
  const seen = new Set();
  for (const [key, regex] of KB_CONDS) {
    if (regex.test(t) && !seen.has(key)) {
      found.push(key);
      seen.add(key);
    }
  }
  for (const [mk, regex] of Object.entries(KB_MUSCLE_TERMS)) {
    if (regex.test(t)) {
      const key = KB_MUSCLE_MAP[mk];
      if (!seen.has(key)) {
        found.push(key);
        seen.add(key);
      }
    }
  }
  return found;
}

const CONDITION_TEST_FALLBACK = {
  "impacto-ombro": "ombralgia",
  "manguito-rotador": "ombralgia",
  "capsulite-adesiva": "ombralgia",
  "instabilidade-ombro": "ombralgia",
  "tendinopatia-biceps": "ombralgia",
  "desfiladeiro-toracico": "ombralgia",
  "lca": "gonalgia",
  "lesao-meniscal": "gonalgia",
  "artrose-joelho": "gonalgia",
  "condromalacia": "gonalgia",
  "tendinopatia-patelar": "gonalgia",
  "subluxacao-patelar": "gonalgia",
  "pos-artroplastia-joelho": "gonalgia",
  "trato-iliotibial": "gonalgia",
  "estiramento-isquiotibiais": "gonalgia",
  "hernia-disco-lombar": "lombalgia",
  "espondilolistese": "lombalgia",
  "escoliose": "lombalgia",
  "hernia-disco-cervical": "cervicalgia",
  "radiculopatia-cervical": "cervicalgia",
  "hipercifose": "cervicalgia",
  "epicondilite-lateral": "cotovelo",
  "epicondilite-medial": "cotovelo",
  "bursite-olecraniana": "cotovelo",
  "entorse-tornozelo": "tornozelo",
  "fascite-plantar": "tornozelo",
  "esporao-calcaneo": "tornozelo",
  "canelite": "tornozelo",
  "distensao-gemeos": "tornozelo",
  "metatarsalgia": "tornozelo",
  "neuroma-morton": "tornozelo",
  "tendinopatia-gluteo": "coxartrose",
  "pubalgia": "coxartrose",
  "pos-artroplastia-quadril": "coxartrose",
  "fratura-colles": "tunel-carpo",
  "osteoartrite-mao": "tunel-carpo",
  "dedo-gatilho": "tunel-carpo",
};

function resolveRegionFallbackKeys(regions = []) {
  const keys = [];
  const joined = normalizeText(regions.join(""));
  if (/ombro|braco|escapul/.test(joined)) keys.push("ombralgia");
  if (/cotovelo|antebraco/.test(joined)) keys.push("cotovelo");
  if (/mao|punho/.test(joined)) keys.push("tunel-carpo");
  if (/cervical/.test(joined)) keys.push("cervicalgia");
  if (/lombar|sacroiliaca/.test(joined)) keys.push("lombalgia");
  if (/quadril|adutores/.test(joined)) keys.push("coxartrose");
  if (/joelho|perna/.test(joined)) keys.push("gonalgia");
  if (/tornozelo|pe\b/.test(joined)) keys.push("tornozelo");
  return [...new Set(keys)];
}

export function resolveKBWithTests(key, kbMap = {}) {
  if (!key || !kbMap) return null;
  const entry = kbMap[key];
  if (!entry) return null;
  if (Array.isArray(entry.tests) && entry.tests.length > 0) return entry;
  const fallbackKey = CONDITION_TEST_FALLBACK[key];
  const fallbackEntry = fallbackKey ? kbMap[fallbackKey] : null;
  if (fallbackEntry && Array.isArray(fallbackEntry.tests) && fallbackEntry.tests.length > 0) {
    return { ...entry, tests: fallbackEntry.tests };
  }
  return entry;
}

/**
 * Gera recomendações contextualizadas de testes clínicos e vídeos demonstrativos
 * alinhadas às condições, regiões anatômicas e lateralidade detectadas.
 */
export function recommendClinicalTestsAndVideos(txt, kbMap = {}) {
  if (!txt) return [];
  const conditionKeys = detectMultipleKB(txt);
  const regions = detectLocalDor(txt);
  const laterality = detectLaterality(normalizeText(txt));
  const recommendations = [];
  const seenTests = new Set();

  const keysToInspect = conditionKeys.length > 0 ? conditionKeys : resolveRegionFallbackKeys(regions);

  for (const key of keysToInspect) {
    const entry = kbMap[key];
    const fallbackKey = CONDITION_TEST_FALLBACK[key];
    const testSource = Array.isArray(entry?.tests) && entry.tests.length > 0
      ? entry
      : (fallbackKey && Array.isArray(kbMap[fallbackKey]?.tests) ? kbMap[fallbackKey] : null);
    if (!testSource) continue;

    for (const test of testSource.tests) {
      const uid = `${key}:${test.name}`;
      if (seenTests.has(uid)) continue;
      seenTests.add(uid);
      const hasValidVideo = Boolean(
        test.video &&
        test.videoStatus !== "broken" &&
        /(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[&?#]|$)/.test(test.video)
      );
      recommendations.push({
        conditionKey: key,
        conditionLabel: entry?.label || testSource.label || key,
        testName: test.name,
        desc: test.desc || "",
        how: test.how || "",
        laterality: laterality || "Avaliar bilateralmente",
        regions,
        videoUrl: test.video || null,
        hasValidVideo,
      });
    }
  }

  return recommendations;
}

// ── Muscle → body region mapping (for detailed entity detection) ──────────
const MUSCLE_TO_REGION = {
  gastrocnemio:"Perna", gastrocnêmio:"Perna", gemeos:"Perna", gêmeos:"Perna",
  soleo:"Perna", sóleo:"Perna", soleus:"Perna",
  tibial_anterior:"Perna", fibulares:"Perna", fibular:"Perna",
  quadriceps:"Perna", isquiotibiais:"Perna", isquiotibial:"Perna",
  popliteo:"Perna", poplíteo:"Perna",
  biceps_braquial:"Braço", triceps_braquial:"Braço", braquial:"Braço",
  deltoide:"Ombro", deltóide:"Ombro", supraespinhal:"Ombro", infraespinhal:"Ombro",
  subescapular:"Ombro", manguito:"Ombro",
  trapezio:"Trapézio", trapézio:"Trapézio",
  peitoral:"Peitoral", grande_dorsal:"Torácica", latissimo:"Torácica",
  gluteo:"Glúteos", glúteo:"Glúteos", gluteo_medio:"Glúteos",
  piriforme:"Glúteos", iliopsoas:"Lombar", psoas:"Lombar",
  reto_abdominal:"Abdômen", obliquo:"Abdômen", oblíquo:"Abdômen",
  quadrado_lombar:"Lombar", multifidos:"Lombar",
  escalenos:"Cervical", esternocleidomastoideo:"Cervical", ecm:"Cervical",
  adutores:"Adutores", adutor:"Adutores",
  tensor_fascia_lata:"Quadril", tfl:"Quadril",
  sartorio:"Quadril", sartório:"Quadril",
  redondo_maior:"Ombro", redondo_menor:"Ombro",
  romboides:"Torácica", rombóides:"Torácica",
  serratil:"Torácica",
};

// ── Pain character keywords ─────────────────────────────────────────────────
const PAIN_CHAR_KEYWORDS = [
  { chars:["Aguda"],      pat:/aguda|agudo|subita|repentina|recente|inicio\s*repentino/i },
  { chars:["Crônica"],    pat:/cronica|persistente|ha \d+\s*(meses|anos)|recorrente/i },
  { chars:["Mecânica"],   pat:/mecanica|movimento|esforco|sobrecarga|postura|atividade/i },
  { chars:["Inflamatória"], pat:/inflamatoria|edema|calor|rubor|inchaco|derrame|sinovite|bursite/i },
  { chars:["Neuropática"], pat:/neuropatica|queimacao|formigamento|choque|agulhada|dormencia|parestesia|radiculopatia|lombociatalgia|cervicobraquialgia/i },
  { chars:["Referida"],   pat:/referida|irradiacao|projetada|distancia|difusa/i },
];

// ── Laterality detection ────────────────────────────────────────────────────
const LAT_PAT = {
  direito: /\bmsd\b|\bmid\b|membro\s*superior\s*direito|membro\s*inferior\s*direito|direit[ao]/i,
  esquerdo: /\bmse\b|\bmie\b|membro\s*superior\s*esquerdo|membro\s*inferior\s*esquerdo|esquerd[ao]/i,
  bilateral: /bilateral|ambos|dos\s*dois\s*lados|simetrico/i,
};

// ── Extract laterality from normalized text ─────────────────────────────────
function detectLaterality(t) {
  if (LAT_PAT.bilateral.test(t)) return "Bilateral";
  const d = (t.match(LAT_PAT.direito)||[]).length;
  const e = (t.match(LAT_PAT.esquerdo)||[]).length;
  if (d > 0 && e > 0) return "Bilateral";
  if (d > 0) return "Direito";
  if (e > 0) return "Esquerdo";
  return "";
}

// ── Extract pain characteristics from raw text ──────────────────────────────
function detectPainChars(txt) {
  if (!txt) return [];
  const t = normalizeText(txt);
  const found = new Set();
  PAIN_CHAR_KEYWORDS.forEach(({ chars, pat }) => {
    if (pat.test(t)) chars.forEach(c => found.add(c));
  });
  // Limpeza de lateralidade unilateral quando o usuário explicitou MSD/MSE/MID/MIE sem menção bilateral/contralateral
  const hasExplicitMSD = /\bmsd\b|membro\s*superior\s*direito/i.test(t);
  const hasExplicitMSE = /\bmse\b|membro\s*superior\s*esquerdo/i.test(t);
  const hasExplicitMID = /\bmid\b|membro\s*inferior\s*direito/i.test(t);
  const hasExplicitMIE = /\bmie\b|membro\s*inferior\s*esquerdo/i.test(t);
  const hasBilateralHint = /bilateral|ambos|dos\s*dois\s*lados|simetrico/i.test(t);

  if (!hasBilateralHint) {
    if (hasExplicitMSD && !hasExplicitMSE) MSE_REGIONS.forEach(r => found.delete(r));
    if (hasExplicitMSE && !hasExplicitMSD) MSD_REGIONS.forEach(r => found.delete(r));
    if (hasExplicitMID && !hasExplicitMIE) MIE_REGIONS.forEach(r => found.delete(r));
    if (hasExplicitMIE && !hasExplicitMID) MID_REGIONS.forEach(r => found.delete(r));
  }

  return [...found];
}

// ── Pain character chips ("Caráter da Dor") ──────────────────────────────────
// Mapeia descritores de dor do texto livre para os chips exatos exibidos no
// componente Caráter da Dor (Latejante, Queimação, Pontada, ...). Diferente de
// `detectPainChars` (Aguda/Crônica/Mecânica/...), este mapa cobre os rótulos
// reais selecionáveis, permitindo auto-preenchimento consistente do chip.
const CARATER_DOR_CHIPS = [
  { chip: "Latejante",    pat: /latejant|latejando|latejar|puls[aá]til|puls[aá]t/i },
  { chip: "Queimação",    pat: /queimac[aã]o|queimando|queima|ard[eo]r|urente/i },
  { chip: "Pontada",      pat: /pontada|pontad|fisgada|fisgando/i },
  { chip: "Pressão",      pat: /press[aã]o|aperto|apertando|esmagament|opress/i },
  { chip: "Facada",       pat: /facada|punhalada/i },
  { chip: "Formigamento", pat: /formigament|formigar|dorm[êe]ncia|adormec|parestesia/i },
  { chip: "Peso",         pat: /sensac[aã]o\s*de\s*peso|dor\s*em\s*peso|peso\s+(no|na|nas|nos)\s+(ombro|braco|perna|cabeca|coluna|torax|peito|costa)/i },
  { chip: "Cãibra",       pat: /c[aã]imbra|caimbra/i },
  { chip: "Choques",      pat: /choque|eletric|eletrocuss/i },
  { chip: "Mecânica",     pat: /mec[aâ]nica|ao\s*movimento|aos\s*movimentos/i },
  { chip: "Inflamatória", pat: /inflamat[oó]ria|edemaciad|inchac|rubor|calor\s*local|derrame\s*articular/i },
  { chip: "Neuropática",  pat: /neurop[aá]tica|neuropatia|agulhada|radiculopatia|lombociatalgia/i },
];

export function detectCaraterDorChips(txt) {
  if (!txt) return [];
  const t = normalizeText(txt);
  const found = [];
  for (const { chip, pat } of CARATER_DOR_CHIPS) {
    if (pat.test(t) && !found.includes(chip)) found.push(chip);
  }
  return found;
}

// ── Extract specific muscle names mentioned ─────────────────────────────────
function detectMuscles(txt) {
  if (!txt) return [];
  const t = normalizeText(txt);
  const found = [];
  for (const [slug] of Object.entries(MUSCLE_TO_REGION)) {
    const display = slug.replace(/_/g, "").replace(/\b\w/g, c => c.toUpperCase());
    if (new RegExp(slug.replace(/_/g, "[\\s-]?"), "i").test(t)) {
      if (!found.includes(display)) found.push(display);
    }
  }
  return found;
}

// ── Generate Diagnóstico Cinesioterapêutico suggestion ─────────────────────
function genDCSuggestion({ regions, muscles, laterality, conditionKey }, clickedRegions = null) {
  const parts = [];
  if (conditionKey) {
    const nameMap = {
      lombalgia:"Lombalgia", cervicalgia:"Cervicalgia", gonalgia:"Gonalgia",
      ombralgia:"Ombralgia", coxartrose:"Coxartrose",
      "tendinopatia-patelar":"Tendinopatia Patelar",
      "entorse-tornozelo":"Entorse de Tornozelo",
      "fascite-plantar":"Fascite Plantar",
      "tendinopatia-aquiles":"Tendinopatia de Aquiles",
      "impacto-ombro":"Síndrome do Impacto Subacromial",
      "hernia-disco-lombar":"Hérnia Discal / Lombociatalgia",
      "radiculopatia-cervical":"Radiculopatia / Cervicobraquialgia",
      "epicondilite-lateral":"Epicondilite Lateral (ECR)",
      lca:"Lesão / PO de LCA/LCP",
      condromalacia:"Síndrome Patelofemoral / Condromalácia",
      avc:"AVE / AVC — Hemiparesia", parkinson:"Doença de Parkinson",
      "esclerose-multipla":"Esclerose Múltipla", ela:"ELA",
      tce:"TCE", ataxia:"Ataxia",
      "neuropatia-periferica":"Neuropatia Periférica",
      "distrofia-muscular":"Distrofia Muscular",
      "paralisia-facial":"Paralisia Facial",
      "lesao-medular":"Lesão Medular",
      "paralisia-cerebral":"Paralisia Cerebral",
      "torcicolo-congenito":"Torcicolo Congênito",
      "atraso-motor":"Atraso Motor",
      mielomeningocele:"Mielomeningocele",
      dpoc:"DPOC", asma:"Asma",
      "insuficiencia-cardiaca":"Insuficiência Cardíaca",
      "pos-covid":"Pós-COVID",
    };
    parts.push(nameMap[conditionKey] || conditionKey.replace(/-/g, ""));
  }
  const isBodyMapControlled = Array.isArray(clickedRegions);
  const hasClicked = isBodyMapControlled && clickedRegions.length > 0;
  const effectiveRegions = isBodyMapControlled
    ? (hasClicked
        ? (() => {
            const matched = (regions || []).filter((r) => clickedRegions.includes(r));
            return matched.length > 0 ? matched : clickedRegions;
          })()
        : [])
    : (regions || []);
  const effectiveMuscles = isBodyMapControlled
    ? (hasClicked
        ? (muscles || []).filter((m) => {
            const key = String(m || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_");
            const mappedBase = MUSCLE_TO_REGION[key];
            if (!mappedBase) return false;
            return clickedRegions.some((cr) => cr === mappedBase || cr.startsWith(`${mappedBase} `));
          })
        : [])
    : (muscles || []);
  if (effectiveMuscles.length > 0) {
    parts.push(`envolvendo ${effectiveMuscles.join(" e ")}`);
  }
  if (effectiveRegions.length > 0) {
    const regStr = effectiveRegions.map(r => laterality === "Bilateral"
      ? r.replace(/ [DE]$/, "") : r).join(", ");
    parts.push(`em ${regStr}`);
  }
  if (laterality && laterality !== "Bilateral") {
    parts.push(`(${laterality})`);
  }
  return parts.length > 0 ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) + (parts.length > 1 ? ", " + parts.slice(1).join(" ") : "") : "";
}

// ── Main entity extraction function ─────────────────────────────────────────
export function extractClinicalEntities(txt) {
  if (!txt) return { regions:[], laterality:"", muscles:[], painChars:[], conditionKey:"", acronyms:[] };
  const t = normalizeText(txt);
  return {
    regions: detectLocalDor(txt),
    laterality: detectLaterality(t),
    muscles: detectMuscles(txt),
    painChars: detectPainChars(txt),
    conditionKey: detectKB(txt),
    acronyms: detectClinicalAcronyms(txt),
  };
}

export function refineClinicalCifCodes(items = [], { maxTotal = 10, groupByDomain = false } = {}) {
  if (groupByDomain) {
    return groupCifByDomain(items, { maxTotal });
  }
  return selectBalancedCifCodes(items, { maxTotal });
}

export {
  DOR_KEYWORDS,
  MUSCLE_TO_REGION,
  genDCSuggestion,
  detectLaterality,
  dedupeCifHierarchy,
  dedupeCifCodeStrings,
  selectBalancedCifCodes,
  groupCifByDomain,
};
