/**
 * Protocolo base compartilhado de Antropometria e Composição Corporal.
 * Extraído para evitar acoplamento direto entre módulos (Ed. Física, Nutrição, T.O., Ortopedia).
 * Todas as funções são puras e livres de efeitos colaterais.
 */

const RCQ_TABLE = Object.freeze({
  Masculino: Object.freeze({ baixo: 0.95, moderado: 1.0 }),
  Feminino: Object.freeze({ baixo: 0.80, moderado: 0.85 }),
});

export function calcIMC(pesoKg, alturaCm) {
  if (!pesoKg || !alturaCm) return null;
  const h = alturaCm / 100;
  const imc = pesoKg / (h * h);
  let classificacao;
  if (imc < 18.5) classificacao = "Abaixo do peso";
  else if (imc < 25) classificacao = "Peso normal";
  else if (imc < 30) classificacao = "Sobrepeso";
  else if (imc < 35) classificacao = "Obesidade Grau I";
  else if (imc < 40) classificacao = "Obesidade Grau II";
  else classificacao = "Obesidade Grau III";
  return { imc: +imc.toFixed(1), classificacao };
}

export function calcRCQ(cinturaCm, quadrilCm, sexo) {
  if (!cinturaCm || !quadrilCm) return null;
  const rcq = cinturaCm / quadrilCm;
  const ref = RCQ_TABLE[sexo] || RCQ_TABLE.Masculino;
  let risco;
  if (rcq <= ref.baixo) risco = "Baixo";
  else if (rcq <= ref.moderado) risco = "Moderado";
  else risco = "Alto";
  return { rcq: +rcq.toFixed(2), risco };
}

export function calcBioimpedancia(resistenciaOhm, reactanciaOhm, sexo, idade, pesoKg, alturaCm) {
  const h = alturaCm / 100;
  const imc = pesoKg / (h * h);
  const rc = resistenciaOhm;
  const xc = reactanciaOhm;
  const angFase = Math.atan(xc / rc) * (180 / Math.PI);
  let aguaTotal, massaMagra, percentualGordura;
  if (sexo === "Masculino") {
    aguaTotal = 0.396 * h * h / rc + 0.143 * pesoKg + 8.4;
    massaMagra = aguaTotal / 0.732;
  } else {
    aguaTotal = 0.382 * h * h / rc + 0.105 * pesoKg + 8.3;
    massaMagra = aguaTotal / 0.729;
  }
  percentualGordura = +((pesoKg - massaMagra) / pesoKg * 100).toFixed(1);
  return {
    percentualGordura,
    massaMagra: +massaMagra.toFixed(1),
    massaGorda: +(pesoKg - massaMagra).toFixed(1),
    aguaTotal: +aguaTotal.toFixed(1),
    anguloFase: +angFase.toFixed(1),
    imc: +imc.toFixed(1),
    protocolo: "Bioimpedância (BIA)",
    referencia: "Kyle UG, Bosaeus I, De Lorenzo AD, et al. Bioelectrical impedance analysis — part I: review of principles and methods. Clin Nutr. 2004;23(5):1226-1243.",
  };
}
