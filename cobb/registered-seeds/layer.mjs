// Per-parcel rows of an ArcGIS layer capture (oracle.prepare-receipt.v1, arcgis-layer collector format:
// <dir>/receipt.json + <dir>/receipts.ndjson + <dir>/raw/NNNNN.json.gz, each raw file one query response as served),
// carried into each parcel zip as a capture of its own so the county scripts can read them.
//
// LAYERS lists the layers a Cobb split accepts (`--source <name>=<dir>`), with the attribute that holds the parcel
// number (the zip name). Every raw file is checked against the receipt's sha256 before it is read.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

export const LAYERS = {
  // Cobb County Tax Assessor's daily parcel layer (the Parcel Viewer's CobbParcels), attributes only. PARID is the
  // tax parcel (qPublic's KeyValue); PIN is the drawn polygon's, which a condo unit shares with its building.
  'gis-taxassessorsdaily': { key: 'PARID' },
};

/** Reads a checked layer capture: { source, rows: Map<parcel, [{ page, attributes }]>, features }. */
export function openLayer(name, dir) {
  const spec = LAYERS[name];
  if (!spec) throw new Error(`--source ${name}: not a layer this split knows (${Object.keys(LAYERS).join(', ')})`);
  const receiptFile = path.join(dir, 'receipt.json');
  if (!existsSync(receiptFile)) throw new Error(`${dir}: no receipt.json (${name} capture)`);
  const receipt = JSON.parse(readFileSync(receiptFile, 'utf8'));
  if (receipt.schema !== 'oracle.prepare-receipt.v1' || receipt.source !== name) throw new Error(`${receiptFile}: not a ${name} capture receipt`);
  const raw = (receipt.files || []).filter((f) => /^raw\/\d+\.json\.gz$/.test(f.name)).sort((a, b) => (a.name < b.name ? -1 : 1));
  if (!raw.length) throw new Error(`${receiptFile}: lists no raw/*.json.gz`);
  const rows = new Map();
  let features = 0;
  for (const f of raw) {
    const buf = readFileSync(path.join(dir, f.name));
    const sha = createHash('sha256').update(buf).digest('hex');
    if (sha !== f.sha256) throw new Error(`${name}/${f.name}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    const page = Number(f.name.match(/(\d+)\.json\.gz$/)[1]);
    const doc = JSON.parse(gunzipSync(buf).toString('utf8'));
    if (!Array.isArray(doc.features)) throw new Error(`${name}/${f.name}: no features`);
    for (const { attributes } of doc.features) {
      features++;
      const id = attributes[spec.key] == null ? '' : String(attributes[spec.key]).trim();
      if (!id) continue;
      if (!rows.has(id)) rows.set(id, []);
      rows.get(id).push({ page, attributes });
    }
  }
  if (receipt.records != null && receipt.records !== features) throw new Error(`${name}: ${features} features, the receipt says ${receipt.records}`);
  const source = {
    source: name,
    capture_id: receipt.captureId,
    captured_at: receipt.capturedAt,
    request: receipt.request,
    key: spec.key,
  };
  return { name, source, rows, features };
}

/** The capture a parcel's zip gains (null when the layer has no row for it). */
export function layerCapture(layer, parcel) {
  const rows = layer.rows.get(parcel);
  if (!rows) return null;
  return {
    name: layer.name,
    path: `captures/${layer.name}.json`,
    body: `${JSON.stringify({ source: layer.source, features: rows })}\n`,
  };
}
