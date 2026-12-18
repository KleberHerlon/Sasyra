import { CORE_DICTIONARY } from "./core.js";
import { ORTHOPEDICS_I18N } from "./orthopedics.js";
import { NEUROLOGY_I18N } from "./neurology.js";
import { CARDIORESPIRATORY_I18N } from "./cardiorespiratory.js";
import { EXPANSION_MODULES_I18N } from "./expansionModules.js";

export { CORE_DICTIONARY };

export const MODULE_DICTIONARIES = Object.freeze({
  ortopedica: ORTHOPEDICS_I18N,
  neurologica: NEUROLOGY_I18N,
  cardioRespiratoria: CARDIORESPIRATORY_I18N,
  ...EXPANSION_MODULES_I18N,
});
