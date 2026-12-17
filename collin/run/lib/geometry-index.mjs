// In-memory propid -> outer rings index built from the stored GIS pages. Rings are kept as
// Float64Array [lon,lat,...] to stay compact; each ring remembers the exact paged request
// whose stored response contains it.
import fs from "node:fs";
import path from "node:path";
import { readPage } from "./http.mjs";

function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return s / 2;
}

export function buildGeometryIndex(runDir) {
  const receipts = fs.readFileSync(path.join(runDir, "data", "gis", "receipts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const index = new Map();
  const stats = { pages: receipts.length, features: 0, features_without_propid: 0, holes: 0, propids: 0 };
  for (const r of receipts) {
    const doc = readPage(path.join(runDir, r.file));
    for (const f of doc.features ?? []) {
      stats.features++;
      const pid = f.attributes?.propID;
      if (pid === null || pid === undefined) { stats.features_without_propid++; continue; }
      for (const ring of f.geometry?.rings ?? []) {
        if (ring.length < 4) continue;
        if (signedArea(ring) > 0) { stats.holes++; continue; }
        const flat = new Float64Array(ring.length * 2); // closed ring, closing vertex kept
        for (let i = 0; i < ring.length; i++) { flat[2 * i] = ring[i][0]; flat[2 * i + 1] = ring[i][1]; }
        const key = String(pid);
        if (!index.has(key)) index.set(key, []);
        index.get(key).push({ flat, page: r.page });
      }
    }
  }
  stats.propids = index.size;
  const requestByPage = new Map(receipts.map((r) => [r.page, r.request]));
  return {
    stats,
    lookup(propid) {
      const entries = index.get(String(propid)) ?? [];
      const rings = entries.map(({ flat }) => {
        const pts = [];
        for (let i = 0; i < flat.length; i += 2) pts.push({ latitude: flat[i + 1], longitude: flat[i] });
        return pts;
      }).filter((p) => p.length >= 4);
      return {
        request: entries.length ? requestByPage.get(entries[0].page) : null,
        requests: entries.map((e) => requestByPage.get(e.page)),
        parsed: { rings, holes: 0, features: entries.length },
      };
    },
  };
}
