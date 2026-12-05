// Collin CAD parcel geometry (ArcGIS FeatureServer, CCAD_Parcel_Feature_Set layer 4).
// One request per propid, WGS84. Each outer ring becomes one lexicon geometry record;
// holes are dropped (the lexicon polygon has no hole notation) and reported.
export const GIS_URL =
  "https://services2.arcgis.com/uXyoacYrZTPTKD3R/arcgis/rest/services/CCAD_Parcel_Feature_Set/FeatureServer/4/query";

export function gisQuery(propid) {
  return {
    where: [`propID=${Number(propid)}`],
    outFields: ["propID"],
    returnGeometry: ["true"],
    outSR: ["4326"],
    f: ["json"],
  };
}

export function gisRequest(propid) {
  return { method: "GET", url: GIS_URL, multiValueQueryString: gisQuery(propid) };
}

// Shoelace signed area in (x=lon, y=lat); ArcGIS outer rings are clockwise (negative).
function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return s / 2;
}

/** Returns { rings: [[{latitude, longitude}...]], holes, features } from a stored GIS body. */
export function parseGeometry(body, propid) {
  const doc = JSON.parse(Buffer.isBuffer(body) ? body.toString("utf8") : body);
  if (doc.error) throw new Error(`GIS error for ${propid}: ${doc.error.message}`);
  const feats = (doc.features ?? []).filter((f) => String(f.attributes?.propID) === String(propid));
  const rings = []; let holes = 0;
  for (const f of feats) {
    for (const ring of f.geometry?.rings ?? []) {
      if (ring.length < 4) continue;
      if (signedArea(ring) > 0) { holes++; continue; }
      // Keep the closing vertex: rings stay closed (first == last), as GeoJSON and the Query DB expect.
      const pts = ring.map(([x, y]) => ({ latitude: y, longitude: x }));
      if (pts.length >= 4) rings.push(pts);
    }
  }
  return { rings, holes, features: feats.length };
}
