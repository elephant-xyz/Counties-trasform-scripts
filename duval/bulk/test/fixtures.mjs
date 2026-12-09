// Synthetic fixtures for the Duval raw-source tests: made-up names, streets, book/page numbers, amounts and parcel
// numbers (999xxxxxxxR), laid out like the raw DCPAO certified roll (pipe-delimited) and sales file (fixed width).
// No real records.
import { R1, R4, R5, R12, SALE } from '../handler.js';

export const URLS = {
  roll_2026: 'https://files.example.test/getContentAsset/aaaa/bbbb/DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-26.zip?language=en',
  roll_2025: 'https://files.example.test/getContentAsset/cccc/bbbb/DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-25.zip?language=en',
  sales: 'https://files.example.test/getContentAsset/dddd/bbbb/DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-11-02-2026.zip?language=en',
};

/** Puts named values (layout index map) into a field array. */
function place(fields, layout, values) {
  for (const [k, v] of Object.entries(values)) {
    if (!(k in layout)) throw new Error(`unknown field ${k}`);
    fields[layout[k]] = v == null ? '' : String(v);
  }
  return fields.join('|');
}

/** 00001 parcel record: 31 fields, defaults shaped like the roll (R1 positions). */
export function r00001(re, v = {}) {
  const f = ['00001', re, '01', '2S', '23E', '3401', 'N', '', '', '', 'FL', '', '0100', '00000', '', '', '', '417300.20', '1.00', '1', '1995',
    '0', '0', '0', '0', '0', '0', '0', 'GS', '0', '0.0000'];
  return place(f, R1, v);
}
export const r00002 = (re, seq, text) => `00002|${re}|${seq}|${text}`;
export const r00003 = (re, seq, name) => `00003|${re}|${seq}|${name}`;
/** 00004 site address (R4 positions); zip written like the roll: 5 digits, dash, 4 blanks when no plus-four. */
export function r00004(re, v = {}) {
  const f = ['00004', re, '0', '', '', '', '', 'JACKSONVILLE', '32210-    ', '1'];
  return place(f, R4, v);
}
/** 00005 building (R5 positions). */
export function r00005(re, v = {}) {
  const f = ['00005', re, '1', '0101', 'SFR 1 STORY', '01', '4', '03', '1990', '1990', '1.00', '100000', '1000'];
  return place(f, R5, v);
}
export const r00006 = (re, bldg, code, n, desc, pct = '1.00') => `00006|${re}|${bldg}|${code}|${n}|${n} ${desc}|${pct}`;
export const r00007 = (re, bldg, code, desc, n) => `00007|${re}|${bldg}|${code}|${desc}|${Number(n).toFixed(2)}`;
export const r00008 = (re, bldg, code, desc, gross, eff, heated) => `00008|${re}|${bldg}|${code}|${desc}|${gross}|${eff}|${heated}`;
/** 00012 land line (R12 positions). */
export function r00012(re, v = {}) {
  const f = ['00012', re, '0100', 'RES LD 1 UNIT PER LOT', 'RLD-60', 'A', '0.00', '0.00', '0.25', '19000.00', '0'];
  return place(f, R12, v);
}
export const r00015 = (re, seq, name, code, desc, amount) => `00015|${re}|${seq}|${name}|${code}|${desc}|1.00|${amount}|-1`;
export const r00017 = (re, seq, grantor, book, page, qual, vac, ins, insDesc, reason, reasonDesc, date, recorded, price) =>
  `00017|${re}|${seq}|${grantor}|${book}|${page}|${qual}|${vac}|${ins}|${insDesc}|${reason}|${reasonDesc}|${date}|${recorded}|${price}`;

/** Fixed-width text: each [col, value] padded to its SALE column width (price runs to the line end at column 145). */
function fixed(type, values) {
  let out = type;
  for (const [k, [s, e]] of Object.entries(SALE)) {
    const t = values[k] == null ? '' : String(values[k]);
    if (out.length !== s) throw new Error(`column ${k} starts at ${out.length}, not ${s}`);
    const w = e == null ? 11 : e - s;
    if (t.length > w) throw new Error(`${k} wider than ${w}`);
    out += t.padEnd(w, ' ');
  }
  return out;
}
/** Sales file 00003 record (one recorded instrument). parcel is written as the 11-char RE number plus a blank. */
export function s00003(re, v = {}) {
  return fixed('00003', { parcel: re, seq: '1', grantor: '', book: '', page: '', qualCode: '11', vacant: 'I', instrument: 'WD', reason: 'SA', date: '', recorded: '', price: '', ...v });
}
// The sales file's other record types (header / legal / site), shaped loosely like the archived file.
export const s00001 = (re, name) => `00001${re.padEnd(12)}012S233401  N${name.padEnd(50)}100 SAMPLE MAIL RD`.padEnd(200);
export const s00004 = (re, num, street, type) => `00004${re.padEnd(12)}${num.padEnd(13)}${street.padEnd(66)}${type.padEnd(25)}JACKSONVILLE`.padEnd(170);

