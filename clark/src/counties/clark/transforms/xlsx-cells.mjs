// Minimal offline .xlsx reader: cells placed by their A1 reference (empty cells do not shift
// columns), shared and inline strings, sheets resolved through workbook relationships.
import { execFileSync } from "node:child_process";

const unz = (file, member) => execFileSync("unzip", ["-p", file, member], { maxBuffer: 1 << 28 }).toString("utf8");
const ent = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&");
const text = (xml) => ent([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
const col = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export function readSheets(file) {
  let shared = [];
  try { shared = [...unz(file, "xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => text(m[1])); } catch {}
  const wb = unz(file, "xl/workbook.xml");
  const rels = Object.fromEntries([...unz(file, "xl/_rels/workbook.xml.rels").matchAll(/<Relationship ([^>]*)\/>/g)].map((m) => [m[1].match(/Id="([^"]+)"/)[1], m[1].match(/Target="([^"]+)"/)[1]]));
  const out = [];
  for (const m of wb.matchAll(/<sheet ([^>]*)\/>/g)) {
    const name = ent(m[1].match(/name="([^"]*)"/)[1]);
    const rid = m[1].match(/r:id="([^"]+)"/)[1];
    const target = rels[rid].replace(/^\/?xl\//, "").replace(/^\//, "");
    const xml = unz(file, `xl/${target}`);
    const rows = [];
    for (const r of xml.matchAll(/<row ([^>]*)>([\s\S]*?)<\/row>/g)) {
      const rn = Number(r[1].match(/r="(\d+)"/)?.[1]);
      const cells = [];
      for (const c of r[2].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = c[1].match(/r="([A-Z]+\d+)"/)?.[1];
        const t = c[1].match(/t="([^"]+)"/)?.[1];
        const body = c[2] ?? "";
        const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let val = t === "s" ? shared[Number(v)] : t === "inlineStr" ? text(body) : v != null ? ent(v) : "";
        cells[ref ? col(ref) : cells.length] = val ?? "";
      }
      rows.push({ row: rn, cells: Array.from(cells, (x) => x ?? "") });
    }
    out.push({ name, rows });
  }
  return out;
}
