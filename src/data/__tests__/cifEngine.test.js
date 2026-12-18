import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  generateCIF,
  generateOrthoCIF,
  generateNeuroCIF,
  generateCardioCIF,
  dedupeCifHierarchy,
  dedupeCifCodeStrings,
  selectBalancedCifCodes,
  groupCifByDomain,
} from '../cifEngine';
import { refineClinicalCifCodes } from '../../utils/clinicalDetection.js';
import { getSystemPromptForSpecialty } from '../../core/ai/promptRegistry.js';
import { buildModuleReportHTML } from '../../core/reports/reportSanitizer.js';

const ROOT = resolve(process.cwd());

describe('generateCIF', () => {
  it('retorna código b280 com qualifier 3 para EVA >= 7', () => {
    const r = generateCIF({ evaMov: 8, avds: [], localDor: [] });
    expect(r).toContainEqual({ code: 'b280', desc: 'Sensação de dor', qualifier: 3 });
  });

  it('retorna código b280 com qualifier 2 para EVA entre 4 e 6', () => {
    const r = generateCIF({ evaMov: 5, avds: [], localDor: [] });
    expect(r).toContainEqual({ code: 'b280', desc: 'Sensação de dor', qualifier: 2 });
  });

  it('não retorna código de dor para EVA < 4', () => {
    const r = generateCIF({ evaMov: 2, avds: [], localDor: [] });
    expect(r.find(c => c.code === 'b280')).toBeUndefined();
  });

  it('inclui d450 (Andar) quando AVD contém Andar', () => {
    const r = generateCIF({ evaMov: 5, avds: ['Andar'], localDor: [] });
    expect(r).toContainEqual({ code: 'd450', desc: 'Andar', qualifier: 2 });
  });

  it('inclui d4551 (Subir escadas) quando AVD contém Subir escadas', () => {
    const r = generateCIF({ evaMov: 3, avds: ['Subir escadas'], localDor: [] });
    expect(r).toContainEqual({ code: 'd4551', desc: 'Subir escadas', qualifier: 2 });
  });

  it('inclui d850 (Trabalho) quando AVD contém Trabalho manual', () => {
    const r = generateCIF({ evaMov: 3, avds: ['Trabalho manual'], localDor: [] });
    expect(r).toContainEqual({ code: 'd850', desc: 'Trabalho remunerado', qualifier: 2 });
  });

  it('retorna array vazio para paciente sem dor nem AVDs', () => {
    const r = generateCIF({ evaMov: 2, avds: [], localDor: [] });
    expect(r).toEqual([]);
  });

  it('usa qualifier 3 para d450 quando EVA >= 7', () => {
    const r = generateCIF({ evaMov: 8, avds: ['Andar'], localDor: [] });
    expect(r).toContainEqual({ code: 'd450', desc: 'Andar', qualifier: 3 });
  });
});

describe('Refinamento Clínico CIF: Deduplicação Hierárquica, Teto 6-10 e Agrupamento por Domínio', () => {
  it('remove código pai genérico quando filho específico está presente (b280 vs b28013, s760 vs s76002, e120 vs e1201)', () => {
    const raw = [
      { code: 'b280', desc: 'Sensação de dor', qualifier: 3 },
      { code: 'b28013', desc: 'Dor nas costas', qualifier: 3 },
      { code: 's760', desc: 'Estrutura do tronco', qualifier: 2 },
      { code: 's76002', desc: 'Coluna lombar', qualifier: 2 },
      { code: 'e120', desc: 'Produtos e tecnologia para mobilidade pessoal', qualifier: 2, polarity: 'facilitator' },
      { code: 'e1201', desc: 'Tecnologia assistiva para mobilidade', qualifier: 2, polarity: 'facilitator' },
    ];
    const deduped = dedupeCifHierarchy(raw);
    const codes = deduped.map(c => c.code);
    expect(codes).toContain('b28013');
    expect(codes).not.toContain('b280');
    expect(codes).toContain('s76002');
    expect(codes).not.toContain('s760');
    expect(codes).toContain('e1201');
    expect(codes).not.toContain('e120');

    // Preserva b280 quando não houver subcódigo topográfico filho
    const genericOnly = dedupeCifHierarchy([
      { code: 'b280', desc: 'Sensação de dor', qualifier: 2 },
      { code: 'd450', desc: 'Andar', qualifier: 2 },
    ]);
    expect(genericOnly.map(c => c.code)).toContain('b280');

    // String helper para sugestões
    expect(dedupeCifCodeStrings(['b280', 'b28013', 's760', 's76002', 'd450'])).toEqual([
      'b28013',
      's76002',
      'd450',
    ]);
  });

  it('aplica teto clínico equilibrado (<= 10 códigos) distribuído nos 4 domínios em Ortopedia, Neuro e Cardio', () => {
    const orthoHeavy = generateOrthoCIF({
      evaMov: 8,
      evaRep: 5,
      localDor: ['Lombar', 'Cervical', 'Ombro D', 'Joelho D'],
      avds: ['Andar', 'Subir escadas', 'Agachar', 'Carregar peso', 'Trabalho manual', 'Esporte', 'Dormir', 'Vestir-se', 'Higiene pessoal'],
      gonio: [{ joint: 'Lombar', movement: 'Flexão', value: 30, ref: 60 }],
      forca: [{ muscle: 'quadricepsD', value: '3' }],
      tests: { 'lombalgia|Lasègue (SLR)': 'Positivo', 'lca|Lachman': 'Positivo' },
      yellowFlags: ['Catastrofização', 'Cinesiofobia', 'Distúrbio do sono'],
      queixaKeys: ['hernia-disco-lombar', 'lca'],
    });
    expect(orthoHeavy.length).toBeLessThanOrEqual(10);
    expect(orthoHeavy.length).toBeGreaterThanOrEqual(6);
    expect(new Set(orthoHeavy.map(c => c.domain))).toEqual(new Set(['b', 's', 'd', 'e']));
    expect(orthoHeavy.some(c => c.code === 'b280')).toBe(false);
    expect(orthoHeavy.some(c => c.code === 'b28013')).toBe(true);

    const neuroHeavy = generateNeuroCIF({
      evaMov: 6,
      tono: 'Hipertonia espástica',
      tipoMarcha: ['Ceifante'],
      forcaNeuro: { msD: 2, miD: 3 },
      masResult: { maxScore: 3 },
      bbsResult: { total: 22 },
      mifResult: { total: 60 },
      gcsResult: { total: 14 },
      sintomas: ['Espasticidade', 'Alteração cognitiva / memória', 'Fraqueza'],
      comunicacao: 'Afasia de expressão',
      avdsNeuro: ['Transferências', 'Banho', 'Vestuário', 'Deambulação'],
      orteses: ['Bengala'],
      ladoAfetado: 'Direito',
      queixa: 'Hemiparesia espástica à direita pós-AVC com uso de bengala',
      conditionKey: 'avc',
    });
    expect(neuroHeavy.length).toBeLessThanOrEqual(10);
    expect(neuroHeavy.length).toBeGreaterThanOrEqual(6);
    expect(new Set(neuroHeavy.map(c => c.domain))).toEqual(new Set(['b', 's', 'd', 'e']));
    expect(neuroHeavy.some(c => c.code === 'e1201')).toBe(true);
    expect(neuroHeavy.some(c => c.code === 'e120')).toBe(false);

    const cardioHeavy = generateCardioCIF({
      evaMov: 4,
      sintomas: ['Dispneia', 'Tosse', 'Fadiga', 'Palpitações'],
      limitacoes: ['Deambular', 'Subir escadas', 'AVDs domésticas', 'Trabalho', 'Exercício físico'],
      tc6mPct: 48,
      vef1Pct: 42,
      borg: 7,
      spo2: 87,
      nyha: 'III',
      conditionKey: 'dpoc',
    });
    expect(cardioHeavy.length).toBeLessThanOrEqual(10);
    expect(new Set(cardioHeavy.map(c => c.domain))).toEqual(new Set(['b', 's', 'd', 'e']));
  });

  it('não gera código de estrutura de joelho/tornozelo quando a dor é na coxa (localDor) mesmo com queixaKey de gonalgia', () => {
    const r = generateOrthoCIF({
      evaMov: 6,
      localDor: ['Perna D'],
      queixaKeys: ['estiramento-isquiotibiais', 'gonalgia'],
      tests: {},
    });
    const codes = r.map(c => c.code);
    expect(codes).not.toContain('s75011');
    expect(codes).not.toContain('s7502');
    expect(codes).not.toContain('s740');
  });

  it('lombalgia não gera estrutura de joelho/tornozelo e reflete a coluna lombar', () => {
    const r = generateOrthoCIF({
      evaMov: 7,
      localDor: ['Lombar'],
      queixaKeys: ['lombalgia'],
      avds: ['Andar', 'Subir escadas'],
      tests: {},
    });
    const codes = r.map(c => c.code);
    expect(codes).toContain('s76002');      // coluna lombar
    expect(codes).toContain('b28013');      // dor lombar
    expect(codes).not.toContain('s75011');  // joelho
    expect(codes).not.toContain('s7502');   // tornozelo/pé
    expect(codes).not.toContain('s740');    // quadril
  });

  it('expõe refineClinicalCifCodes em clinicalDetection e agrupa corretamente por domínio (b -> s -> d -> e)', () => {
    const raw = [
      { code: 'e120', qualifier: 2, polarity: 'facilitator' },
      { code: 'e1201', qualifier: 2, polarity: 'facilitator' },
      { code: 'd450', qualifier: 3 },
      { code: 's76002', qualifier: 2 },
      { code: 'b280', qualifier: 3 },
      { code: 'b28013', qualifier: 3 },
    ];
    const flat = refineClinicalCifCodes(raw, { maxTotal: 10 });
    expect(flat.map(c => c.domain)).toEqual(['b', 's', 'd', 'e']);
    expect(flat.map(c => c.code)).toEqual(['b28013', 's76002', 'd450', 'e1201']);

    const grouped = groupCifByDomain(raw, { maxTotal: 10 });
    expect(grouped.map(g => g.domain)).toEqual(['b', 's', 'd', 'e']);
    expect(grouped.map(g => g.heading)).toEqual([
      'Funções do Corpo (b)',
      'Estruturas do Corpo (s)',
      'Atividades e Participação (d)',
      'Fatores Ambientais (e)',
    ]);
    expect(selectBalancedCifCodes(raw, { maxTotal: 4 })).toHaveLength(4);
  });

  it('renderiza blocos CIF agrupados por domínio no Laudo PDF HTML e remove pai redundante', () => {
    const html = buildModuleReportHTML({
      moduleLabel: 'Ortopedia',
      patientName: 'Paciente CIF Refinado',
      cifList: [
        { code: 'b280', desc: 'Sensação de dor', qualifier: 3, formatted: 'b280.3' },
        { code: 'b28013', desc: 'Dor nas costas', qualifier: 3, formatted: 'b28013.3' },
        { code: 's760', desc: 'Estrutura do tronco', qualifier: 2, formatted: 's760.2' },
        { code: 's76002', desc: 'Coluna lombar', qualifier: 2, formatted: 's76002.2' },
        { code: 'd415', desc: 'Manter a posição do corpo', qualifier: 2, formatted: 'd415.2' },
        { code: 'e355', desc: 'Profissionais da saúde', qualifier: 3, polarity: 'facilitator', formatted: 'e355+3' },
      ],
    });
    expect(html).toContain('Funções do Corpo (b)');
    expect(html).toContain('Estruturas do Corpo (s)');
    expect(html).toContain('Atividades e Participação (d)');
    expect(html).toContain('Fatores Ambientais (e)');
    expect(html).toContain('b28013.3');
    expect(html).toContain('s76002.2');
    expect(html).not.toContain('b280.3');
    expect(html).not.toContain('s760.2');
  });

  it('prompts da IA (promptRegistry, worker/index.js e server/proxy.js) instruem deduplicação pai/filho, teto 6-10 e agrupamento por domínio', () => {
    const ptPrompt = getSystemPromptForSpecialty('ortopedica', 'pt-BR');
    const enPrompt = getSystemPromptForSpecialty('ortopedica', 'en');
    expect(ptPrompt).toMatch(/DEDUPLICAÇÃO HIERÁRQUICA/i);
    expect(ptPrompt).toContain('b28013');
    expect(ptPrompt).toContain('6 e 10');
    expect(ptPrompt).toContain('Funções do Corpo (b)');
    expect(enPrompt).toMatch(/Hierarchical deduplication/i);
    expect(enPrompt).toContain('6 to 10');

    const workerSrc = readFileSync(resolve(ROOT, 'worker/index.js'), 'utf8');
    const proxySrc = readFileSync(resolve(ROOT, 'server/proxy.js'), 'utf8');
    expect(workerSrc).toMatch(/deduplicação hierárquica/i);
    expect(workerSrc).toContain('6 a 10');
    expect(proxySrc).toMatch(/deduplicação hierárquica/i);
    expect(proxySrc).toContain('6 a 10');
  });
});
