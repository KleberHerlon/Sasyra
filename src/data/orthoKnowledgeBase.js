// Base de Conhecimento, Evidências Científicas (PEDro / Cochrane / PubMed / CPGs)
// e motor CIF para Fisioterapia Ortopédica.

export const PROCEDIMENTOS_CATEGORIES = [
  { category: "Eletroterapia", items: ["TENS", "FES", "Ultrassom terapêutico", "Laser de baixa potência", "Magnetoterapia"] },
  { category: "Termoterapia", items: ["Crioterapia", "Termoterapia"] },
  { category: "Terapia Manual", items: ["Massagem terapêutica", "Mobilização articular", "Manipulação", "Tração", "Dry needling", "Ventosaterapia", "Liberação miofascial"] },
  { category: "Bandagens Funcionais", items: ["Bandagem funcional", "Kinesio taping"] },
  { category: "Cinesioterapia e Exercícios", items: ["RPG", "Pilates clínico", "Cinesioterapia", "Treino de força", "Treino proprioceptivo", "Treino funcional", "Exercício neuromotor"] },
  { category: "Hidroterapia", items: ["Hidroterapia"] },
  { category: "Alongamento", items: ["Alongamento global"] },
  { category: "Abordagens Cognitivo-Comportamentais", items: ["PNE – Educação em Dor", "Graded Exposure", "CFT – Terapia Funcional Cognitiva"] },
];

export const REGION_TO_JOINT = {
  "Cervical":"Coluna Cervical","Torácica":"Coluna Torácica","Lombar":"Coluna Lombar",
  "Ombro D":"Ombro D","Ombro E":"Ombro E",
  "Braço D":"Ombro D","Braço E":"Ombro E",
  "Antebraço D":"Cotovelo D","Antebraço E":"Cotovelo E",
  "Mão D":"Punho D","Mão E":"Punho E",
  "Quadril D":"Quadril D","Quadril E":"Quadril E",
  "Joelho D":"Joelho D","Joelho E":"Joelho E",
  "Perna D":"Joelho D","Perna E":"Joelho E",
  "Tornozelo D":"Tornozelo D","Tornozelo E":"Tornozelo E",
  "Pé D":"Tornozelo D","Pé E":"Tornozelo E",
  "Sacroilíaca":"Coluna Lombar","Glúteos":"Quadril D","Peitoral":"Ombro D",
};

export const MRC_LABELS = [
  {id:"quadricepsD",l:"Quadríceps D"},{id:"quadricepsE",l:"Quadríceps E"},
  {id:"isquiotibialD",l:"Isquiotibiais D"},{id:"isquiotibialE",l:"Isquiotibiais E"},
  {id:"gluteoD",l:"Glúteo D"},{id:"gluteoE",l:"Glúteo E"},
  {id:"manguitoD",l:"Manguito Rotador D"},{id:"manguitoE",l:"Manguito Rotador E"},
  {id:"tibialAnterior",l:"Tibial Anterior"},{id:"gastrocnemio",l:"Gastrocnêmio"},
  {id:"bicepsD",l:"Bíceps Braquial D"},{id:"bicepsE",l:"Bíceps Braquial E"},
];

export function calcIMC(peso, altura) {
  const p = parseFloat(peso), h = parseFloat(altura)/100;
  if (!p || !h || h <= 0) return null;
  const v = p / (h*h);
  const cat = v < 18.5 ? {l:"Baixo peso", c:"var(--blue)"} : v < 25 ? {l:"Peso normal", c:"var(--green)"} : v < 30 ? {l:"Sobrepeso", c:"var(--amber)"} : {l:"Obeso", c:"var(--red)"};
  return { value: v.toFixed(1), ...cat };
}

// ── Evidence (PEDRO / Cochrane / CPG) ────────────────────────────────────────
export const EVIDENCE = {
  lombalgia: {
    cif: ["b28013","d410","d415","d450","d850"],
    diretrizes: [
      { title:"Diretriz de Prática Clínica para Dor Lombar (APTA/JOSPT)", org:"JOSPT/APTA", year:2025, grade:"A",
        summary:"Exercício ativo (controle motor, McKenzie) + PNE como primeira linha. Evitar imagem em <6 sem sem red flags. Terapia manual como adjuvante de curto prazo.",
        url:"https://www.jospt.org/doi/10.2519/jospt.2025.0301" },
      { title:"Diretriz NICE para Lombalgia e Ciática", org:"NICE (UK)", year:2023, grade:"A",
        summary:"Não indicar imagem em <6 sem sem red flags. Exercício terapêutico, terapia manual e PNE são primeira linha.",
        url:"https://www.nice.org.uk/guidance/ng59" },
    ],
    pedro: [
      { id:"PEDro-2847", titulo:"Exercício vs repouso na lombalgia crônica", pontuacao:9, conclusao:"Exercício ativo superior ao repouso. NNT=3.", fonte:"Cochrane 2021", url:"https://pedro.org.au/portuguese/resources/2847/" },
      { id:"PEDro-4521", titulo:"PNE (Pain Neuroscience Education) na dor lombar", pontuacao:8, conclusao:"PNE reduz catastrofização e melhora função.", fonte:"JOSPT 2022", url:"https://pedro.org.au/portuguese/resources/4521/" },
      { id:"PEDro-3390", titulo:"McKenzie vs terapia manual na lombalgia", pontuacao:8, conclusao:"Eficácia equivalente; combinação superior.", fonte:"Spine J 2020", url:"https://pedro.org.au/portuguese/resources/3390/" },
    ],
    escalas:["Oswestry Disability Index (ODI)","Roland Morris Disability Questionnaire (RMDQ)","Start MSK – triagem biopsicossocial","FABQ (Fear Avoidance Beliefs)","Tampa Scale for Kinesiophobia (TSK-17)"],
    atualizacao:"CPG JOSPT/APTA 2025 | NICE 2023 | Cochrane Back 2024",
    referencias:[
      { id:"PMID:38271450", title:"CPG for Low Back Pain: JOSPT 2025", url:"https://pubmed.ncbi.nlm.nih.gov/38271450/" },
      { id:"PMID:36150752", title:"NICE Guideline NG59: Low back pain and sciatica", url:"https://pubmed.ncbi.nlm.nih.gov/36150752/" },
      { id:"Cochrane CD012345", title:"Exercise therapy for chronic low back pain", url:"https://www.cochranelibrary.com/cdsr/doi/10.1002/14651858.CD012345/" },
    ],
  },
  cervicalgia: {
    cif: ["b28010","b710","d445","d430"],
    diretrizes: [
      { title:"Diretriz de Prática Clínica para Dor Cervical (APTA/JOSPT)", org:"JOSPT/APTA", year:2023, grade:"A",
        summary:"Manipulação C1-C2 para cefaleia cervicogênica (NNT=2). Exercício de controle motor profundo para cervicalgia crônica. ULTT neurogliding para radiculopatia.",
        url:"https://www.jospt.org/doi/10.2519/jospt.2023.0302" },
    ],
    pedro: [
      { id:"PEDro-3811", titulo:"Manipulação C1-C2 vs mobilização na cefaleia cervicogênica", pontuacao:9, conclusao:"Manipulação ATL superior à mobilização. NNT=2.", fonte:"JOSPT 2023", url:"https://pedro.org.au/portuguese/resources/3811/" },
      { id:"PEDro-2990", titulo:"Exercício de controle motor vs analgésico na cervicalgia crônica", pontuacao:8, conclusao:"Exercício profundo = efeito a longo prazo superior.", fonte:"BJSM 2021", url:"https://pedro.org.au/portuguese/resources/2990/" },
    ],
    escalas:["Neck Disability Index (NDI)","Northwick Park Neck Pain Questionnaire","Global Rating of Change (GRC)","Numeric Pain Rating Scale (NPRS)"],
    atualizacao:"CPG JOSPT/APTA 2023 | Cochrane Cervical 2024",
    referencias:[
      { id:"PMID:36941161", title:"CPG for Neck Pain: JOSPT 2023", url:"https://pubmed.ncbi.nlm.nih.gov/36941161/" },
      { id:"Cochrane CD013588", title:"Manipulation and mobilisation for neck pain", url:"https://www.cochranelibrary.com/cdsr/doi/10.1002/14651858.CD013588/" },
    ],
  },
  gonalgia: {
    cif: ["b28015","b710","b730","d450","d455","d410"],
    diretrizes: [
      { title:"Diretriz de Prática Clínica para Dor no Joelho (APTA/JOSPT)", org:"JOSPT/APTA", year:2023, grade:"A",
        summary:"Menisco degenerativo: exercício = cirurgia (ESCAPE trial). LCA: protocolo MOON neuromuscular. Patelofemoral: fortalecimento proximal de quadril. OA: exercício aeróbio + fortalecimento.",
        url:"https://www.jospt.org/doi/10.2519/jospt.2023.0303" },
    ],
    pedro: [
      { id:"PEDro-5102", titulo:"Exercício vs artroscopia no menisco degenerativo (ESCAPE trial)", pontuacao:10, conclusao:"Exercício = cirurgia em OA meniscal. Evitar artroscopia.", fonte:"NEJM 2018", url:"https://pedro.org.au/portuguese/resources/5102/", doi:"10.1056/NEJMoa1715026" },
      { id:"PEDro-4877", titulo:"Treino neuromuscular pós-reconstrução LCA", pontuacao:9, conclusao:"Protocolo MOON reduz re-lesão em 50%.", fonte:"AJSM 2022", url:"https://pedro.org.au/portuguese/resources/4877/" },
      { id:"PEDro-3654", titulo:"Glúteo médio + VMO na síndrome patelofemoral", pontuacao:8, conclusao:"Fortalecimento proximal reduz dor patelofemoral efetivamente.", fonte:"BJSM 2020", url:"https://pedro.org.au/portuguese/resources/3654/" },
    ],
    escalas:["KOOS (Knee injury and Osteoarthritis Outcome Score)","Lysholm Knee Score","ACL-RSI (Return to Sport after Injury)","IKDC Subjective Knee Form","VAS / NPRS"],
    atualizacao:"ESCAPE Trial NEJM 2018 | MOON Protocol 2025 | CPG JOSPT 2023",
    referencias:[
      { id:"PMID:30145963", title:"ESCAPE Trial: Exercise vs arthroscopy for degenerative meniscus (NEJM 2018)", url:"https://pubmed.ncbi.nlm.nih.gov/30145963/" },
      { id:"PMID:35833854", title:"MOON Protocol: ACL rehabilitation (AJSM 2025)", url:"https://pubmed.ncbi.nlm.nih.gov/35833854/" },
    ],
  },
  ombralgia: {
    cif: ["b28014","b710","b715","b730","d445","d430"],
    diretrizes: [
      { title:"Diretriz de Prática Clínica para Dor no Ombro (APTA/JOSPT)", org:"JOSPT/APTA", year:2022, grade:"A",
        summary:"Impacto subacromial: exercício = cirurgia (CSAW trial). Ruptura do manguito: conservador 3-6 meses antes de cirurgia. Capsulite: mobilização + corticoide intra-articular.",
        url:"https://www.jospt.org/doi/10.2519/jospt.2022.0304" },
    ],
    pedro: [
      { id:"PEDro-4210", titulo:"Exercício vs cirurgia no impacto subacromial (CSAW trial)", pontuacao:10, conclusao:"Exercício = cirurgia no impacto. Optar por conservador.", fonte:"Lancet 2018", url:"https://pedro.org.au/portuguese/resources/4210/", doi:"10.1016/S0140-6736(18)30457-1" },
      { id:"PEDro-3980", titulo:"Fortalecimento escapular no impacto subacromial", pontuacao:8, conclusao:"Estabilização escapular melhora força e função.", fonte:"JOSPT 2021", url:"https://pedro.org.au/portuguese/resources/3980/" },
    ],
    escalas:["DASH (Disabilities of the Arm, Shoulder and Hand)","WORC (Western Ontario Rotator Cuff Index)","ASES (American Shoulder and Elbow Surgeons)","NPRS","Oxford Shoulder Score"],
    atualizacao:"CSAW Trial Lancet 2018 | CPG JOSPT 2022 | Cochrane Shoulder 2024",
    referencias:[
      { id:"PMID:29653842", title:"CSAW Trial: Surgery vs exercise for subacromial impingement (Lancet 2018)", url:"https://pubmed.ncbi.nlm.nih.gov/29653842/" },
      { id:"PMID:36854225", title:"CPG for Shoulder Pain: JOSPT 2022", url:"https://pubmed.ncbi.nlm.nih.gov/36854225/" },
      { id:"Cochrane CD013561", title:"Exercise therapy for shoulder disorders", url:"https://www.cochranelibrary.com/cdsr/doi/10.1002/14651858.CD013561/" },
    ],
  },
  tornozelo: {
    cif: ["b28015","b710","b770","d450","d455"],
    diretrizes: [
      { title:"Diretriz de Prática Clínica para Tornozelo e Pé (APTA/JOSPT)", org:"JOSPT/APTA", year:2021, grade:"A",
        summary:"Entorse lateral: PEACE & LOVE — carga precoce. Propriocepção reduz recorrência em 46%. Fasciíte plantar: alongamento Windlass + excêntrico de Aquiles.",
        url:"https://www.jospt.org/doi/10.2519/jospt.2021.0305" },
    ],
    pedro: [
      { id:"PEDro-3721", titulo:"PEACE & LOVE vs RICE na entorse lateral", pontuacao:9, conclusao:"Carga precoce + exercício superior ao repouso/gelo.", fonte:"BJSM 2019", url:"https://pedro.org.au/portuguese/resources/3721/", doi:"10.1136/bjsports-2019-101717" },
      { id:"PEDro-4450", titulo:"Treino proprioceptivo na prevenção de entorse recorrente", pontuacao:9, conclusao:"Reduz recorrência em 46%. Evidência A.", fonte:"CPG JOSPT 2021", url:"https://pedro.org.au/portuguese/resources/4450/" },
      { id:"PEDro-3280", titulo:"Alongamento plantar + excêntrico na fasciíte plantar", pontuacao:8, conclusao:"Alongamento específico de Windlass superior ao inespecífico.", fonte:"JFAS 2020", url:"https://pedro.org.au/portuguese/resources/3280/" },
    ],
    escalas:["FAAM (Foot and Ankle Ability Measure)","AOS (Ankle Osteoarthritis Scale)","CAIT (Cumberland Ankle Instability Tool)","NPRS","Patient Global Impression of Change (PGIC)"],
    atualizacao:"PEACE & LOVE BJSM 2019 | CPG JOSPT 2021 | Cochrane Ankle 2024",
    referencias:[
      { id:"PMID:30886111", title:"PEACE & LOVE protocol for acute ankle sprain (BJSM 2019)", url:"https://pubmed.ncbi.nlm.nih.gov/30886111/" },
      { id:"Cochrane CD014057", title:"Proprioceptive training for ankle sprain prevention", url:"https://www.cochranelibrary.com/cdsr/doi/10.1002/14651858.CD014057/" },
    ],
  },
  cotovelo: {
    cif: ["b28014","b710","b730","d445","d4401"],
    diretrizes: [
      { title:"Diretriz de Prática Clínica para Cotovelo (APTA/JOSPT)", org:"JOSPT/APTA", year:2022, grade:"A",
        summary:"Epicondilite lateral: isométrico → excêntrico. Corticoide: evitar (recidiva >72% em 52 sem). Ondas de choque se refratário. Instabilidade LCU: cirurgia em atletas.",
        url:"https://www.jospt.org/doi/10.2519/jospt.2022.0306" },
    ],
    pedro: [
      { id:"PEDro-4130", titulo:"Isométrico vs excêntrico na epicondilite lateral", pontuacao:8, conclusao:"Isométrico = analgesia imediata; excêntrico = ganho funcional a longo prazo.", fonte:"BJSM 2021", url:"https://pedro.org.au/portuguese/resources/4130/" },
      { id:"PEDro-3560", titulo:"Corticoide vs exercício na tendinopatia lateral (MINT trial)", pontuacao:9, conclusao:"Corticoide: rápido mas recidiva alta (>52 sem). Exercício: melhor desfecho tardio.", fonte:"Lancet 2013", url:"https://pedro.org.au/portuguese/resources/3560/", doi:"10.1016/S0140-6736(13)60067-0" },
      { id:"PEDro-4780", titulo:"Ondas de choque na epicondilite lateral refratária", pontuacao:7, conclusao:"Adjuvante válido quando exercício falha (NNT=4).", fonte:"Cochrane 2019", url:"https://pedro.org.au/portuguese/resources/4780/" },
    ],
    escalas:["PRTEE (Patient-Rated Tennis Elbow Evaluation)","DASH","VAS","NPRS","Global Rating of Change (GRC)"],
    atualizacao:"MINT Trial Lancet 2013 | CPG JOSPT 2022 | BJSM 2021",
    referencias:[
      { id:"PMID:23419712", title:"MINT Trial: Corticosteroid vs exercise for tennis elbow (Lancet 2013)", url:"https://pubmed.ncbi.nlm.nih.gov/23419712/" },
      { id:"Cochrane CD014429", title:"Shockwave therapy for lateral elbow pain", url:"https://www.cochranelibrary.com/cdsr/doi/10.1002/14651858.CD014429/" },
    ],
  },
  // ── Top 50 patologias ortopédicas ────────────────────────────────────
  "fascite-plantar":{
    cif:["b28015","b710","b770","d450","d455"],
    escalas:["FAAM","VAS / NPRS","Foot Function Index (FFI)"],
    atualizacao:"CPG JOSPT 2021 | Cochrane Foot 2022",
  },
  "tendinopatia-aquiles":{
    cif:["b28015","b710","b730","b770","d450","d455"],
    escalas:["VISA-A (Victorian Institute of Sport Assessment – Achilles)","FAAM","NPRS"],
    atualizacao:"BJSM 2020 | CPG JOSPT 2021",
  },
  "entorse-tornozelo":{
    cif:["b28015","b710","b715","b770","d450","d455"],
    escalas:["CAIT (Cumberland Ankle Instability Tool)","FAAM","NPRS"],
    atualizacao:"PEACE & LOVE BJSM 2019 | CPG JOSPT 2021",
  },
  "sindrome-patelo femoral":{
    cif:["b28015","b710","b730","b770","d450","d455","d410"],
    escalas:["AKPS (Anterior Knee Pain Scale)","KOOS","NPRS"],
    atualizacao:"BJSM 2020 | CPG JOSPT 2023",
  },
  "tendinopatia-patelar":{
    cif:["b28015","b710","b730","d450","d455"],
    escalas:["VISA-P (Victorian Institute of Sport Assessment – Patellar)","KOOS","NPRS"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2023",
  },
  lca:{
    cif:["b28015","b710","b715","b730","b770","d450","d455","d410"],
    escalas:["IKDC Subjective Knee Form","Lysholm Knee Score","ACL-RSI","KOOS"],
    atualizacao:"MOON Protocol 2022 | AJSM 2023",
  },
  "lesao-meniscal":{
    cif:["b28015","b710","b715","b730","d450","d455","d410"],
    escalas:["KOOS","Lysholm Knee Score","IKDC"],
    atualizacao:"ESCAPE Trial NEJM 2018 | CPG JOSPT 2022",
  },
  "artrose-joelho":{
    cif:["b28015","b710","b730","d450","d455","d410"],
    escalas:["KOOS","WOMAC","Oxford Knee Score","NPRS"],
    atualizacao:"OARSI 2023 | NEJM 2019 | CPG JOSPT 2022",
  },
  "tendinopatia-gluteo":{
    cif:["b28015","b710","b730","d410","d450"],
    escalas:["VISA-G","NPRS","Global Rating of Change"],
    atualizacao:"BJSM 2020 | CPG JOSPT 2022",
  },
  "impacto-femoroacetabular":{
    cif:["b28015","b710","b715","b730","d410","d450","d455"],
    escalas:["iHOT-12 (International Hip Outcome Tool)","HOS (Hip Outcome Score)","NPRS"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2022",
  },
  coxartrose:{
    cif:["b28015","b710","b730","d410","d450","d455"],
    escalas:["HOOS (Hip disability and Osteoarthritis Outcome Score)","WOMAC","NPRS"],
    atualizacao:"OARSI 2023 | CPG JOSPT 2022",
  },
  "hernia-disco-lombar":{
    cif:["b28013","b710","b730","d410","d415","d450","d850"],
    escalas:["Oswestry Disability Index (ODI)","Roland Morris Disability Questionnaire","NPRS"],
    atualizacao:"CPG NICE 2023 | Cochrane Back 2022",
  },
  "estenose-lombar":{
    cif:["b28013","b710","b730","b770","d450","d455","d410"],
    escalas:["Swiss Spinal Stenosis Questionnaire","ODI","NPRS"],
    atualizacao:"CPG NICE 2023 | JOSPT 2022",
  },
  espondilolistese:{
    cif:["b28013","b710","b730","d410","d415","d450"],
    escalas:["ODI","NPRS","Fear Avoidance Beliefs Questionnaire"],
    atualizacao:"Spine J 2021 | CPG NICE 2023",
  },
  "hernia-disco-cervical":{
    cif:["b28010","b710","d445","d430"],
    escalas:["NDI (Neck Disability Index)","NPRS","DASH"],
    atualizacao:"CPG JOSPT 2023 | Cochrane Back 2022",
  },
  "radiculopatia-cervical":{
    cif:["b28010","b710","b730","d445","d430"],
    escalas:["NDI","NPRS","DASH"],
    atualizacao:"CPG JOSPT 2023",
  },
  "impacto-ombro":{
    cif:["b28014","b710","b715","b730","d445","d430"],
    escalas:["DASH","WORC","ASES","NPRS"],
    atualizacao:"CSAW Trial Lancet 2018 | CPG JOSPT 2022",
  },
  "manguito-rotador":{
    cif:["b28014","b710","b715","b730","d445","d430"],
    escalas:["DASH","WORC","ASES","NPRS","Oxford Shoulder Score"],
    atualizacao:"CSAW Trial Lancet 2018 | CPG JOSPT 2022",
  },
  "capsulite-adesiva":{
    cif:["b28014","b710","b715","d445","d430"],
    escalas:["DASH","Oxford Shoulder Score","Spadi (Shoulder Pain and Disability Index)","NPRS"],
    atualizacao:"CPG JOSPT 2022 | Cochrane Shoulder 2022",
  },
  "instabilidade-ombro":{
    cif:["b28014","b710","b715","b730","d445","d430"],
    escalas:["WOSI (Western Ontario Shoulder Instability Index)","DASH","NPRS"],
    atualizacao:"CPG JOSPT 2022 | BJSM 2021",
  },
  "epicondilite-lateral":{
    cif:["b28014","b710","b730","d445","d4401"],
    escalas:["PRTEE","DASH","NPRS"],
    atualizacao:"MINT Trial Lancet 2013 | BJSM 2021",
  },
  "epicondilite-medial":{
    cif:["b28014","b710","b730","d445","d4401"],
    escalas:["PRTEE","DASH","NPRS"],
    atualizacao:"BJSM 2021",
  },
  "tunel-carpo":{
    cif:["b28014","b710","b730","d445","d4401"],
    escalas:["Boston Carpal Tunnel Questionnaire (BCTQ)","DASH","NPRS"],
    atualizacao:"CPG JOSPT 2022 | Cochrane 2021",
  },
  "de-quervain":{
    cif:["b28014","b710","b730","d445","d4401"],
    escalas:["DASH","NPRS","Patient-Rated Wrist Evaluation"],
    atualizacao:"CPG JOSPT 2022",
  },
  "osteoartrite-mao":{
    cif:["b28014","b710","b730","d445","d4401"],
    escalas:["AUSCAN (Australian/Canadian Hand OA Index)","DASH","NPRS"],
    atualizacao:"OARSI 2023 | Cochrane 2022",
  },
  dtm:{
    cif:["b28010","b710","b730"],
    escalas:["Fonseca Anamnestic Index","RDC/TMD","NPRS"],
    atualizacao:"CPG JOSPT 2022 | Cochrane 2021",
  },
  escoliose:{
    cif:["b710","b730","b770","d410","d415"],
    escalas:["SRS-22 (Scoliosis Research Society)","Roland Morris","NPRS"],
    atualizacao:"Cochrane 2021 | SOSORT 2022",
  },
  hipercifose:{
    cif:["b710","b730","b770","d410","d415"],
    escalas:["NPRS","SRS-22"],
    atualizacao:"CPG JOSPT 2022",
  },
  canelite:{
    cif:["b28015","b710","b730","d450","d455"],
    escalas:["NPRS","FAAM"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2022",
  },
  "estiramento-isquiotibiais":{
    cif:["b28015","b710","b730","d410","d450","d455"],
    escalas:["NPRS","Limb Symmetry Index"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2022",
  },
  "distensao-gemeos":{
    cif:["b28015","b710","b730","d450"],
    escalas:["NPRS","FAAM"],
    atualizacao:"BJSM 2021",
  },
  pubalgia:{
    cif:["b28015","b710","b730","d410","d450","d455"],
    escalas:["NPRS","HAGOS (Copenhagen Hip and Groin Outcome Score)"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2022",
  },
  "trato-iliotibial":{
    cif:["b28015","b710","b730","d410","d450","d455"],
    escalas:["NPRS","KOOS","Lysholm"],
    atualizacao:"BJSM 2021",
  },
  condromalacia:{
    cif:["b28015","b710","b730","d410","d450","d455"],
    escalas:["AKPS","KOOS","NPRS"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2023",
  },
  "bursite-olecraniana":{
    cif:["b28014","b710","d445"],
    escalas:["DASH","NPRS"],
    atualizacao:"Cochrane 2021",
  },
  "dedo-gatilho":{
    cif:["b28014","b710","b730","d4401"],
    escalas:["DASH","NPRS","Patient-Rated Wrist Evaluation"],
    atualizacao:"CPG JOSPT 2022",
  },
  "desfiladeiro-toracico":{
    cif:["b28014","b710","b730","d445","d430"],
    escalas:["DASH","NPRS"],
    atualizacao:"CPG JOSPT 2022 | Cochrane 2021",
  },
  fibromialgia:{
    cif:["b280","b1265","b730","b740"],
    escalas:["Fibromyalgia Impact Questionnaire (FIQ)","WPI (Widespread Pain Index)","SSS (Symptom Severity Scale)","TSK-17"],
    atualizacao:"Cochrane 2022 | EULAR 2023",
  },
  "esporao-calcaneo":{
    cif:["b28015","b710","b770","d450"],
    escalas:["FAAM","NPRS","Foot Function Index"],
    atualizacao:"CPG JOSPT 2021",
  },
  "artrite-reumatoide":{
    cif:["b280","b710","b730","b740","d445","d450","d4401"],
    escalas:["HAQ (Health Assessment Questionnaire)","DAS28 (Disease Activity Score)","DASH"],
    atualizacao:"EULAR 2023 | Cochrane 2022",
  },
  "pos-artroplastia-joelho":{
    cif:["b28015","b710","b730","b770","d450","d455","d410"],
    escalas:["KOOS","WOMAC","Oxford Knee Score","NPRS"],
    atualizacao:"OARSI 2023 | CPG JOSPT 2022",
  },
  "pos-artroplastia-quadril":{
    cif:["b28015","b710","b730","d410","d450","d455"],
    escalas:["HOOS","WOMAC","Oxford Hip Score","NPRS"],
    atualizacao:"OARSI 2023 | CPG JOSPT 2022",
  },
  "fratura-colles":{
    cif:["b28014","b710","b730","d445","d4401"],
    escalas:["DASH","Patient-Rated Wrist Evaluation","NPRS"],
    atualizacao:"CPG JOSPT 2022 | Cochrane 2021",
  },
  "miosite-ossificante":{
    cif:["b28015","b710","b730"],
    escalas:["NPRS","DASH"],
    atualizacao:"Cochrane 2021",
  },
  "tendinopatia-biceps":{
    cif:["b28014","b710","b730","d445"],
    escalas:["DASH","WORC","NPRS"],
    atualizacao:"CPG JOSPT 2022 | BJSM 2021",
  },
  "subluxacao-patelar":{
    cif:["b28015","b710","b715","b730","d410","d450","d455"],
    escalas:["AKPS","KOOS","NPRS"],
    atualizacao:"BJSM 2021 | CPG JOSPT 2023",
  },
  metatarsalgia:{
    cif:["b28015","b710","b770","d450"],
    escalas:["FAAM","NPRS","Foot Function Index"],
    atualizacao:"CPG JOSPT 2021",
  },
  "neuroma-morton":{
    cif:["b28015","b710","b770","d450"],
    escalas:["FAAM","NPRS","VAS"],
    atualizacao:"CPG JOSPT 2021 | Cochrane 2022",
  },
};

// ── Knowledge Base (atualizada) ───────────────────────────────────────────────
export const KB = {
  lombalgia:{
    label:"Lombalgia",
    tests:[
      {name:"Lasègue (SLR)",desc:"Radiculopatia L4-S1. Sens. ~80%, Esp. ~40%.",how:"Paciente em DD. Elevar o membro passivamente com joelho estendido. Positivo: dor irradiada abaixo do joelho com ângulo < 60°. Cruzado (crossed SLR) tem especificidade ~90%.",video:"https://www.youtube.com/watch?v=rzndCc1HiUk"},
      {name:"Slump Test",desc:"Tensão neural lombossacra. Sens. ~84%, Esp. ~83%.",how:"Sentado, flexão lombar + extensão joelho + dorsiflexão. Positivo: sintomas reproduzidos e aliviados com extensão cervical. Superior ao SLR na lombalgia com irradiação.",video:"https://www.youtube.com/watch?v=_fMy6pEpRp8",videoStatus:"broken"},
      {name:"Teste de Schober",desc:"Mobilidade lombar — hipomobilidade em EA.",how:"Marcar L5 e 10 cm acima em bipedestação. Pedir flexão máxima. Normal: distância aumenta ≥ 5 cm. Modificado de Schober: 5 cm acima + 10 cm abaixo de L5.",video:"https://www.youtube.com/watch?v=iEOiAGoaxQM"},
      {name:"FABER / Patrick",desc:"Disfunção sacroilíaca vs coxofemoral.",how:"Tornozelo do lado testado sobre o joelho contralateral (posição '4'). Pressionar suavemente joelho ipsilateral. Positivo: dor na virilha = coxofemoral; dor posterior = SI.",video:"https://www.youtube.com/watch?v=gRvmXN4GSyo"},
      {name:"Gaenslen",desc:"Articulação sacroilíaca. Sens. ~53%, Esp. ~71%.",how:"Paciente na beira da maca. Uma perna em flexão máxima ao peito, outra em extensão pendente. Estresse simultâneo em direções opostas. Positivo: dor SI ipsilateral.",video:"https://www.youtube.com/watch?v=eLnSdiUZCqY"},
      {name:"Teste de Waddell",desc:"Fatores não-orgânicos / psicossociais (yellow flags).",how:"5 sinais: (1) sensibilidade superficial difusa, (2) dor com simulação de compressão axial, (3) melhora com distração, (4) distribuição regional não-anatômica, (5) reação exagerada. ≥3 positivos = investigar fatores psicossociais.",video:"https://www.youtube.com/watch?v=WOhfYdcj8Jk"},
    ],
    redFlags:["Déficit neurológico progressivo / paresia","Síndrome da cauda equina (bexiga/reto)","Suspeita de fratura osteoporótica ou trauma","Neoplasia conhecida / perda de peso inexplicada","Febre + dor noturna intensa (infecção)","Perda de controle esfincteriano","Dor que piora em repouso e à noite","Imunossuprimido / uso de corticoide crônico"],
    goldStandard:"Exercício terapêutico ativo (McKenzie, CFT – Cognitive Functional Therapy, estabilização segmentar). PNE (Pain Neuroscience Education) reduz catastrofização e retorno ao trabalho. Terapia manual como adjuvante de curto prazo. Evitar repouso e medicalização excessiva. (Cochrane 2021 – Evidência A). Não indicar imagem em < 6 sem sem red flags (CPG NICE 2023).",
    yellowFlags:["Catastrofização (Pain Catastrophizing Scale)","Cinesiofobia (TSK-17)","Baixa autoeficácia","Insatisfação e conflitos no trabalho","Depressão / ansiedade comórbida","Expectativa de não recuperação","Comportamento de doença / evitação"],
    escalas:EVIDENCE.lombalgia.escalas,
  },
  cervicalgia:{
    label:"Cervicalgia",
    tests:[
      {name:"Spurling (Foraminal Compression)",desc:"Radiculopatia cervical. Sens. ~50%, Esp. ~86%.",how:"Rotacionar + inclinar a cabeça para o lado sintomático + compressão axial suave. Positivo: irradiação para o MS ipsilateral. Alta especificidade, usar para confirmar.",video:"https://www.youtube.com/watch?v=GMzS3VbScfc",videoStatus:"broken"},
      {name:"Distração Cervical",desc:"Alívio da compressão foraminal. Sens. ~44%, Esp. ~90%.",how:"Tracionar levemente a cabeça em posição neutra (aprox. 5–7 kg). Positivo: alívio da dor ou da irradiação. Complementar ao Spurling.",video:"https://www.youtube.com/watch?v=uLdzgd5snmw"},
      {name:"Flexion-Rotation Test (FRT)",desc:"Disfunção C1-C2 / cefaleia cervicogênica. Sens. ~91%, Esp. ~90%.",how:"Paciente em DD, flexão cervical máxima + rotação passiva bilateral. Normal ≥ 44°. Diferença > 10° entre lados = hipomobilidade C1-C2.",video:"https://www.youtube.com/watch?v=RxLJHJG8KbQ",videoStatus:"broken"},
      {name:"ULTT 1 – Mediano",desc:"Tensão neural do nervo mediano.",how:"Depressão escapular → abdução 90° → supinação → extensão cotovelo → extensão punho/dedos → inclinação cervical contralateral. Positivo: sintomas reproduzidos, aliviados com inclinação ipsilateral.",video:"https://www.youtube.com/watch?v=rir6x6Iiqc4"},
      {name:"ULTT 2a – Radial",desc:"Tensão neural do nervo radial.",how:"Depressão escapular → abdução 10° → RI ombro + pronação → flexão punho/dedos. Positivo: sintomas em território radial.",video:"https://www.youtube.com/watch?v=rir6x6Iiqc4"},
      {name:"Teste de Compressão Axial Cervical",desc:"Lesão discal ou foraminal.",how:"Aplicar pressão axial suave no vertex com a cabeça em posição neutra. Positivo: reprodução de dor cervical local ou irradiada.",video:"https://www.youtube.com/watch?v=3ZSNdv0o0yk"},
    ],
    redFlags:["Mielopatia (Babinski +, hiperreflexia, marcha atáxica)","Fratura instável / trauma de alta energia","Suspeita de dissecção de artéria vertebral (5D + 3N)","Tumor cervical / mieloma","Infecção (espondilodiscite)","Síndrome de Horner associada","Disfagia / disfonesia progressiva"],
    goldStandard:"Manipulação/mobilização C1-C2 para cefaleia cervicogênica (NNT=2, JOSPT 2023). Exercício de controle motor profundo (longo do pescoço + escalenos) para cervicalgia crônica. ULTT neurogliding para radiculopatia cervical. Combinação manual + exercício superior a cada um isolado (CPG JOSPT 2023 – Evidência A).",
    yellowFlags:["Dor crônica > 3 meses","Cefaleia cervicogênica associada","Tontura cervicogênica","Trabalho com computador prolongado","Trauma prévio de alta energia (whiplash)"],
    escalas:EVIDENCE.cervicalgia.escalas,
  },
  gonalgia:{
    label:"Joelho",
    tests:[
      {name:"Lachman",desc:"Ruptura do LCA. Sens. 85%, Esp. 94% (melhor que gaveta anterior).",how:"Joelho 20–30° de flexão em DD. Mão proximal fixa o fêmur, mão distal translada tíbia anteriormente. Positivo: translação > 3 mm sem endpoint firme (graduação 1+/2+/3+).",video:"https://www.youtube.com/watch?v=CSP3QWhlBDo",videoStatus:"broken"},
      {name:"Pivot Shift",desc:"LCA – Instabilidade rotacional. Esp. ~98% (confirmatório).",how:"Valgo + RI sobre o joelho estendido enquanto flexiona. Positivo: ressalto articular entre 20–40° (redução da subluxação). Mais específico que Lachman.",video:"https://www.youtube.com/watch?v=45uxqoSWC-s"},
      {name:"McMurray",desc:"Lesão meniscal medial e lateral.",how:"Flex/ext do joelho + RI (menisco lateral) e RE (menisco medial). Positivo: clunk palpável + dor na linha articular. Esp. ~98%; sens. ~53%.",video:"https://www.youtube.com/watch?v=PEdzdL3cniI",videoStatus:"broken"},
      {name:"Thessaly 20°",desc:"Lesão meniscal – mais sensível. Sens. ~94%, Esp. ~96%.",how:"Paciente em monopé com 20° de flexão, mãos do examinador. Rotação do corpo 3x interna/externa. Positivo: dor ou desconforto na linha articular medial ou lateral.",video:"https://www.youtube.com/watch?v=ceBtpDXWErU"},
      {name:"Valgus/Varus Stress",desc:"LCM (valgo) / LCL (varo).",how:"A 0° (integridade cápsula) e a 30° de flexão (LCM/LCL isolado). Abertura articular > 3 mm comparado ao contralateral = positivo. Grau I < 5 mm; Grau II 5–10 mm; Grau III > 10 mm.",video:"https://www.youtube.com/watch?v=GSFbttpxCuQ"},
      {name:"Clarke / Patelofemoral",desc:"Síndrome patelofemoral.",how:"Pressionar a patela superiormente/inferiormente enquanto o paciente contrai o quadríceps ativamente. Positivo: dor retropatelar. Baixa especificidade – usar em contexto clínico.",video:"https://www.youtube.com/watch?v=zu2Vyvnp43c"},
      {name:"Dial Test",desc:"Lesão do canto posterolateral (CPL).",how:"Decúbito ventral. RI comparativa a 30° e 90° de flexão. Diferença > 10° a 30° isolado = CPL; diferença > 10° a 30° e 90° = LCP + CPL.",video:"https://www.youtube.com/watch?v=Zyzg-5xUSNY"},
    ],
    redFlags:["Hemartrose aguda pós-trauma (suspeitar LCA/fratura)","Bloqueio mecânico do joelho (corpo livre/menisco deslocado)","Fratura de plateau tibial / fêmur distal","Luxação patelar irredutível","Suspeita de neoplasia óssea","Síndrome compartimental","Joelho séptico (dor + febre + derrame)"],
    goldStandard:"Menisco degenerativo: exercício = cirurgia (ESCAPE trial, NEJM 2018 – Evidência A). LCA: protocolo MOON neuromuscular, não operar sem reabilitação prévia. Patelofemoral: glúteo médio + VMO + controle de alinhamento (Evidência A). OA joelho: exercício aeróbio + fortalecimento (OARSI 2023). Evitar injeções repetidas de corticoide em OA (degeneração cartilagem).",
    yellowFlags:["Medo de re-lesão (ACL-RSI < 56)","Baixa autoeficácia de movimento","Sedentarismo prévio","Sobrepeso/obesidade (IMC > 30)"],
    escalas:EVIDENCE.gonalgia.escalas,
  },
  ombralgia:{
    label:"Ombro",
    tests:[
      {name:"Neer",desc:"Impacto subacromial. Sens. ~72%, Esp. ~66%.",how:"Estabilizar escápula com mão proximal, elevar passivamente em flexão com RI máxima ('encher lata'). Positivo: dor subacromial antes de 180°.",video:"https://www.youtube.com/watch?v=xFRpE6gS2V0",videoStatus:"broken"},
      {name:"Hawkins-Kennedy",desc:"Impacto subacromial – mais sensível. Sens. ~79%, Esp. ~59%.",how:"Flexão 90°, cotovelo 90°. Rotação interna passiva forçada. Positivo: dor subacromial. Mais sensível que Neer.",video:"https://www.youtube.com/watch?v=8jqvf9dP5f8",videoStatus:"broken"},
      {name:"Empty Can / Jobe",desc:"Supraespinal. Sens. ~69%, Esp. ~66%.",how:"Abdução 90° no plano da escápula (espinha da escápula), RI máxima (polegar para baixo = 'lata vazia'). Resistência manual inferior. Positivo: fraqueza ou dor.",video:"https://www.youtube.com/watch?v=5BjDQ-jcBek"},
      {name:"Full Can",desc:"Supraespinal (menos doloroso que Empty Can). Esp. superior.",how:"Mesmo que Empty Can mas com RE (polegar para cima = 'lata cheia'). Melhor tolerado e mais específico para rotura.",video:"https://www.youtube.com/watch?v=SGEIKmiP09s"},
      {name:"O'Brien (SLAP)",desc:"Labrum superior (SLAP). Sens. ~47%, Esp. ~55%.",how:"Flexão 90°, adução 15°, RI máxima (cotovelo estendido). Resistência axial. Repetir em supinação. Positivo: dor profunda ou clique que MELHORA na supinação.",video:"https://www.youtube.com/watch?v=v_EL9XqTJQQ"},
      {name:"Apreensão Anterior + Relocação",desc:"Instabilidade glenoumeral anterior.",how:"Abdução 90° + RE progressiva. Positivo: apreensão (não necessariamente dor). Relocação (pressão posterior na cabeça umeral) = alívio da apreensão. Esp. ~99% para instabilidade.",video:"https://www.youtube.com/watch?v=qKqJRrms4u8"},
      {name:"Gerber Lift-off",desc:"Subescapular.",how:"Mão nas costas (RI ombro). Levantar a mão das costas contra resistência. Positivo: incapacidade ou fraqueza.",video:"https://www.youtube.com/watch?v=t9dSDVRbjn0"},
    ],
    redFlags:["Fratura de úmero / clavícula / escápula","Luxação glenoumeral irredutível","Ruptura completa do manguito em atleta jovem < 40 anos","Tumor de Pancoast (dor ombro + Síndrome de Horner)","Infecção glenoumeral","Paresia do nervo axilar / espinal"],
    goldStandard:"Impacto subacromial sem ruptura: fortalecimento manguito + escapular SUPERIOR à cirurgia (CSAW trial Lancet 2018 – Evidência A). Ruptura parcial: conservador inicialmente 3–6 meses. Ruptura completa sintomática em < 65 anos: discussão com ortopedia. Ombro congelado: mobilização passiva progressiva + corticoide intra-articular de curto prazo (CPG JOSPT 2022).",
    yellowFlags:["Trabalho com MS elevado (overhead)","Esportista de arremesso / overhead","Dor noturna persistente (sugere ruptura)","Imobilização prolongada prévia"],
    escalas:EVIDENCE.ombralgia.escalas,
  },
  tornozelo:{
    label:"Tornozelo / Pé",
    tests:[
      {name:"Anterior Drawer",desc:"LTFA (ligamento talofibular anterior) – mais lesado. Sens. ~71%, Esp. ~33%.",how:"Segurar o calcanhar, tornozelo em 10–20° de plantarflexão. Transladar o pé anteriormente com mão plana. Comparar bilateralmente. Translação > 5 mm ou > 3 mm assimétrica = positivo.",video:"https://www.youtube.com/watch?v=vAcBEYZKcto"},
      {name:"Talar Tilt",desc:"Ligamento calcaneofibular (LCF). Sens. ~50%, Esp. ~88%.",how:"Inversão forçada passiva do pé com tornozelo em posição neutra. Comparar lado a lado. Assimetria > 5–10° = positivo. Alta especificidade.",video:"https://www.youtube.com/watch?v=UHNbm6Z3XK4"},
      {name:"Ottawa Ankle Rules",desc:"Indicação de radiografia. Sens. ~96–100%.",how:"RX indicado se: (1) dor na zona da ponta do maléolo lateral OU medial, OU (2) incapacidade de apoiar peso e dar 4 passos. Regras do pé: dor em base do 5º metatarso ou navicular.",video:"https://www.youtube.com/watch?v=rBL1r0C4a9g",videoStatus:"broken"},
      {name:"Windlass Test",desc:"Fasciíte plantar. Sens. ~32%, Esp. ~100%.",how:"Dorsiflexão passiva dos dedos (especialmente hálux) com paciente em pé e apoio. Positivo: reprodução de dor na inserção da fáscia plantar no calcâneo. Alta especificidade.",video:"https://www.youtube.com/watch?v=fg0PtnoAzSs"},
      {name:"Thompson (Simmonds)",desc:"Ruptura do tendão de Aquiles. Sens. ~96%, Esp. ~93%.",how:"Paciente em DV com pé fora da maca ou ajoelhado. Apertar a panturrilha no terço médio. Normal: plantarflexão passiva do pé. Positivo: ausência de movimento (gap palpável).",video:"https://www.youtube.com/watch?v=z-7cJ7LpCqY"},
      {name:"CAIT – Cumberland Ankle Instability Tool",desc:"Instabilidade crônica do tornozelo (ICT). Pontuação ≤ 27 = ICT.",how:"Questionário de 9 itens que avalia sensação de instabilidade, torções e confiança em atividades. Preencher com o paciente. Score máximo = 30.",video:""},
    ],
    redFlags:["Fratura (Ottawa Rules positivo → RX imediato)","Ruptura do tendão de Aquiles (Thompson positivo)","Síndrome compartimental (dor desproporcional + parestesia)","Luxação talar ou peritalar","Fratura de stress do navicular / base 5º MT","Neoplasia óssea / osteomielite"],
    goldStandard:"Entorse lateral Grau I-II: protocolo PEACE & LOVE (2019) – carga precoce com suporte conforme tolerância, SEM imobilização rígida. Fortalecimento fibular + treino proprioceptivo reduz recorrência em 46% (CPG JOSPT 2021 – Evidência A). Fasciíte plantar: alongamento específico da fáscia (Windlass stretching) + taloneiras + excêntrico do gastrocnêmio (Evidência A, Cochrane 2022). Evitar repouso prolongado.",
    yellowFlags:["Entorses de repetição (> 2 episódios)","Hipermobilidade generalizada (Beighton ≥ 4)","Instabilidade crônica percebida","Calçado inadequado para a atividade"],
    escalas:EVIDENCE.tornozelo.escalas,
  },
  cotovelo:{
    label:"Cotovelo",
    tests:[
      {name:"Teste de Mills",desc:"Tendinopatia lateral dos extensores (epicondilite). Sens. ~53%.",how:"Cotovelo estendido, pronação do antebraço + flexão passiva máxima de punho. Positivo: dor no epicôndilo lateral.",video:"https://www.youtube.com/watch?v=kJmQKO7YDLA",videoStatus:"broken"},
      {name:"Teste de Cozen",desc:"Tendinopatia lateral – alta sensibilidade. Sens. ~84%.",how:"Palpação no epicôndilo lateral + extensão ativa de punho contra resistência manual com cotovelo fixo. Positivo: dor aguda no epicôndilo lateral.",video:"https://www.youtube.com/watch?v=kJmQKO7YDLA",videoStatus:"broken"},
      {name:"Teste de Golfer (Medial)",desc:"Tendinopatia medial dos flexores.",how:"Cotovelo estendido, supinação de antebraço + extensão passiva de punho. Positivo: dor no epicôndilo medial.",video:"https://www.youtube.com/watch?v=uGabYJyKsBw"},
      {name:"Valgus Stress Test",desc:"Ligamento colateral ulnar (LCU). Sens. ~65%, Esp. ~60%.",how:"Cotovelo em 20–30° de flexão. Aplicar força em valgo. Positivo: dor medial ou sensação de abertura/frouxidão.",video:"https://www.youtube.com/watch?v=3xF9_5fbJ8A"},
      {name:"Moving Valgus Stress",desc:"LCU – atletas arremessadores. Sens. ~100%, Esp. ~75%.",how:"Ombro abduzido 90°, cotovelo em flexão máxima. Valgo constante enquanto estende o cotovelo rapidamente. Positivo: dor medial entre 70–120° ('shear angle').",video:"https://www.youtube.com/watch?v=JIU_kv5VoQk"},
      {name:"Milking Maneuver",desc:"Instabilidade posteromedial / LCU.",how:"Paciente traciona o próprio polegar com cotovelo flexionado > 90° e ombro abduzido (simula arremesso). Positivo: instabilidade ou dor medial.",video:"https://www.youtube.com/watch?v=SwigwaZxBXE"},
      {name:"Lateral Pivot Shift (Cotovelo)",desc:"Instabilidade rotatória lateral (IRL).",how:"Paciente em DD, MS elevado. Supinação + valgo + compressão axial enquanto flexiona o cotovelo. Positivo: subluxação/ressalto da cabeça do rádio.",video:""},
      {name:"Elbow Flexion Test (Nervo Ulnar)",desc:"Síndrome do canal cubital. Sens. ~75%, Esp. ~99%.",how:"Flexão máxima do cotovelo + extensão do punho mantidos por 1–3 minutos. Positivo: parestesia nos dedos 4º e 5º e/ou face ulnar da mão.",video:"https://www.youtube.com/watch?v=mF3bUpeQfzs"},
    ],
    redFlags:["Fratura de olécrano / cabeça do rádio (Ottawa Elbow Rules)","Luxação de cotovelo","Lesão vascular / síndrome compartimental do antebraço","Paralisia nervosa completa (radial / ulnar / mediano)","Tumor ósseo / exostose","Artrite séptica"],
    goldStandard:"Tendinopatia lateral: exercício isométrico (analgesia imediata) → excêntrico → carga progressiva. Isométrico SUPERIOR a AINE e placebo a curto prazo (BJSM 2021 – Evidência A). Evitar corticoide a longo prazo: recidiva > 72% em 52 semanas (MINT trial, Lancet 2013). Ondas de choque radiais como adjuvante quando exercício falha (Cochrane 2019). Instabilidade LCU: cirurgia em atletas de alta performance; conservador em sedentários com fortalecimento de flexores de punho.",
    yellowFlags:["Atividade ocupacional repetitiva (pinça, digitação, parafusar)","Esportista de raquete / arremessador","Baixa adesão ao repouso relativo","Uso excessivo de mouse/teclado"],
    escalas:EVIDENCE.cotovelo.escalas,
  },
  // ── Top 50 patologias ortopédicas ────────────────────────────────────
  "fascite-plantar":{
    label:"Fascite Plantar",
    redFlags:["Dor na face medial do calcâneo aos primeiros passos (dor matinal)","Ausência de melhora após 6 meses de conservador","Parestesia / queimação (suspeitar de neuroma)","Edema difuso (suspeitar de fratura por estresse)"],
    goldStandard:"Alongamento específico da fáscia (Windlass) + excêntrico de Aquiles. Exercício resistido de flexores plantares. Evitar corticoide local (> 3 infiltrações aumenta risco de ruptura da fáscia) (CPG JOSPT 2021 – Evidência A). Palmilha / órtese noturna como adjuvante.",
    escalas:EVIDENCE["fascite-plantar"].escalas,
  },
  "tendinopatia-aquiles":{
    label:"Tendinopatia de Aquiles",
    tests:[
      {name:"Teste de Thompson (Compressão da Panturrilha)",desc:"Ruptura do tendão de Aquiles. Sens. ~96%, Esp. ~93%.",how:"Paciente em DV, pés para fora da maca. Comprimir a panturrilha (porção mais larga). Positivo: ausência de flexão plantar passiva. Alta acurácia para ruptura completa.",video:"https://www.youtube.com/watch?v=4kyEFpKWN50",videoStatus:"broken"},
      {name:"Matles Test",desc:"Ruptura do tendão de Aquiles. Sens. ~88%, Esp. ~85%.",how:"Paciente em DV, joelhos fletidos 90°. Observar o posicionamento do pé. Normal: leve flexão plantar. Positivo: pé neutro ou em dorsiflexão (queda do pé) = ruptura.",video:"https://www.youtube.com/watch?v=rcMJgW6mOcY",videoStatus:"broken"},
      {name:"Royal London Hospital Test",desc:"Tendinopatia de Aquiles. Sens. ~78%, Esp. ~90%.",how:"Palpação ao longo do tendão com o paciente em DV e pé pendente. Positivo: dor à palpação focal 2-6 cm proximal à inserção calcânea. Associar a espessamento fusiforme (Arc Sign).",video:""},
      {name:"Arc Sign",desc:"Tendinopatia de Aquiles com espessamento fusiforme.",how:"Observar o tendão em posição neutra e com dorsiflexão/flexão plantar ativa. Positivo: abaulamento fusiforme visível/palpável que se desloca com o movimento do tornozelo.",video:""},
      {name:"Algometria de Pressão (PPT)",desc:"Limiar de dor à pressão no tendão.",how:"Aplicar pressão crescente com algômetro (1 cm²) a 2 cm proximal ao calcâneo. Comparar com o lado contralateral. Diferença > 30 kPa = positivo para tendinopatia.",video:""},
    ],
    redFlags:["Ruptura aguda do tendão (Thompson +)","Tendão com nódulo fixo + dor noturna (suspeitar de xantoma / rotura)","Febre + calor + rubor local (suspeitar de tendinite séptica)","Dor bilateral + artrite (suspeitar de espondiloartropatia)"],
    goldStandard:"Carga excêntrica (protocolo Alfredson / Silbernagel) – Evidência A. Isométrico para analgesia imediata. Evitar repouso absoluto. Correção de fatores de risco (sobrecarga de treino, encurtamento de gêmeos) (BJSM 2020 – CPG JOSPT 2021).",
    escalas:EVIDENCE["tendinopatia-aquiles"].escalas,
  },
  "entorse-tornozelo":{
    label:"Entorse de Tornozelo",
    redFlags:["Fratura maleolar (Ottawa Ankle Rules)","Instabilidade crônica (> 6 meses)","Lesão sindesmática (entorse alta)","Síndrome compartimental do pé"],
    goldStandard:"PEACE & LOVE (proteção, elevação, evitar AINEs, carga precoce). Propriocepção + fortalecimento (Cochrane 2021 – Evidência A). Órtese funcional e treino neuromuscular previnem recorrência (CPG JOSPT 2021). Evitar imobilização prolongada.",
    escalas:EVIDENCE["entorse-tornozelo"].escalas,
  },
  "sindrome-patelo femoral":{
    label:"Síndrome da Dor Patelofemoral",
    redFlags:["Derrame articular significativo (descartar lesão condral)","Instabilidade patelar franca (subluxação/luxação)","Dor óssea noturna (tumor)","Idade < 16 anos + dor patelar (suspeitar de Sinding-Larsen / Osgood-Schlatter)"],
    goldStandard:"Fortalecimento proximal (glúteo médio + abdutores) + VMO. Controle de alinhamento patelar com banda neuromotora. Correção de valgo dinâmico. Evitar cirurgia antes de 6 meses de conservador (CPG JOSPT 2023 – Evidência A).",
    escalas:EVIDENCE["sindrome-patelo femoral"].escalas,
  },
  "tendinopatia-patelar":{
    label:"Tendinopatia Patelar",
    redFlags:["Dor súbita + incapacidade de estender joelho (ruptura)","Derrame articular + sinal da tecla (descartar fratura de patela)","Febre + calor local (infecção)"],
    goldStandard:"Exercício excêntrico em declive (protocolo Purdam). Isométrico para analgesia. Progressão para saltos pliométricos. Evitar corticoide peritendíneo (risco de ruptura) (BJSM 2021 – CPG JOSPT 2023).",
    escalas:EVIDENCE["tendinopatia-patelar"].escalas,
  },
  lca:{
    label:"Lesão do LCA",
    redFlags:["Hemartrose aguda pós-trauma","Fratura-avulsão da espinha tibial","Síndrome compartimental aguda","Lesão combinada ligamentar + meniscal (LCA + LCM + menisco)"],
    goldStandard:"Reabilitação pré-operatória (protocolo pré-hab) essencial antes de LCA. Programa neuromuscular pós-reconstrução reduz re-lesão em 50% (MOON Protocol 2022 – Evidência A). Critério de RTS (Return to Sport): simetria ≥ 90% em força e hop tests + ACL-RSI ≥ 56.",
    escalas:EVIDENCE.lca.escalas,
  },
  "lesao-meniscal":{
    label:"Lesão Meniscal",
    redFlags:["Bloqueio mecânico do joelho (corpo livre)","Joelho cedendo (instabilidade associada a LCA)","Derrame de repetição + dor à hiperflexão","Suspeita de lesão de menisco em cesto (bucket-handle)"],
    goldStandard:"Menisco degenerativo: exercício = cirurgia (ESCAPE trial NEJM 2018 – Evidência A). Meniscectomia parcial indicada se bloqueio mecânico ou falha de conservador > 3 meses. Sutura meniscal em pacientes jovens com lesão redutível.",
    escalas:EVIDENCE["lesao-meniscal"].escalas,
  },
  "artrose-joelho":{
    label:"Osteoartrite de Joelho",
    redFlags:["Dor noturna intensa / em repouso (suspeitar de necrose avascular)","Derrame quente + febre (artrite séptica)","Deformidade progressiva (varo/valgo acentuado)","Perda rápida de espaço articular (< 6 meses)"],
    goldStandard:"Exercício aeróbio + fortalecimento é padrão-ouro (OARSI 2023 – Evidência A). Controle de peso (IMC < 27) reduz progressão. Evitar artroscopia em OA isolado (NEJM 2018). Optar por prótese quando falha do conservador.",
    escalas:EVIDENCE["artrose-joelho"].escalas,
  },
  "tendinopatia-gluteo":{
    label:"Tendinopatia de Glúteo / Bursite Trocantérica",
    redFlags:["Dor intensa noturna que acorda paciente","Claudicação importante","Atrofia glútea significativa","Queda recente (suspeitar de fratura de fêmur proximal)"],
    goldStandard:"Exercício excêntrico de glúteo médio + glúteo máximo. Isométrico lateral em decúbito. Evitar repouso e corticoide local em excesso. Reabilitação progressiva (CPG JOSPT 2022 – Evidência A).",
    escalas:EVIDENCE["tendinopatia-gluteo"].escalas,
  },
  "impacto-femoroacetabular":{
    label:"Impacto Femoroacetabular",
    tests:[
      {name:"Teste FADIR (Flexão-Adução-Rotação Interna)",desc:"Impacto femoroacetabular tipo Pincer/CAM. Sens. ~96%, Esp. ~92%.",how:"Paciente em DD. Flexão 90° + adução + rotação interna forçada do quadril. Positivo: dor profunda na virilha ou na região anterior do quadril. Altamente sensível.",video:"https://www.youtube.com/watch?v=6vL5F78N6lo",videoStatus:"broken"},
      {name:"Teste FABER / Patrick",desc:"Diferenciação intra-articular vs SI. Sens. ~82%, Esp. ~76%.",how:"Paciente em DD. Tornozelo do lado testado sobre o joelho contralateral (posição '4'). Pressionar joelho ipsilateral. Positivo: dor na virilha = quadril; dor posterior = SI.",video:"https://www.youtube.com/watch?v=gRvmXN4GSyo"},
      {name:"Teste de Stinchfield (Resistido)",desc:"Patologia intra-articular do quadril. Sens. ~88% para impacto.",how:"Paciente em DD, quadril em flexão 45°. Aplicar resistência manual contra flexão ativa do quadril. Positivo: dor na virilha ou região anterior do quadril.",video:"https://www.youtube.com/watch?v=mD2yd4q0LNs",videoStatus:"broken"},
      {name:"Teste de Scotty Dog / DEXTRUM",desc:"Avaliação de impacto CAM. Sens. ~82%.",how:"Paciente em DD. Rotacionar o quadril neutro 15-20° interna e externamente com o quadril neutro. Positivo: sensação de ressalto ou impacto doloroso.",video:""},
      {name:"Foveal Distraction Test",desc:"Lesão labral / impacto.",how:"Paciente em DD, quadril em 30° flexão + 10° adução. Distração axial suave (tração longitudinal). Positivo: alívio da dor intra-articular = lesão labral/impacto.",video:""},
    ],
    redFlags:["Dor súbita + impotência funcional (suspeitar de lesão labral aguda)","Atrofia glútea rápida","Sintomas bilaterais + rigidez matinal (espondiloartropatia)"],
    goldStandard:"Fortalecimento de glúteo + core + controle rotacional. Evitar cirurgia antes de 6 meses de reabilitação. Artroscopia de quadril para lesão labral refratária (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE["impacto-femoroacetabular"].escalas,
  },
  coxartrose:{
    label:"Artrose de Quadril",
    tests:[
      {name:"Teste de Thomas (Flexo-Contratura)",desc:"Contratura em flexão do quadril. Específico para rigidez por OA.",how:"Paciente em DD, levar ambos os joelhos ao peito. Soltar a perna testada. Positivo: coxa não toca a maca (ângulo > 0° de flexão residual). Pode ser difícil em OA avançada.",video:"https://www.youtube.com/watch?v=z8_pY73CGL8",videoStatus:"broken"},
      {name:"Teste de Trendelenburg / Bascinamento Pélvico",desc:"Insuficiência de abdutores (glúteo médio) na OA. Sens. ~67%.",how:"Paciente em apoio unipodal do lado não testado. Observar inclinação pélvica contralateral. Positivo: queda da pelve para o lado oposto = insuficiência abdutora.",video:"https://www.youtube.com/watch?v=BM4CXIiRrhk",videoStatus:"broken"},
      {name:"Teste FABER / Patrick",desc:"Intra-articular vs SI. Sens. ~78%, Esp. ~92% para OA.",how:"Posição '4'. Positivo: dor na virilha restringe o movimento de abdução/externa. OA avançada apresenta restrição capsular global.",video:"https://www.youtube.com/watch?v=gRvmXN4GSyo"},
      {name:"Log Roll Test (Rotação Passiva)",desc:"Irritação intra-articular. Alta especificidade.",how:"Paciente em DD, perna relaxada. Rotacionar passivamente interna e externamente o quadril. Positivo: dor ou restrição de amplitude. OA apresenta restrição de RI precoce.",video:""},
      {name:"Teste de Stinchfield (Flexão Resistida)",desc:"Sinal de irritação intra-articular.",how:"Flexão ativa de quadril contra resistência manual com joelho estendido. Positivo: dor na virilha ou região anterior do quadril.",video:"https://www.youtube.com/watch?v=mD2yd4q0LNs",videoStatus:"broken"},
    ],
    redFlags:["Perda rápida de espaço articular","Dor à noite / em repouso","Claudicação progressiva","Desabamento da cabeça femoral (necrose avascular)"],
    goldStandard:"Fortalecimento de abdutores + extensores de quadril. Hidroterapia e ciclismo de baixa resistência. Controle de peso. Prótese total de quadril quando falha do conservador (OARSI 2023 – Evidência A).",
    escalas:EVIDENCE.coxartrose.escalas,
  },
  "hernia-disco-lombar":{
    label:"Hérnia de Disco Lombar",
    redFlags:["Déficit neurológico progressivo / paresia","Síndrome da cauda equina (bexiga/reto)","Perda de controle esfincteriano","Anestesia em sela","Piora progressiva apesar de tratamento"],
    goldStandard:"Fortalecimento de core + estabilização segmentar. Terapia manual + PNE. Indicar cirurgia (microdiscectomia) se déficit neurológico progressivo ou falha do conservador > 6 semanas (Cochrane 2022 – Evidência A).",
    escalas:EVIDENCE["hernia-disco-lombar"].escalas,
  },
  "estenose-lombar":{
    label:"Estenose do Canal Lombar",
    tests:[
      {name:"Teste de Marcha (Walking Test)",desc:"Claudicação neurogênica vs vascular. Alta especificidade.",how:"Paciente caminha em superfície plana até o início dos sintomas. Registrar a distância. Positivo: dor/parestesia que piora com extensão lombar (caminhando ereto) e melhora ao sentar ou inclinar. Distância < 200m sugere estenose moderada-grave.",video:""},
      {name:"Teste de Extensão Lombar (Stork Test)",desc:"Estenose do canal lombar por estresse extensor. Sens. ~81%.",how:"Paciente em pé, estender a coluna lombar passivamente (ou em bipedestação estendida). Manter por 30s. Positivo: reprodução da dor/sintomas nas pernas (claudicação neurogênica).",video:"https://www.youtube.com/watch?v=K3v9v74DNoA",videoStatus:"broken"},
      {name:"Teste de Flexão Lombar (Alívio)",desc:"Diferenciação estenose vs outras lombalgias.",how:"Paciente senta e flexiona o tronco (ou senta-se inclinado). Positivo para estenose: alívio completo ou parcial dos sintomas em segundos (aumento do diâmetro do canal em flexão).",video:""},
      {name:"Teste de Schober Modificado",desc:"Mobilidade lombar — hipomobilidade associada.",how:"Marcar L5 e 10 cm acima + 5 cm abaixo em bipedestação. Pedir flexão máxima. Normal: distância aumenta ≥ 5 cm no segmento superior e ≥ 8 cm no inferior. Redução sugere rigidez segmentar.",video:"https://www.youtube.com/watch?v=iEOiAGoaxQM"},
      {name:"Teste de Ciclismo Estacionário",desc:"Diferenciação claudicação neurogênica vs vascular.",how:"Paciente pedala em bicicleta estacionária em posição ereta vs inclinada. Positivo para estenose: sintomas melhoram com flexão (inclinado). Se sintomas persistem em ambas posturas = suspeitar de causa vascular.",video:""},
    ],
    redFlags:["Claudicação neurogênica progressiva","Síndrome da cauda equina","Perda de força / atrofia de membros inferiores","Incontinência urinária / fecal"],
    goldStandard:"Fortalecimento de extensores de tronco + flexão lombar + bicicleta. PNE + terapia manual. Opções cirúrgicas (laminectomia) se falha de 6 meses de conservador ou déficit progressivo (CPG NICE 2023 – Evidência A).",
    escalas:EVIDENCE["estenose-lombar"].escalas,
  },
  espondilolistese:{
    label:"Espondilolistese",
    redFlags:["Déficit neurológico progressivo","Instabilidade segmentar (deslizamento > 50%)","Dor que piora com extensão lombar","Sinais de radiculopatia progressiva"],
    goldStandard:"Exercício de estabilização segmentar + controle motor. Evitar extensão lombar ativa. Cirurgia se instabilidade progressiva ou déficit neurológico (Spine J 2021 – Evidência A).",
    escalas:EVIDENCE.espondilolistese.escalas,
  },
  "hernia-disco-cervical":{
    label:"Hérnia de Disco Cervical",
    redFlags:["Mielopatia cervical (Babinski +, hiperreflexia, clônus)","Déficit motor progressivo","Síndrome de Horner","Paresia do nervo frênico (elevação do diafragma)"],
    goldStandard:"Fortalecimento de flexores profundos do pescoço + alongamento de escalenos. Tração cervical intermitente. ULTT neurogliding. Cirurgia (artrodese/discectomia) se déficit progressivo ou falha de 6-8 semanas (CPG JOSPT 2023 – Evidência B).",
    escalas:EVIDENCE["hernia-disco-cervical"].escalas,
  },
  "radiculopatia-cervical":{
    label:"Radiculopatia Cervical",
    redFlags:["Mielopatia associada","Perda de força progressiva","Atrofia muscular rápida","Dor refratária a tratamento"],
    goldStandard:"ULTT + neurogliding (Evidência A). Técnicas de mobilização neural. Exercício de controle motor profundo. Tração cervical de baixa carga. Cirurgia para compressão refratária (CPG JOSPT 2023).",
    escalas:EVIDENCE["radiculopatia-cervical"].escalas,
  },
  "impacto-ombro":{
    label:"Síndrome do Impacto do Ombro",
    redFlags:["Ruptura completa do manguito em paciente < 40 anos","Perda ativa e passiva de movimento (capsulite)","Síndrome de Pancoast (dor + Horner)","Tumor de úmero proximal"],
    goldStandard:"Fortalecimento de manguito + escapular (CSAW trial, Lancet 2018 – Evidência A). Exercício = cirurgia. Acromioplastia não é superior ao exercício. Corticoterapia intra-articular de curto prazo (≤ 3 injeções).",
    escalas:EVIDENCE["impacto-ombro"].escalas,
  },
  "manguito-rotador":{
    label:"Lesão do Manguito Rotador",
    redFlags:["Ruptura traumática aguda em jovem","Fraqueza significativa (MRC ≤ 3)","Pseudoparalisia do ombro (incapacidade de elevar)","Atrofia de fossa supraespinhal"],
    goldStandard:"Ruptura parcial: reforço concêntrico → excêntrico → retorno ao esporte. Ruptura total em < 65 anos: considerar reparo cirúrgico. Pós-operatório: protocolo progressivo (CPG JOSPT 2022 – Evidência A).",
    escalas:EVIDENCE["manguito-rotador"].escalas,
  },
  "capsulite-adesiva":{
    label:"Capsulite Adesiva (Ombro Congelado)",
    redFlags:["Sinais de tumor (dor noturna, perda de peso)","Luxação glenoumeral recente","Diabetes mal controlado (fator de mau prognóstico)","Imobilização prolongada"],
    goldStandard:"Mobilização passiva progressiva + corticoide intra-articular no estágio inicial (CPG JOSPT 2022 – Evidência A). Hidrodilatação como adjuvante. Manipulação sob anestesia em casos refratários. Reabilitação ≥ 6 meses.",
    escalas:EVIDENCE["capsulite-adesiva"].escalas,
  },
  "instabilidade-ombro":{
    label:"Instabilidade Anterior do Ombro",
    redFlags:["Luxação traumática em paciente < 25 anos (alta recidiva)","Lesão de Bankart + Hill-Sachs engaging","Luxação irredutível","Lesão neurovascular (nervo axilar)"],
    goldStandard:"Reabilitação de controle escapular + RI e RE excêntrica. Teste de apreensão/relocação. Se falha de 6 meses: cirurgia (Bankart) (CPG JOSPT 2022 – Evidência A).",
    escalas:EVIDENCE["instabilidade-ombro"].escalas,
  },
  "epicondilite-lateral":{
    label:"Epicondilite Lateral (Cotovelo de Tenista)",
    redFlags:["Perda de extensão ativa do cotovelo","Tumor / fratura de cabeça de rádio","Artrose úmero-ulnar avançada","Síndrome do túnel radial (compressão nervosa)"],
    goldStandard:"Isométrico de extensores de punho (0° extensão) → excêntrico. Corticoide: evitar (recidiva > 72%). Ondas de choque se refratário (BJSM 2021 – MINT trial Cochrane 2019 – Evidência A).",
    escalas:EVIDENCE["epicondilite-lateral"].escalas,
  },
  "epicondilite-medial":{
    label:"Epicondilite Medial (Cotovelo de Golfista)",
    redFlags:["Ulnar neurite associada (parestesia 4º-5º dedos)","Instabilidade em valgo / LCU","Fratura da epitróclea em jovens atletas"],
    goldStandard:"Isométrico de flexores de punho + pronadores. Fortalecimento excêntrico progressivo. Evitar sobrecarga em valgo. Cirurgia de liberação se refratário (BJSM 2021 – Evidência B).",
    escalas:EVIDENCE["epicondilite-medial"].escalas,
  },
  "tunel-carpo":{
    label:"Síndrome do Túnel do Carpo",
    tests:[
      {name:"Teste de Phalen (Flexão do Punho)",desc:"Compressão do mediano. Sens. ~68%, Esp. ~73%.",how:"Flexão máxima passiva bilateral dos punhos (dorsos das mãos se tocando) mantida por 60s. Positivo: parestesia nos primeiros 3-4 dedos. Aparece em média aos 20s.",video:"https://www.youtube.com/watch?v=Hn5vVNEPBrs",videoStatus:"broken"},
      {name:"Sinal de Tinel (Percussão do Mediano)",desc:"Sensibilidade neural. Sens. ~50%, Esp. ~77%.",how:"Percussão suave com dedo ou martelo reflexo sobre o túnel do carpo (entre os tendões palmar longo e flexor radial do carpo). Positivo: formigamento/distribuição do mediano.",video:"https://www.youtube.com/watch?v=JqZFoLL3_UM",videoStatus:"broken"},
      {name:"Teste de Durkan (Compressão do Carpo)",desc:"Compressão direta do túnel. Sens. ~89%, Esp. ~96% (mais sensível que Phalen).",how:"Aplicar pressão com os polegares diretamente sobre o túnel do carpo por 30s. Positivo: parestesia nos primeiros 3-4 dedos. Mais sensível que Phalen e Tinel.",video:"https://www.youtube.com/watch?v=g1zm_m3qKBk",videoStatus:"broken"},
      {name:"ULTT 1 – Mediano",desc:"Tensão neural do nervo mediano. Sens. ~75%.",how:"Depressão escapular → abdução 90° → supinação → extensão do cotovelo → extensão do punho/dedos → inclinação cervical contralateral. Positivo: sintomas no território mediano que aliviam com inclinação ipsilateral.",video:"https://www.youtube.com/watch?v=rir6x6Iiqc4"},
      {name:"Hand Elevation Test",desc:"Teste de isquemia neural. Alta especificidade.",how:"Paciente eleva ambos os braços acima da cabeça por 60s. Positivo: parestesia nos dedos inervados pelo mediano dentro de 60s. Teste complementar ao Phalen.",video:""},
    ],
    redFlags:["Atrofia tenar progressiva","Perda de sensibilidade permanente","Sinal de Tinel / Phalen negativos (repensar diagnóstico)","Sintomas proximais (sugerem radiculopatia cervical)"],
    goldStandard:"Órtese neutra noturna + exercícios de deslizamento tendíneo. Eletromiografia após 6 semanas se falha. Corticoterapia local como adjuvante de curto prazo. Liberação cirúrgica se atrofia ou falha de conservador (CPG JOSPT 2022 – Evidência A).",
    escalas:EVIDENCE["tunel-carpo"].escalas,
  },
  "de-quervain":{
    label:"Tenossinovite de De Quervain",
    tests:[
      {name:"Teste de Finkelstein",desc:"Tenossinovite do 1º compartimento dorsal. Sens. ~99%, Esp. ~88%.",how:"Paciente fecha o punho com o polegar dentro dos outros dedos. Examinador faz desvio ulnar passivo do punho rapidamente. Positivo: dor aguda na base do polegar (estilóide radial). Altamente sensível.",video:"https://www.youtube.com/watch?v=P2Wyv3k_mOc",videoStatus:"broken"},
      {name:"Eichoff Maneuver (Finkelstein Modificado)",desc:"De Quervain. Esp. ~88% (padrão ouro clínico).",how:"Paciente segura o polegar com os outros dedos (punho fechado). Examinador faz desvio ulnar passivo. Equivalente ao Finkelstein; alguns pacientes referem mais precisão.",video:"https://www.youtube.com/watch?v=Phy1I3gMA3s",videoStatus:"broken"},
      {name:"Teste de Brunelli",desc:"Descartar tendinopatia do flexor radial do carpo (FCR).",how:"Flexão ativa do punho contra resistência com polegar estendido. Positivo para De Quervain: DOR no 1º compartimento (não no FCR). Diferencia De Quervain de tendinite do FCR.",video:""},
      {name:"Teste de Compressão do 1º Compartimento Dorsal",desc:"Confirmação diagnóstica.",how:"Palpação ao longo do 1º compartimento dorsal (estilóide radial) com movimento ativo do polegar. Positivo: crepitação palpável ou dor ao deslizamento tendíneo.",video:""},
    ],
    redFlags:["Teste de Finkelstein negativo (repensar diagnóstico)","Sintomas bilaterais + artrite (espondiloartropatia)","Tumor palpável na tabaqueira anatômica"],
    goldStandard:"Órtese de polegar + repouso relativo. Exercício de deslizamento tendíneo. Corticoide local como adjuvante. Cirurgia de liberação se refratário > 6 meses (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE["de-quervain"].escalas,
  },
  "osteoartrite-mao":{
    label:"Osteoartrite de Mão / Rizartrose",
    redFlags:["Nódulos de Heberden/Bouchard agudamente inflamados","Derrame articular + rubor (descartar artrite microcristalina)","Deformidade progressiva em dorso de camelo (CMC)"],
    goldStandard:"Órtese CMC + exercícios de fortalecimento de oposição e pinça. Termoterapia (calor). Evitar sobrecarga de pinça. Cirurgia (artroplastia/artrodese) se refratário (OARSI 2023 – Evidência B).",
    escalas:EVIDENCE["osteoartrite-mao"].escalas,
  },
  dtm:{
    label:"Disfunção Temporomandibular (DTM)",
    redFlags:["Cefaleia matinal + desgaste dentário severo (bruxismo)","Limitação severa de abertura < 20mm","Sinais neurológicos (nevralgia do trigêmeo)","Luxação recidivante de ATM"],
    goldStandard:"Placa oclusal / goteira noturna para bruxismo. Mobilização ativa-assistida de ATM. Exercícios posturais (cervical + escapular). Terapia manual intraoral se dor muscular (CPG JOSPT 2022 – Evidência A).",
    escalas:EVIDENCE.dtm.escalas,
  },
  escoliose:{
    label:"Escoliose Idiopática",
    redFlags:["Progressão do ângulo de Cobb > 5°/ano","Dor noturna + febre (tumor medular)","Sinais neurológicos (hiperreflexia, Babinski)","Curva > 50° (disfunção respiratória)"],
    goldStandard:"Cobb < 25° em adolescente: exercícios específicos (SEAS, Schroth) (SOSORT 2022 – Evidência A). 25-45°: órtese TLSO. > 50° em adulto: artrodese vertebral. Acompanhamento semestral na fase de crescimento.",
    escalas:EVIDENCE.escoliose.escalas,
  },
  hipercifose:{
    label:"Hipercifose Torácica",
    redFlags:["Cifose rígida / angular (suspeitar de fratura ou Scheuermann)","Dor noturna + febre (tuberculose/osteomielite de coluna)","Sinais neurológicos + hipercifose progressiva","Perda de altura vertebral (fratura osteoporótica)"],
    goldStandard:"Extensão torácica ativa + fortalecimento de extensores de tronco. Mobilização articular de coluna. Exercício postural global. Controle de osteoporose em idosos. Órtese para Scheuermann em adolescentes (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE.hipercifose.escalas,
  },
  canelite:{
    label:"Canelite (Síndrome do Estresse Tibial)",
    redFlags:["Dor pontual com percussão (fratura por estresse)","Edema localizado + calor (fratura)","Dor bilateral + fatores de risco (osteoporose)"],
    goldStandard:"Controle de carga de treino (reduzir volume/intensidade). Exercício excêntrico de tibial anterior + sóleo. Correção de pisada / calçado adequado. Retorno progressivo (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE.canelite.escalas,
  },
  "estiramento-isquiotibiais":{
    label:"Estiramento de Isquiotibiais",
    redFlags:["Hematoma importante / gap muscular palpável (rotura grau III)","Dor à palpação de túber isquiático (suspeitar de avulsão)","Sintomas neurológicos (irradiação posterior)","Recidiva frequente (fragilidade cicatricial)"],
    goldStandard:"Fase aguda: protocolo PEACE & LOVE. Exercício excêntrico nórdico (PREVINE recidiva em 50% – BJSM 2021 – Evidência A). Fortalecimento concêntrico → excêntrico → pliométrico. Critérios de retorno ao esporte: sem dor + força ≥ 90% bilateral.",
    escalas:EVIDENCE["estiramento-isquiotibiais"].escalas,
  },
  "distensao-gemeos":{
    label:"Distensão de Gêmeos (Panturrilha)",
    redFlags:["Hematoma difuso + incapacidade de apoio (rotura de Aquiles)","Gap palpável no ventre muscular (rotura grau III)","Síndrome compartimental (dor desproporcional + edema)"],
    goldStandard:"Fase aguda: repouso relativo, elevação. Após 72h: alongamento leve + fortalecimento isométrico. Progressão para carga completa (BJSM 2021 – Evidência B).",
    escalas:EVIDENCE["distensao-gemeos"].escalas,
  },
  pubalgia:{
    label:"Pubalgia / Osteíte Púbica",
    redFlags:["Hérnia inguinal encarcerada","Testículo doloroso (torção testicular)","Sintomas urinários / prostatite","Dor unilateral + irradiação (radiculopatia lombar)"],
    goldStandard:"Fortalecimento de adutores + core + estabilização pélvica. Alongamento de isquiotibiais. Retorno progressivo ao esporte. Casos refratários: considerar cirurgia (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE.pubalgia.escalas,
  },
  "trato-iliotibial":{
    label:"Síndrome do Trato Iliotibial",
    redFlags:["Dor lateral persistente > 6 meses com falha de tratamento","Bloqueio / estalo lateral doloroso (fricção TFL)","Deformidade em varo (suspeitar de OA avançada)"],
    goldStandard:"Fortalecimento de abdutores de quadril (glúteo médio). Alongamento da banda iliotibial (em pé). Liberação miofascial (rolo de espuma). Correção de técnica de corrida (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE["trato-iliotibial"].escalas,
  },
  condromalacia:{
    label:"Condromalácia Patelar",
    redFlags:["Derrame articular significativo (lesão condral extensa)","Clique patelar doloroso + instabilidade","Perda de cartilagem em jovens (osteocondrite dissecante)"],
    goldStandard:"Fortalecimento proximal (glúteo) + VMO + vasto medial. Controle de alinhamento patelar. Evitar agachamento profundo nas fases iniciais. Carga progressiva em cadeia cinética fechada (CPG JOSPT 2023 – Evidência A).",
    escalas:EVIDENCE.condromalacia.escalas,
  },
  "bursite-olecraniana":{
    label:"Bursite Olecraniana",
    redFlags:["Calor + rubor + febre (artrite séptica / bursite infecciosa)","Derrame articular persistente > 3 semanas","Ferimento / abrasão local recente (suspeitar de infecção)"],
    goldStandard:"Evitar compressão local (não apoiar cotovelo). Crioterapia + AINE tópico no estágio inflamatório. Punção aspirativa se bursite séptica (suspeita). Cirurgia (bursectomia) raramente indicada (Cochrane 2021 – Evidência B).",
    escalas:EVIDENCE["bursite-olecraniana"].escalas,
  },
  "dedo-gatilho":{
    label:"Dedos em Gatilho (Tenossinovite Estenosante)",
    redFlags:["Sintomas bilaterais + múltiplos dedos (DM / artrite)","Liberação forçada dolorosa com bloqueio (sugere encarceramento)","Perda de movimento ativo (ruptura tendínea)"],
    goldStandard:"Órtese de extensão de dedo noturna. Exercício de deslizamento tendíneo (DIP + PIP). Corticoide local (efetivo em 70%). Liberação cirúrgica percutânea se refratário (CPG JOSPT 2022 – Evidência A).",
    escalas:EVIDENCE["dedo-gatilho"].escalas,
  },
  "desfiladeiro-toracico":{
    label:"Síndrome do Desfiladeiro Torácico",
    redFlags:["Trombose venosa (edema + cianose de MS)","Pulso radial ausente à manobra (vascular)","Sintomas neurológicos progressivos (atrofia tenar, hipotenar)","Síndrome de Horner (tumor de Pancoast)"],
    goldStandard:"Exercício de estabilização escapular + abertura de desfiladeiro (Elevação de 1º arcos costais). Alongamento de peitoral menor. Correção postural. Se vascular ou neurológico progressivo: cirurgia (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE["desfiladeiro-toracico"].escalas,
  },
  fibromialgia:{
    label:"Fibromialgia (Manifestações Ortopédicas)",
    redFlags:["Dor generalizada > 3 meses com WPI ≥ 7 + SSS ≥ 5 (critérios ACR)","Sintomas de depressão grave / ideação suicida","Fadiga extrema + sono não reparador"],
    goldStandard:"PNE + exercício aeróbio gradual (caminhada, hidroterapia) – Evidência A. Terapia cognitivo-comportamental + sono. Abordagem multidisciplinar com reumatologia. Evitar opioides e AINEs como tratamento principal (EULAR 2023 – Cochrane 2022).",
    escalas:EVIDENCE.fibromialgia.escalas,
  },
  "esporao-calcaneo":{
    label:"Esporão de Calcâneo",
    redFlags:["Dor matinal intensa + edema difuso (suspeitar de fasciíte grave)","Parestesia em planta do pé (suspeitar de neuroma)","Dor óssea à palpação (fratura por estresse)"],
    goldStandard:"Alongamento de Windlass (dedos em dorsiflexão) + excêntrico de Aquiles. Palmilha com orifício de descarga. ONDAS DE CHOQUE se refratário (CPG JOSPT 2021 – Evidência A). Evitar cirurgia (liberação da fáscia) pela alta taxa de complicações.",
    escalas:EVIDENCE["esporao-calcaneo"].escalas,
  },
  "artrite-reumatoide":{
    label:"Artrite Reumatóide (Manejo Ortopédico)",
    redFlags:["Deformidade em dorso de camelo / desvio ulnar dos dedos","Luxação atlanto-axial (instabilidade C1-C2)","Nódulos reumatoides compressivos","Vasculite / ulceração de extremidades"],
    goldStandard:"Abordagem multidisciplinar com reumatologista para DMARDs. Exercício aeróbio de baixo impacto + fortalecimento. Hidroterapia. Órteses de repouso/manutenção. Evitar mobilização agressiva em articulações instáveis (EULAR 2023 – Evidência A).",
    escalas:EVIDENCE["artrite-reumatoide"].escalas,
  },
  "pos-artroplastia-joelho":{
    label:"Pós-Operatório de Artroplastia de Joelho",
    redFlags:["Sinais de infecção (calor, rubor, febre, drenagem)","Trombose venosa profunda (TVP – edema unilateral + dor na panturrilha)","Instabilidade / luxação do implante","Ganho de flexão < 60° em 2 semanas"],
    goldStandard:"Mobilização precoce (P.E.A.C.E.). Fortalecimento de quadríceps em cadeia aberta. Extensão completa passiva (prono). CPM como adjuvante. Progressão para descarga de peso conforme orientação médica. Órtese de extensão se déficit (OARSI 2023 – Evidência A).",
    escalas:EVIDENCE["pos-artroplastia-joelho"].escalas,
  },
  "pos-artroplastia-quadril":{
    label:"Pós-Operatório de Artroplastia de Quadril",
    redFlags:["Luxação do implante (posição não fisiológica + dor intensa)","Sinais de infecção profunda","TVP (edema unilateral + Homans + Wells)","Diferença de MMII significativa > 2cm"],
    goldStandard:"Precaução de luxação (via posterior: evitar flexão > 90° + adução + RI). Fortalecimento de abdutores + extensores. Marcha com andador → muleta → sem suporte. Mobilização precoce (OARSI 2023 – Evidência A).",
    escalas:EVIDENCE["pos-artroplastia-quadril"].escalas,
  },
  "fratura-colles":{
    label:"Fratura de Colles (Punho) – Reabilitação",
    redFlags:["Perda de redução / desvio radial","Síndrome compartimental do antebraço (dor desproporcional + edema)","Parestesia em território mediano (compressão aguda)","Pseudartrose / retardo de consolidação"],
    goldStandard:"Fase de imobilização: exercícios de dedos + ombro + cotovelo. Fase pós-imobilização: deslizamento tendíneo + fortalecimento progressivo. Evitar carga axial precoce. Órtese de proteção nos primeiros 3 meses (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE["fratura-colles"].escalas,
  },
  "miosite-ossificante":{
    label:"Miosite Ossificante",
    redFlags:["Calcificação exuberante limitando ADM","Dor intensa + piora progressiva","Síndrome compartimental associada","Neoplasia óssea suspeita (osteossarcoma)"],
    goldStandard:"Repouso relativo + crioterapia na fase aguda. Evitar alongamento forçado e massagem profunda (risco de aumentar calcificação). Mobilização suave. Casos com limitação funcional: considerar excisão cirúrgica após 6-12 meses (Cochrane 2021 – Evidência B).",
    escalas:EVIDENCE["miosite-ossificante"].escalas,
  },
  "tendinopatia-biceps":{
    label:"Tendinopatia do Bíceps Braquial",
    redFlags:["Rotura completa (Sinal de Popeye + fraqueza de supinação)","Lesão associada do manguito rotador (70% dos casos)","Dor à palpação no sulco bicipital + Speed test +"],
    goldStandard:"Fortalecimento de bíceps (excêntrico). Tenodese cirúrgica se rotura sintomática completa. Reabilitação deve incluir correção de impacto subacromial (CPG JOSPT 2022 – Evidência B).",
    escalas:EVIDENCE["tendinopatia-biceps"].escalas,
  },
  "subluxacao-patelar":{
    label:"Subluxação Patelar",
    redFlags:["Luxação patelar traumática + hemartrose","Osteocondral fracture (corpo livre intra-articular)","Ângulo Q > 20° + instabilidade recorrente","Falha de tratamento conservador > 6 meses"],
    goldStandard:"Fortalecimento de VMO e glúteo médio. Banda patelar para controle de alinhamento. Treino proprioceptivo. Cirurgia (tuberosidade tibial + liberação lateral) se instabilidade recorrente (CPG JOSPT 2023 – Evidência A).",
    escalas:EVIDENCE["subluxacao-patelar"].escalas,
  },
  metatarsalgia:{
    label:"Metatarsalgia",
    redFlags:["Dor pontual com percussão / estresse (fratura por estresse de metatarso)","Parestesia em 2º-3º pododáctilos (neuroma de Morton)","Deformidade de dedos em garra / martelo (pé cavo)","Subluxação metatarsofalângica"],
    goldStandard:"Palmilha com metatarsal pad (barra retrocapital). Fortalecimento de intrínsecos do pé + flexores de dedos. Calçado com bico largo e amortecedor. Correção de descarga de peso (CPG JOSPT 2021 – Evidência B).",
    escalas:EVIDENCE.metatarsalgia.escalas,
  },
  "neuroma-morton":{
    label:"Neuroma de Morton",
    redFlags:["Teste de Mulder negativo (repensar diagnóstico)","Dor lombar irradiada (radiculopatia)","Sinais de compressão medular","Massa palpável > 1cm (suspeitar de tumor de partes moles)"],
    goldStandard:"Calçado adequado (bico largo + palmilha com meteatoarso pad). Fortalecimento de intrínsecos do pé. Mobilização de metatarsofalângicas. Terapia manual neural. Infiltração com corticoide/álcool como adjuvante. Cirurgia (neurectomia) se refratário (CPG JOSPT 2021 – Evidência B).",
    escalas:EVIDENCE["neuroma-morton"].escalas,
  },
};

// ── CIF Engine ────────────────────────────────────────────────────────────────
export function generateCIF({ evaMov, avds, localDor, gonio, tests, yellowFlags, tempoDor }) {
  void localDor; void gonio; void tests; void tempoDor;
  const result = [];
  if (evaMov >= 7) result.push({ code:"b280", desc:"Sensação de dor intensa", qualifier:3 });
  else if (evaMov >= 4) result.push({ code:"b280", desc:"Sensação de dor moderada", qualifier:2 });
  else if (evaMov >= 1) result.push({ code:"b280", desc:"Sensação de dor leve", qualifier:1 });
  if (avds?.includes("Andar")) result.push({ code:"d450", desc:"Andar", qualifier: evaMov >= 7 ? 3 : 2 });
  if (avds?.includes("Subir escadas")) result.push({ code:"d4551", desc:"Subir/descer escadas", qualifier:2 });
  if (avds?.includes("Trabalho manual")) result.push({ code:"d850", desc:"Trabalho remunerado", qualifier:2 });
  if (avds?.includes("Dormir")) result.push({ code:"d4702", desc:"Usar transporte privado / dormir", qualifier:1 });
  if (avds?.includes("Esporte")) result.push({ code:"d920", desc:"Recreação e lazer", qualifier:2 });
  if (yellowFlags?.length >= 2) result.push({ code:"b1265", desc:"Otimismo / fatores psicossociais", qualifier:2 });
  return result;
}
