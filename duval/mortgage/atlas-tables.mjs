/**
 * Read Atlas county tables (Parquet, zstd) pinned by CID. Uses the Oracle runtime's
 * @dsnp/parquetjs (ORACLE_RUNTIME env = skills/use-oracle/runtime) with zstd from node:zlib.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import zlib from "node:zlib";
import { join } from "node:path";
import { createHash } from "node:crypto";

const runtime = process.env.ORACLE_RUNTIME;
if (!runtime) throw new Error("Set ORACLE_RUNTIME to the team kit's skills/use-oracle/runtime");
const require = createRequire(join(runtime, "package.json"));
const parquet = require("@dsnp/parquetjs");
require("@dsnp/parquetjs/dist/lib/compression.js").PARQUET_COMPRESSION_METHODS.ZSTD = {
  deflate: (v) => zlib.zstdCompressSync(v),
  inflate: async (v) => zlib.zstdDecompressSync(v),
};

export const GATEWAY = process.env.ATLAS_GATEWAY ?? "https://ipfs.filebase.io";

async function fetchCid(cid, dest) {
  if (existsSync(dest)) return dest;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${GATEWAY}/ipfs/${cid}`, { signal: AbortSignal.timeout(900_000) });
      if (res.ok) { writeFileSync(dest + ".part", Buffer.from(await res.arrayBuffer())); require("node:fs").renameSync(dest + ".part", dest); return dest; }
    } catch (e) { if (attempt === 3) throw e; }
    await new Promise((r) => setTimeout(r, 15_000 * attempt));
  }
  throw new Error(`gateway could not serve ${cid}`);
}

/** Load the tables root and return a reader that yields rows of a named table. */
export async function openTables(tablesCid, cacheDir) {
  mkdirSync(cacheDir, { recursive: true });
  const rootPath = join(cacheDir, `${tablesCid}.json`);
  if (!existsSync(rootPath)) {
    const res = await fetch(`${GATEWAY}/ipfs/${tablesCid}`, { headers: { accept: "application/vnd.ipld.dag-json" } });
    if (!res.ok) throw new Error(`tables root HTTP ${res.status}`);
    writeFileSync(rootPath, await res.text());
  }
  const root = JSON.parse(readFileSync(rootPath, "utf8"));
  return {
    root,
    countyRoot: root.county_root["/"],
    async *rows(table, columns) {
      const entry = root.tables[table];
      if (!entry) throw new Error(`no table ${table}`);
      for (const part of entry.parts) {
        const file = await fetchCid(part.cid["/"], join(cacheDir, `${table}-${part.cid["/"]}.parquet`));
        const reader = await parquet.ParquetReader.openFile(file);
        const cursor = reader.getCursor(columns ? columns.map((c) => [c]) : undefined);
        let row;
        while ((row = await cursor.next())) yield row;
        await reader.close();
      }
    },
  };
}

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
