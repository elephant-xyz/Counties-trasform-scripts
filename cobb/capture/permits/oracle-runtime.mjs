/**
 * Where the Oracle runtime lives. The Cobb scripts import runtime modules (permit profiles,
 * seed linking, storage, the permit-group builder) and read and write the runtime's data
 * folder, so they need the runtime checkout with `cobb/workflows/runtime/` copied over it.
 *
 *   ORACLE_RUNTIME_DIR  the runtime folder (skills/use-oracle/runtime of the team kit plus the
 *                       Cobb overlay). Its `data/` folder is the DATA_DIR the services use.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.env.ORACLE_RUNTIME_DIR;
if (!dir) {
  throw new Error("ORACLE_RUNTIME_DIR is not set: point it at the Oracle runtime with cobb/workflows/runtime overlaid (see cobb/README.md)");
}

export const RUNTIME_DIR = path.resolve(dir);

/** Import a runtime module by its path inside the runtime, e.g. "src/permits/storage.mjs". */
export function runtimeModule(rel) {
  return import(pathToFileURL(path.join(RUNTIME_DIR, rel)).href);
}
