const VIDEO_SUGGESTIONS_STORAGE_KEY = "sasyra_video_suggestions_v1";

/**
 * Extracts an 11-character YouTube video ID from standard watch, short, or embed URLs.
 * Rejects search result URLs (`youtube.com/results?search_query=...`) and invalid strings.
 */
export function extractYouTubeVideoId(url) {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed || /youtube\.com\/results/i.test(trimmed)) return null;

  const bareIdMatch = trimmed.match(/^[a-zA-Z0-9_-]{11}$/);
  if (bareIdMatch) return bareIdMatch[0];

  const urlMatch = trimmed.match(
    /(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/|youtube(?:-nocookie)?\.com\/embed\/)([a-zA-Z0-9_-]{11})(?:[&?#]|$)/i
  );
  return urlMatch ? urlMatch[1] : null;
}

/**
 * Builds a privacy-enhanced `youtube-nocookie.com` embed URL with `?rel=0`.
 */
export function buildNoCookieEmbedUrl(videoIdOrUrl) {
  const videoId = extractYouTubeVideoId(videoIdOrUrl);
  if (!videoId) return null;
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
}

/**
 * Returns true if the clinical test/maneuver has a valid, non-broken YouTube video.
 */
export function isPlayableClinicalVideo(item) {
  return Boolean(
    item &&
      item.videoStatus !== "broken" &&
      extractYouTubeVideoId(item.video || item.videoUrl)
  );
}

/**
 * Splits a textual execution instruction string (`how`) into clean readable steps.
 */
export function formatExecutionSteps(howText) {
  if (!howText || typeof howText !== "string") return [];
  const raw = howText.trim();
  if (!raw) return [];
  return raw
    .split(/(?<=[.!?])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇ0-9])/)
    .map((step) => step.trim())
    .filter(Boolean);
}

/**
 * Persists a user's video suggestion locally for clinical curation without external redirects.
 */
export function saveVideoSuggestion({ testName, specialty = "ortopedica", suggestedUrl = "", note = "" }) {
  const savedAt = new Date().toISOString();
  const entry = {
    testName: String(testName || "").trim(),
    specialty: String(specialty || "ortopedica").trim(),
    suggestedUrl: String(suggestedUrl || "").trim(),
    note: String(note || "").trim(),
    savedAt,
  };

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const existingRaw = window.localStorage.getItem(VIDEO_SUGGESTIONS_STORAGE_KEY);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      const next = Array.isArray(existing) ? [entry, ...existing].slice(0, 50) : [entry];
      window.localStorage.setItem(VIDEO_SUGGESTIONS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Storage unavailable or blocked; suggestion state still resolves gracefully.
  }

  return { ok: true, savedAt, entry };
}

// Curated Neurofunctional special tests (all video URLs verified via YouTube oEmbed)
export const NEURO_TESTES = {
  romberg: {
    nome: "Teste de Romberg",
    category: "Equilíbrio",
    desc: "Avalia propriocepção e função vestibular. Paciente em pé, pés juntos, olhos fechados por 30s.",
    how: "Paciente em pé com pés unidos e olhos abertos (10s), depois fecha os olhos (30s). Observe oscilação ou queda. Positivo se oscilação aumentada ou queda com olhos fechados.",
    video: "https://www.youtube.com/watch?v=y8can7nQFdc",
  },
  mingazzini: {
    nome: "Teste de Mingazzini (MMII)",
    category: "Força / Paresia",
    desc: "Avalia paresia de membros inferiores. Paciente em decúbito dorsal, MMII elevados a 45°. Observar queda de um membro em 30s.",
    how: "Paciente em DD, flexão de quadril a 45°, joelhos estendidos. Manter por 30s. Positivo se um membro cai em relação ao outro.",
  },
  "barré": {
    nome: "Teste de Barré (MMSS)",
    category: "Força / Paresia",
    desc: "Avalia paresia de membros superiores. Paciente sentado, MMSS estendidos à frente. Observar queda de um membro em 30s.",
    how: "Paciente sentado, MMSS estendidos horizontalmente, palmas para cima, olhos fechados. Manter 30s. Positivo se um braço desce ou pronacia.",
    video: "https://www.youtube.com/watch?v=2MkNKTXp7L8",
  },
  babinski: {
    nome: "Sinal de Babinski",
    category: "Reflexos",
    desc: "Avalia integridade do trato corticoespinhal. Estímulo na borda lateral do pé, do calcâneo em direção aos dedos.",
    how: "Com objeto semi-cortante (chave, espátula), estimular borda lateral do pé do calcâneo em direção aos dedos, curvando medialmente. Resposta normal: flexão plantar dos dedos. Babinski+: extensão do hálux + abertura dos demais dedos.",
    video: "https://www.youtube.com/watch?v=iV_a2WSbdM8",
  },
  fingerToNose: {
    nome: "Teste Índex-Nariz (Dismetria)",
    category: "Coordenação",
    desc: "Avalia coordenação e dismetria cerebelar. Paciente toca o nariz com o indicador, movendo entre o nariz e o dedo do examinador.",
    how: "Sentado, tocar nariz com indicador D, depois estender e tocar o dedo do examinador. Repetir 5x cada lado. Observar tremor intencional e dismetria (passar do alvo).",
    video: "https://www.youtube.com/watch?v=TeEI2HcOOcE",
  },
  marchaTandem: {
    nome: "Marcha em Tandem (Equilíbrio)",
    category: "Marcha / Equilíbrio",
    desc: "Avalia ataxia de marcha e equilíbrio dinâmico. Paciente anda em linha reta tocando calcanhar na ponta do outro pé.",
    how: "Paciente anda 10 passos em linha reta, tocando calcanhar D na ponta do pé E e vice-versa. Avaliar desvio da linha e oscilação. Normal: ≤1 desvio em 10 passos.",
    video: "https://www.youtube.com/watch?v=ZSeARkwLx1Q",
  },
  diadococinesia: {
    nome: "Diadococinesia",
    category: "Coordenação",
    desc: "Avalia coordenação de movimentos alternados rápidos. Paciente alterna pronação e supinação das mãos.",
    how: "Sentado, palmas das mãos apoiadas nas coxas. Alternar pronação/supinação o mais rápido possível. Avaliar ritmo, amplitude e disdiadococinesia (lentidão, irregularidade).",
    video: "https://www.youtube.com/watch?v=WRjo_tdb664",
  },
  timedUpAndGo: {
    nome: "Timed Up and Go (TUG)",
    category: "Marcha / Mobilidade",
    desc: "Avalia mobilidade funcional e risco de queda. Levantar, andar 3m, virar, retornar e sentar.",
    how: "Paciente sentado em cadeira padrão. Ao comando, levantar, andar 3m, virar, retornar e sentar. Cronometrar. <10s: normal. 10-20s: risco moderado. >20s: alto risco de queda.",
    video: "https://www.youtube.com/watch?v=grrYoBucNPE",
  },
  schober: {
    nome: "Teste de Schober (Flexão Lombar)",
    category: "Coluna / Mobilidade",
    desc: "Avalia mobilidade da coluna lombar. Marcação de 10cm acima e 5cm abaixo da linha das cristas ilíacas.",
    how: "De pé, marcar L5-S1 (entre cristas), 10cm acima e 5cm abaixo. Paciente flexiona o tronco. Medir distância entre marcas. Normal: aumento ≥5cm (de 15 para 20cm+).",
    video: "https://www.youtube.com/watch?v=iEOiAGoaxQM",
  },
  "lasègue": {
    nome: "Teste de Lasègue",
    category: "Neural",
    desc: "Avalia compressão radicular L4-S1. Elevação passiva do membro inferior estendido.",
    how: "DD, elevar passivamente o MI estendido pelo calcâneo. Positivo se reproduzir dor irradiada entre 30-70°. Anotar ângulo de reprodução da dor. Diferenciar de dor posterior (alongamento de isquiotibiais).",
    video: "https://www.youtube.com/watch?v=rzndCc1HiUk",
  },
  trendelenburg: {
    nome: "Teste de Trendelenburg (Quadril)",
    category: "Força / Quadril",
    desc: "Avalia fraqueza do glúteo médio. Paciente em apoio unipodal, observando inclinação pélvica.",
    how: "Em pé, elevar um pé do chão, manter 30s. Observar inclinação pélvica do lado elevado. Positivo se pelve do lado elevado desce (fraqueza de glúteo médio do lado de apoio).",
  },
  monofilamento: {
    nome: "Teste do Monofilamento (Sensibilidade)",
    category: "Sensibilidade",
    desc: "Avalia sensibilidade protetora plantar. Monofilamento 10g aplicado em pontos específicos do pé.",
    how: "Com monofilamento 10g (5.07 Semmes-Weinstein), tocar perpendicularmente na pele por 1.5s em 4-5 pontos na planta do pé. Paciente de olhos fechados, responder 'sim' quando sentir. Perda em ≥2 pontos = perda de sensibilidade protetora.",
  },
};

export const NEURO_SCALE_VIDEOS = {
  berg: {
    id: "neuro-scale-berg",
    name: "Escala de Equilíbrio de Berg (BBS)",
    category: "Equilíbrio",
    desc: "Avalia equilíbrio estático e dinâmico em 14 tarefas funcionais (0–56 pontos; <45 indica risco de queda).",
    how: "Aplique as 14 tarefas padronizadas em ordem: passar de sentado para em pé, permanecer em pé sem apoio, sentar sem apoio, transferências, olhos fechados, pés juntos, alcance anterior, pegar objeto do chão, olhar para trás, giro de 360°, degrau alternado, apoio em tandem e apoio unipodal. Pontue cada item de 0 (incapaz) a 4 (independente).",
    video: "https://www.youtube.com/watch?v=RxGxE7cWctc",
  },
  ashworth: {
    id: "neuro-scale-ashworth",
    name: "Escala Modificada de Ashworth (MAS)",
    category: "Tônus / Espasticidade",
    desc: "Gradua a resistência ao estiramento passivo rápido para quantificar espasticidade (0 a 4).",
    how: "Posicione o paciente em decúbito dorsal ou sentado confortável. Estabilize o segmento proximal e mova a articulação passivamente em toda a ADM em aproximadamente 1 segundo. Observe o grau de resistência: 0 (sem aumento), 1 (leve aumento no final da ADM), 1+ (leve aumento em menos da metade da ADM), 2 (aumento mais marcante na maior parte da ADM), 3 (aumento considerável, movimento passivo difícil), 4 (parte rígida).",
    video: "https://www.youtube.com/watch?v=d2olAzpL_lc",
  },
  tug: {
    id: "neuro-scale-tug",
    name: "Timed Up and Go (TUG)",
    category: "Marcha / Mobilidade",
    desc: "Avalia mobilidade funcional, velocidade de marcha e risco de queda.",
    how: "Paciente sentado em cadeira padrão com braços. Ao comando 'já', acione o cronômetro: o paciente levanta, caminha 3 metros em ritmo habitual, contorna o cone, retorna e senta novamente. <10s: mobilidade normal; 10–20s: risco moderado; >20s: alto risco de queda.",
    video: "https://www.youtube.com/watch?v=grrYoBucNPE",
  },
};

/**
 * Aggregates Orthopedics (`KB`) and Neurofunctional maneuvers into a unified searchable catalog.
 */
export function buildClinicalManeuverCatalog(kb = {}) {
  const catalog = [];
  const seen = new Set();

  if (kb && typeof kb === "object") {
    Object.entries(kb).forEach(([condKey, condVal]) => {
      const tests = Array.isArray(condVal?.tests) ? condVal.tests : [];
      const category = condVal?.label || condKey;
      tests.forEach((test, idx) => {
        if (!test?.name) return;
        const dedupKey = `ortopedica|${test.name.toLowerCase()}`;
        if (seen.has(dedupKey)) return;
        seen.add(dedupKey);
        catalog.push({
          id: `ortho-${condKey}-${idx}`,
          name: test.name,
          desc: test.desc || "",
          how: test.how || "",
          video: test.video || null,
          videoStatus: test.videoStatus || null,
          hasPlayableVideo: isPlayableClinicalVideo(test),
          specialty: "ortopedica",
          specialtyLabel: "Ortopedia",
          category,
        });
      });
    });
  }

  Object.entries(NEURO_SCALE_VIDEOS).forEach(([key, item]) => {
    const dedupKey = `neurofuncional|${item.name.toLowerCase()}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    catalog.push({
      id: item.id || `neuro-scale-${key}`,
      name: item.name,
      desc: item.desc || "",
      how: item.how || "",
      video: item.video || null,
      videoStatus: item.videoStatus || null,
      hasPlayableVideo: isPlayableClinicalVideo(item),
      specialty: "neurofuncional",
      specialtyLabel: "Neurofuncional",
      category: item.category || "Escala Clínica",
    });
  });

  Object.entries(NEURO_TESTES).forEach(([key, test]) => {
    const name = test.nome || test.name;
    if (!name) return;
    const dedupKey = `neurofuncional|${name.toLowerCase()}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    catalog.push({
      id: `neuro-test-${key}`,
      name,
      desc: test.desc || "",
      how: test.how || "",
      video: test.video || null,
      videoStatus: test.videoStatus || null,
      hasPlayableVideo: isPlayableClinicalVideo(test),
      specialty: "neurofuncional",
      specialtyLabel: "Neurofuncional",
      category: test.category || "Neurofuncional",
    });
  });

  return catalog;
}
