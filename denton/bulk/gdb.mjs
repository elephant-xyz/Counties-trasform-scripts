// A minimal Esri File Geodatabase (.gdb) table reader: enough to read DCAD's parcel layer from
// nightly_geodatabase.gdb.zip with no dependencies. Follows the OpenFileGDB format notes (GDAL's
// ogr/ogrsf_frmts/openfilegdb and the "FileGDB format specification" by Even Rouault).
//
//   catalog(tables)                   -> [{id, name}] from a00000001.gdbtable (the GDB_SystemCatalog)
//   readTable(gdbtable, gdbtablx)     -> {fields, srs, rows()}; rows() yields {attributes, geometry}
//
// Geometry is returned in the layer's own coordinates, as stored (no reprojection): polygons and polylines
// as {type, parts: [[[x, y], ...], ...]}, points as {type: 'point', x, y}. Z and M values are not read.
// Curve segments (circular arcs, Béziers, elliptic arcs) are not densified here: the vertices are returned and
// each curve's stored parameters are kept in `curve_segments` ({start, type, values, bits}) for the caller.

const FT = { INT16: 0, INT32: 1, FLOAT32: 2, FLOAT64: 3, STRING: 4, DATETIME: 5, OBJECTID: 6, GEOMETRY: 7, BINARY: 8,
  RASTER: 9, GUID: 10, GLOBALID: 11, XML: 12, INT64: 13, DATE: 14, TIME: 15, DATETIME_OFFSET: 16 };

class Reader {
  constructor(buf, pos = 0) { this.b = buf; this.p = pos; }
  u8() { return this.b[this.p++]; }
  u16() { const v = this.b.readUInt16LE(this.p); this.p += 2; return v; }
  i16() { const v = this.b.readInt16LE(this.p); this.p += 2; return v; }
  u32() { const v = this.b.readUInt32LE(this.p); this.p += 4; return v; }
  i32() { const v = this.b.readInt32LE(this.p); this.p += 4; return v; }
  f32() { const v = this.b.readFloatLE(this.p); this.p += 4; return v; }
  f64() { const v = this.b.readDoubleLE(this.p); this.p += 8; return v; }
  i64() { const v = this.b.readBigInt64LE(this.p); this.p += 8; return v; }
  utf16(chars) { const s = this.b.toString('utf16le', this.p, this.p + chars * 2); this.p += chars * 2; return s; }
  bytes(n) { const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
  // unsigned varint (7 bits per byte, little endian groups); returned as a Number (exact up to 2^53)
  vu() {
    let v = 0; let mul = 1;
    for (;;) {
      const c = this.b[this.p++];
      v += (c & 0x7f) * mul;
      if (!(c & 0x80)) return v;
      mul *= 128;
    }
  }
  // signed varint: first byte holds 6 value bits and the sign (0x40)
  vs() {
    let c = this.b[this.p++];
    const neg = (c & 0x40) !== 0;
    let v = c & 0x3f; let mul = 64;
    while (c & 0x80) {
      c = this.b[this.p++];
      v += (c & 0x7f) * mul;
      mul *= 128;
    }
    return neg ? -v : v;
  }
}

function readFields(buf) {
  const h = new Reader(buf);
  h.p = 32;
  const fieldsOffset = Number(buf.readBigUInt64LE(32));
  const r = new Reader(buf, fieldsOffset);
  r.u32(); // header size
  const version = r.u32();
  r.u32(); // layer geometry type and flags
  const n = r.u16();
  const fields = [];
  let geom = null;
  for (let i = 0; i < n; i++) {
    const name = r.utf16(r.u8());
    const alias = r.utf16(r.u8());
    const type = r.u8();
    const f = { name, alias, type, nullable: true };
    if (type === FT.STRING) {
      r.u32(); const flags = r.u8(); f.nullable = (flags & 1) !== 0;
      const dl = r.vu(); r.p += dl;
    } else if (type <= FT.DATETIME || type === FT.INT64 || type === FT.DATE || type === FT.TIME || type === FT.DATETIME_OFFSET) {
      r.u8(); const flags = r.u8(); f.nullable = (flags & 1) !== 0;
      const dl = r.u8(); r.p += dl;
    } else if (type === FT.OBJECTID || type === FT.BINARY || type === FT.GUID || type === FT.GLOBALID || type === FT.XML) {
      r.u8(); const flags = r.u8(); f.nullable = (flags & 1) !== 0;
      if (type === FT.OBJECTID) f.nullable = false;
    } else if (type === FT.GEOMETRY) {
      r.u8(); const flags = r.u8(); f.nullable = (flags & 1) !== 0;
      const srsLen = r.u16();
      f.srs = buf.toString('utf16le', r.p, r.p + srsLen); r.p += srsLen;
      const gflags = r.u8();
      const hasM = (gflags & 2) !== 0; const hasZ = (gflags & 4) !== 0;
      f.xOrigin = r.f64(); f.yOrigin = r.f64(); f.xyScale = r.f64();
      if (hasM) { r.f64(); r.f64(); }
      if (hasZ) { r.f64(); r.f64(); }
      r.f64(); // xy tolerance
      if (hasM) r.f64();
      if (hasZ) r.f64();
      r.f64(); r.f64(); r.f64(); r.f64(); // extent
      // then optionally zmin/zmax/mmin/mmax, a zero byte, the grid count and grid sizes
      for (;;) {
        const save = r.p;
        if (buf[r.p] === 0 && buf.readUInt32LE(r.p + 1) >= 1 && buf.readUInt32LE(r.p + 1) <= 3) {
          r.p += 1; const g = r.u32(); r.p += 8 * g; break;
        }
        r.p = save + 8;
        if (r.p > buf.length) throw new Error('gdb: geometry field descriptor not understood');
      }
      f.hasZ = hasZ; f.hasM = hasM;
      geom = f;
    } else if (type === FT.RASTER) {
      throw new Error('gdb: raster fields are not supported');
    } else {
      throw new Error(`gdb: unknown field type ${type}`);
    }
    fields.push(f);
  }
  return { version, fields, geom };
}

function decodeGeometry(blob, f) {
  const r = new Reader(blob);
  const gt = r.vu();
  const base = gt & 0xff;
  const hasCurves = (gt & 0x20000000) !== 0;
  const X = (v) => v / f.xyScale + f.xOrigin;
  const Y = (v) => v / f.xyScale + f.yOrigin;
  if (base === 0) return null;
  if ([1, 9, 11, 21].includes(base)) { // point
    const x = r.vu() - 1; const y = r.vu() - 1;
    return { type: 'point', x: x / f.xyScale + f.xOrigin, y: y / f.xyScale + f.yOrigin };
  }
  const poly = [5, 15, 19, 25, 51].includes(base);
  const line = [3, 10, 13, 23, 50].includes(base);
  if (!poly && !line) throw new Error(`gdb: geometry type ${base} is not supported`);
  const nPoints = r.vu();
  if (nPoints === 0) return { type: poly ? 'polygon' : 'polyline', parts: [], curves: 0 };
  const nParts = r.vu();
  const nCurves = hasCurves ? r.vu() : 0;
  r.vu(); r.vu(); r.vu(); r.vu(); // bounding box
  const sizes = [];
  let used = 0;
  for (let i = 0; i < nParts - 1; i++) { const s = r.vu(); sizes.push(s); used += s; }
  sizes.push(nPoints - used);
  const parts = [];
  let dx = 0; let dy = 0;
  for (const s of sizes) {
    const pts = [];
    for (let i = 0; i < s; i++) {
      dx += r.vs(); dy += r.vs();
      pts.push([X(dx), Y(dy)]);
    }
    parts.push(pts);
  }
  const hasZ = (gt & 0x80000000) !== 0 || [13, 15, 19, 10].includes(base);
  const hasM = (gt & 0x40000000) !== 0 || [13, 15, 23, 25].includes(base);
  if (hasZ) for (let i = 0; i < nPoints; i++) r.vs();
  if (hasM) { if (blob[r.p] === 0x42) r.p++; else for (let i = 0; i < nPoints; i++) r.vs(); }
  // curve segments: the segment from vertex `start` to the next one is an arc / Bézier / elliptic arc whose
  // parameters are stored in map units (kept as stored; the caller linearizes)
  const curve_segments = [];
  for (let i = 0; i < nCurves; i++) {
    const start = r.vu(); const type = r.vu();
    if (type === 1) { const values = [r.f64(), r.f64()]; curve_segments.push({ start, type, values, bits: r.i32() }); }
    else if (type === 4) curve_segments.push({ start, type, values: [r.f64(), r.f64(), r.f64(), r.f64()] });
    else if (type === 5) { const values = [r.f64(), r.f64(), r.f64(), r.f64(), r.f64()]; curve_segments.push({ start, type, values, bits: r.i32() }); }
    else throw new Error(`gdb: curve segment type ${type} is not supported`);
  }
  return { type: poly ? 'polygon' : 'polyline', parts, curves: nCurves, curve_segments };
}

// buf: the .gdbtable bytes; tablx: the .gdbtablx bytes
export function readTable(buf, tablx) {
  const { fields, geom } = readFields(buf);
  const nBlocks = tablx.readUInt32LE(4);
  const nRows = tablx.readUInt32LE(8);
  const osz = tablx.readUInt32LE(12);
  if (nBlocks * 1024 < nRows || 16 + nBlocks * 1024 * osz > tablx.length) throw new Error('gdb: sparse .gdbtablx is not supported');
  const nullable = fields.filter((f) => f.nullable && f.type !== FT.OBJECTID);
  const flagBytes = Math.ceil(nullable.length / 8);
  function* rows() {
    for (let i = 0; i < nRows; i++) {
      const at = 16 + i * osz;
      let off = 0;
      for (let k = osz - 1; k >= 0; k--) off = off * 256 + tablx[at + k];
      if (!off) continue; // deleted row
      const r = new Reader(buf, off);
      const size = r.u32();
      const end = r.p + size;
      const flags = r.bytes(flagBytes);
      let ni = 0;
      const attributes = {}; let geometry = null;
      for (const f of fields) {
        if (f.type === FT.OBJECTID) { attributes[f.name] = i + 1; continue; }
        let isNull = false;
        if (f.nullable) { isNull = (flags[ni >> 3] & (1 << (ni & 7))) !== 0; ni++; }
        if (isNull) { if (f.type !== FT.GEOMETRY) attributes[f.name] = null; continue; }
        switch (f.type) {
          case FT.INT16: attributes[f.name] = r.i16(); break;
          case FT.INT32: attributes[f.name] = r.i32(); break;
          case FT.FLOAT32: attributes[f.name] = r.f32(); break;
          case FT.FLOAT64: attributes[f.name] = r.f64(); break;
          case FT.STRING: { const n = r.vu(); attributes[f.name] = r.b.toString('utf8', r.p, r.p + n); r.p += n; break; }
          case FT.DATETIME: { const d = r.f64(); attributes[f.name] = new Date(Date.UTC(1899, 11, 30) + Math.round(d * 86400000)).toISOString(); break; }
          case FT.DATE: { const d = r.f64(); attributes[f.name] = new Date(Date.UTC(1899, 11, 30) + Math.round(d * 86400000)).toISOString().slice(0, 10); break; }
          case FT.TIME: attributes[f.name] = r.f64(); break;
          case FT.DATETIME_OFFSET: { const d = r.f64(); const o = r.i16(); attributes[f.name] = { days_since_1899_12_30: d, utc_offset_minutes: o }; break; }
          case FT.INT64: attributes[f.name] = r.i64().toString(); break;
          case FT.GUID: case FT.GLOBALID: {
            const g = r.bytes(16); const h = (a, b) => Buffer.from(g.subarray(a, b)).reverse().toString('hex');
            attributes[f.name] = `{${h(0, 4)}-${h(4, 6)}-${h(6, 8)}-${g.subarray(8, 10).toString('hex')}-${g.subarray(10, 16).toString('hex')}}`.toUpperCase();
            break;
          }
          case FT.GEOMETRY: { const n = r.vu(); geometry = decodeGeometry(r.bytes(n), f); break; }
          case FT.BINARY: case FT.XML: { const n = r.vu(); r.p += n; attributes[f.name] = null; break; }
          default: throw new Error(`gdb: field type ${f.type}`);
        }
      }
      if (r.p > end) throw new Error(`gdb: row ${i + 1} overran its size`);
      yield { attributes, geometry };
    }
  }
  return { fields: fields.map((f) => ({ name: f.name, type: f.type })), srs: geom ? geom.srs : null, rows };
}

// The system catalog a00000001.gdbtable: table names by id (table file a<id as 8 hex digits>)
export function catalog(buf, tablx) {
  const out = [];
  for (const { attributes } of readTable(buf, tablx).rows()) out.push({ id: attributes.ID ?? attributes.OBJECTID, name: attributes.Name });
  return out;
}
export const tableFile = (id) => `a${id.toString(16).padStart(8, '0')}`;
