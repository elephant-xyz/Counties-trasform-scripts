/**
 * Offline stand-in for atlas-tables.mjs: the same rows(table, columns) reader over
 * <dir>/<table>.jsonl plus <dir>/root.json ({ tablesCid, countyRoot }). Used by the replay
 * test; a real run reads the pinned Atlas tables by CID.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export function openFixtureTables(dir) {
  const root = JSON.parse(readFileSync(join(dir, "root.json"), "utf8"));
  return {
    root,
    tablesCid: root.tablesCid,
    countyRoot: root.countyRoot,
    async *rows(table, columns) {
      const file = join(dir, `${table}.jsonl`);
      if (!existsSync(file)) throw new Error(`no table ${table}`);
      for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
        const row = JSON.parse(line);
        yield columns ? Object.fromEntries(columns.map((c) => [c, row[c] ?? null])) : row;
      }
    },
  };
}
