// Harris County, TX geometry helpers (no external libraries):
//  - a streaming ESRI shapefile (.shp + .dbf) reader for polygon layers
//  - the inverse Lambert Conformal Conic (2SP) projection for NAD83 / Texas South Central (ftUS),
//    EPSG:2278 / WKID 102740, the projection HCAD states for all its GIS data (GIS-ReadMeV3.pdf).
// NAD83 is taken as WGS84 (difference ~1 m in Texas; the usual practice for parcel display).
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';

// EPSG:2278 parameters (GRS80; standard parallels 30°17' and 28°23', origin 27°50' N, 99° W;
// false easting 600,000 m, false northing 4,000,000 m; US survey foot = 1200/3937 m).
const FT = 1200 / 3937;
const a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, e = Math.sqrt(e2);
const rad = Math.PI / 180;
const phi1 = (30 + 17 / 60) * rad, phi2 = (28 + 23 / 60) * rad, phi0 = (27 + 50 / 60) * rad, lam0 = -99 * rad;
const FE = 600000, FN = 4000000;
const m = (p) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
const t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
const n = (Math.log(m(phi1)) - Math.log(m(phi2))) / (Math.log(t(phi1)) - Math.log(t(phi2)));
const F = m(phi1) / (n * t(phi1) ** n);
const r0 = a * F * t(phi0) ** n;

/** EPSG:2278 (x, y in US survey feet) -> [lon, lat] degrees. */
export function toLonLat(xft, yft) {
  const x = xft * FT - FE, y = r0 - (yft * FT - FN);
  const r = Math.sign(n) * Math.sqrt(x * x + y * y);
  const tt = (r / (a * F)) ** (1 / n);
  const theta = Math.atan2(x, y);
  let phi = Math.PI / 2 - 2 * Math.atan(tt);
  for (let i = 0; i < 10; i++) {
    const s = e * Math.sin(phi);
    const next = Math.PI / 2 - 2 * Math.atan(tt * ((1 - s) / (1 + s)) ** (e / 2));
    if (Math.abs(next - phi) < 1e-12) { phi = next; break; }
    phi = next;
  }
  return [(theta / n + lam0) / rad, phi / rad];
}

// --- shapefile ---
class Reader {
  constructor(file) { this.fd = openSync(file, 'r'); this.size = fstatSync(this.fd).size; this.pos = 0; }
  read(len, at = this.pos) { const b = Buffer.alloc(len); const got = readSync(this.fd, b, 0, len, at); this.pos = at + got; return got === len ? b : b.subarray(0, got); }
  close() { closeSync(this.fd); }
}

function dbfHeader(r) {
  const h = r.read(32, 0);
  const records = h.readUInt32LE(4), headerLen = h.readUInt16LE(8), recLen = h.readUInt16LE(10);
  const fields = [];
  for (let off = 32; off < headerLen - 1; off += 32) {
    const d = r.read(32, off);
    if (d[0] === 0x0d) break;
    fields.push({ name: d.toString('latin1', 0, 11).replace(/\0.*$/, ''), type: String.fromCharCode(d[11]), len: d[16], dec: d[17] });
  }
  return { records, headerLen, recLen, fields };
}

/**
 * Yields { fid, attributes, rings } for every record (fid = 0-based record number, as ArcGIS FID).
 * rings: arrays of [x, y] in the layer's own coordinates. attributes: trimmed strings or numbers.
 */
export function* readShapefile(stem) {
  const shp = new Reader(`${stem}.shp`), dbf = new Reader(`${stem}.dbf`);
  try {
    const dh = dbfHeader(dbf);
    let pos = 100, fid = 0;
    while (pos < shp.size) {
      const rh = shp.read(8, pos);
      const contentLen = rh.readInt32BE(4) * 2;
      const c = shp.read(contentLen, pos + 8);
      pos += 8 + contentLen;
      const type = c.readInt32LE(0);
      let rings = [];
      if (type === 5 || type === 15 || type === 25) {
        const numParts = c.readInt32LE(36), numPoints = c.readInt32LE(40);
        const parts = []; for (let i = 0; i < numParts; i++) parts.push(c.readInt32LE(44 + 4 * i));
        const p0 = 44 + 4 * numParts;
        for (let i = 0; i < numParts; i++) {
          const end = i + 1 < numParts ? parts[i + 1] : numPoints; const ring = [];
          for (let k = parts[i]; k < end; k++) ring.push([c.readDoubleLE(p0 + 16 * k), c.readDoubleLE(p0 + 16 * k + 8)]);
          rings.push(ring);
        }
      } else if (type !== 0) throw new Error(`shape type ${type} not supported`);
      const rec = dbf.read(dh.recLen, dh.headerLen + fid * dh.recLen);
      const attributes = {}; let off = 1;
      for (const fl of dh.fields) {
        const raw = rec.toString('latin1', off, off + fl.len).trim(); off += fl.len;
        attributes[fl.name] = fl.type === 'N' || fl.type === 'F' ? (raw === '' || /^\*+$/.test(raw) ? null : Number(raw)) : raw;
      }
      yield { fid, deleted: rec[0] === 0x2a, attributes, rings };
      fid++;
    }
  } finally { shp.close(); dbf.close(); }
}
