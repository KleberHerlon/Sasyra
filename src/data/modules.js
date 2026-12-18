import { getModulesByCategory } from "../core/modules/moduleRegistry";

const FISIO_SUB_MODULES = getModulesByCategory("fisioterapia");
const FISIO_MODULE_MAP = Object.fromEntries(FISIO_SUB_MODULES.map(m => [m.id, m]));

export { FISIO_SUB_MODULES, FISIO_MODULE_MAP };
