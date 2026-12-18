import { PSE_CR10, calcInternalLoad, calcMonotony, deloadSuggestion } from "./pseFoster";
import { calcIMC, calcRCQ } from "../core/protocols/anthropometry";

export { PSE_CR10, calcInternalLoad, calcMonotony, deloadSuggestion, calcIMC, calcRCQ };

export function calcFCRegistro(fcRepouso, idade, sexo) {
  if (!fcRepouso || !idade) return null;
  const fcMax = sexo === "Feminino" ? 226 - idade : 220 - idade;
  const fcReserva = fcMax - fcRepouso;
  return {
    fcRepouso,
    fcMax,
    fcReserva,
    zonas: {
      moderado: { min: Math.round(fcReserva * 0.5 + fcRepouso), max: Math.round(fcReserva * 0.7 + fcRepouso), label: "Moderado (50-70% FCres)" },
      intenso: { min: Math.round(fcReserva * 0.7 + fcRepouso), max: Math.round(fcReserva * 0.85 + fcRepouso), label: "Intenso (70-85% FCres)" },
      maximo: { min: Math.round(fcReserva * 0.85 + fcRepouso), max: fcMax, label: "Máximo (85-100% FCres)" },
    },
  };
}

export const FC_ZONA_CORES = {
  moderado: "#4ADE80",
  intenso: "#FBBF24",
  maximo: "#F87171",
};
