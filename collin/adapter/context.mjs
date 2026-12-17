// Loads the per-parcel side inputs the transform joins: the Collin CAD entity list for the
// roll year and the GIS parcel response captured for that propid.
import fs from "node:fs";
import path from "node:path";
import { gisRequest, parseGeometry } from "./geometry.mjs";

const entityCache = new Map();

export function loadEntities(fixturesRoot) {
  if (!entityCache.has(fixturesRoot)) {
    const file = path.join(fixturesRoot, "entities", "entities-2026.json");
    const map = new Map();
    if (fs.existsSync(file)) for (const e of JSON.parse(fs.readFileSync(file, "utf8"))) map.set(String(e.entitycode).toUpperCase(), e);
    entityCache.set(fixturesRoot, map.size ? map : null);
  }
  return entityCache.get(fixturesRoot);
}

export function loadContext(fixturesRoot, propid) {
  const gisFile = path.join(fixturesRoot, "gis", "raw", `${propid}.json`);
  const geometry = fs.existsSync(gisFile)
    ? { request: gisRequest(propid), parsed: parseGeometry(fs.readFileSync(gisFile), propid) }
    : null;
  return { entities: loadEntities(fixturesRoot), geometry };
}
