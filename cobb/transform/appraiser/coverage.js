#!/usr/bin/env node
// Field-inventory coverage proof for the Cobb qPublic transform
// (build-county-transform, reference/coverage-proof.md).
//
// usage: node cobb/tools/coverage.js <captures-dir> <transformed-dir> [--json out.json]
//   <captures-dir>     <PARID>.html report captures
//   <transformed-dir>  <PARID>.zip outputs of `elephant-cli transform`
//
// For every sample it enumerates every label/value pair, grid cell, owner line,
// notice button and media element on the report, then checks it against
// FIELD_MAP below:
//   lexicon   the value is in a lexicon entity of the class FIELD_MAP names
//   derived   the field was mapped to an enum or parsed (codes, names); the raw
//             text is in source_payload
//   payload   lexicon gap (class c): the value is in data/source_payload.ndjson only
//   missing   the value is not where FIELD_MAP says, or the field is not in
//             FIELD_MAP at all (class a: extractor bug or unreviewed field)
// Values are compared normalized (case, whitespace, $ and thousands separators,
// M/D/YYYY dates also as YYYY-MM-DD). Boilerplate modules (appeal instructions,
// map, recent-sales search form, tax links) carry no parcel facts and are skipped.
// Exit code 1 when anything is missing. Needs cheerio on NODE_PATH.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const cheerio = require("cheerio");

const SKIP_SECTIONS = /^(Assessment Appeals Process|Map|Recent Qualified Sales|Tax Information)$/;
const txt = (s) => (s == null ? "" : String(s)).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

// kind: lexicon | positive (lexicon when > 0, else payload) | derived | gap
const OWNER_NAME = { kind: "derived", classes: ["person", "company"], note: "parsed into person/company on the sale that made the owner" };
const FIELD_MAP = {
  "Composite Summary: ParcelNumber": { kind: "lexicon", classes: ["property", "parcel"] },
  "Composite Summary: PropertyAddress": { kind: "lexicon", classes: ["address"] },
  "Composite Summary: Class": { kind: "derived", classes: ["property"], note: "class code and land-use description -> property_type/usage" },
  "Composite Summary: Acres": { kind: "positive", classes: ["lot"] },
  "Composite Summary: LandSquareFootage": { kind: "positive", classes: ["lot"] },
  "Composite Summary: Neighborhood": { kind: "gap", note: "neighborhood code and name" },
  "Composite Summary: TaxDistrict": { kind: "derived", classes: ["tax_jurisdiction"], note: "district name -> tax_jurisdiction" },
  "Composite Summary: SubdivisionName": { kind: "lexicon", classes: ["property"] },
  "Owner: sprLnkOwnerName1_lnkUpmSearchLinkSuppressed_lblSearch": OWNER_NAME,
  "Owner: sprLnkOwnerName1_lnkUpmSearchLinkSuppressed_lnkSearch": OWNER_NAME,
  "Owner: sprLblOwnerName2_lblSuppressed": { kind: "derived", classes: ["person", "company"], note: "name continuation, second owner, or C/O line" },
  "Owner: lblAddress1": { kind: "derived", classes: ["mailing_address"], note: "owner mailing address, linked when an owner entity is written" },
  "Owner: lblAddress2": { kind: "derived", classes: ["mailing_address"] },
  "Owner: lblCityStZip": { kind: "derived", classes: ["mailing_address"] },
  "Owner: lblUpdated": { kind: "gap", note: "owner info last-updated date" },
  "Appraised Values: Year": { kind: "lexicon", classes: ["tax"] },
  "Appraised Values: Property Class": { kind: "derived", classes: ["property"], note: "per-year digest class; the current year classifies the property" },
  "Appraised Values: LUC": { kind: "derived", classes: ["property"], note: "per-year land use code; the current year classifies the property" },
  "Appraised Values: Appraised Land": { kind: "lexicon", classes: ["tax"] },
  "Appraised Values: Appraised Building Value": { kind: "lexicon", classes: ["tax"] },
  "Appraised Values: Total Appraised Value": { kind: "lexicon", classes: ["tax"] },
  "Assessed Values: Year": { kind: "lexicon", classes: ["tax"] },
  "Assessed Values: Assessed Land": { kind: "gap", note: "assessed (40%) land value; tax has no assessed-land field" },
  "Assessed Values: Assessed Building Value": { kind: "gap", note: "assessed (40%) building value; tax has no assessed-building field" },
  "Assessed Values: Total Assessed Value": { kind: "lexicon", classes: ["tax"] },
  "Residential Improvement Information: Card": { kind: "lexicon", classes: ["layout"] },
  "Residential Improvement Information: Stories": { kind: "positive", classes: ["structure"] },
  "Residential Improvement Information: Exterior Wall": { kind: "derived", classes: ["structure"] },
  "Residential Improvement Information: Style": { kind: "derived", classes: ["structure", "property"] },
  "Residential Improvement Information: Basement": { kind: "derived", classes: ["structure"] },
  "Residential Improvement Information: Res Sq Ft": { kind: "positive", classes: ["layout", "property"] },
  "Residential Improvement Information: Rec Room": { kind: "positive", classes: ["layout"] },
  "Residential Improvement Information: Finished Bsmt Sqft": { kind: "positive", classes: ["structure"] },
  "Residential Improvement Information: Year Built": { kind: "positive", classes: ["layout", "property"] },
  "Residential Improvement Information: Total Rooms": { kind: "gap", note: "total room count (bedrooms and baths become layouts; other rooms are not itemized)" },
  "Residential Improvement Information: Bedrooms": { kind: "derived", classes: ["layout"], note: "one Bedroom layout each" },
  "Residential Improvement Information: Bathrooms": { kind: "derived", classes: ["layout"], note: "one Full Bathroom layout each" },
  "Residential Improvement Information: Half Bathrooms": { kind: "derived", classes: ["layout"], note: "one Half Bathroom layout each" },
  "Residential Improvement Information: Fireplaces": { kind: "gap", note: "fireplace count" },
  "Residential Improvement Information: Att Garage Sq Ft": { kind: "positive", classes: ["layout"] },
  "Residential Improvement Information: Bsmt Garage (# of Cars)": { kind: "gap", note: "basement garage car count" },
  "Commercial Improvement Information: Card": { kind: "lexicon", classes: ["layout"] },
  "Commercial Improvement Information: Year Built": { kind: "positive", classes: ["layout", "property"] },
  "Commercial Improvement Information: Structure": { kind: "gap", note: "commercial structure type code" },
  "Commercial Improvement Information: Sqft": { kind: "positive", classes: ["layout"] },
  "Commercial Improvement Information: Structure Test": { kind: "gap", note: "commercial structure type description" },
  "Accessory Information: Description": { kind: "derived", classes: ["layout", "lot"], note: "space layout or lot paving/fencing; others raw" },
  "Accessory Information: Year Built": { kind: "derived", classes: ["layout", "lot"] },
  "Accessory Information: Area": { kind: "derived", classes: ["layout", "lot"] },
  "Additions: Line": { kind: "gap", note: "sketch line number" },
  "Additions: Lower": { kind: "derived", classes: ["layout"], note: "space codes -> layouts; building-section codes raw" },
  "Additions: First": { kind: "derived", classes: ["layout"] },
  "Additions: Second": { kind: "derived", classes: ["layout"] },
  "Additions: Third": { kind: "derived", classes: ["layout"] },
  "Additions: Area": { kind: "derived", classes: ["layout"] },
  "Permits: Date": { kind: "lexicon", classes: ["property_improvement"] },
  "Permits: Number": { kind: "lexicon", classes: ["property_improvement"] },
  "Permits: Amount": { kind: "gap", note: "permit job value; property_improvement.fee is a fee, not a valuation" },
  "Permits: Purpose": { kind: "derived", classes: ["property_improvement"] },
  "Sales Information: Sale Date": { kind: "lexicon", classes: ["sales_history"] },
  "Sales Information: Sale Price": { kind: "lexicon", classes: ["sales_history"] },
  "Sales Information: Instrument": { kind: "derived", classes: ["deed"] },
  "Sales Information: Deed Book": { kind: "lexicon", classes: ["deed"] },
  "Sales Information: Deed Page": { kind: "lexicon", classes: ["deed"] },
  "Sales Information: Sales Validity": { kind: "derived", classes: ["sales_history"] },
  "Sales Information: Grantor": { kind: "gap", note: "seller; the County group has no sale-to-seller edge" },
  "Sales Information: Grantee": { kind: "derived", classes: ["person", "company"] },
  "Sales Information: Recording URL": { kind: "lexicon", classes: ["file"] },
  "Appeals: Tax Year": { kind: "gap", note: "assessment appeal" },
  "Appeals: Property Type": { kind: "gap", note: "assessment appeal" },
  "Appeals: Status": { kind: "gap", note: "assessment appeal" },
  "Notice of Assessment: notice": { kind: "gap", note: "annual notice PDF (signed, expiring URL); the year list is kept" },
  "Photos: photos count": { kind: "gap", note: "photos (signed, expiring URLs; images not captured)" },
  "Sketches: sketches count": { kind: "gap", note: "building sketch (signed, expiring URL; image not captured)" },
};

function norm(v) {
  const s = txt(v).toUpperCase();
  if (!s) return [];
  const out = new Set([s]);
  const num = s.replace(/[$,]/g, "");
  if (/^-?\d+(\.\d+)?$/.test(num)) out.add(String(parseFloat(num)));
  const d = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (d) out.add(`${d[3]}-${d[1].padStart(2, "0")}-${d[2].padStart(2, "0")}`);
  return [...out];
}

// Minimal ZIP reader (stored/deflated entries) so the tool needs no unzip.
function readZip(file) {
  const buf = fs.readFileSync(file);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd -= 1;
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nlen = buf.readUInt16LE(off + 28);
    const xlen = buf.readUInt16LE(off + 30);
    const clen = buf.readUInt16LE(off + 32);
    const lho = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nlen).toString("utf8");
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const data = buf.slice(start, start + csize);
    files[name] = method === 0 ? data : zlib.inflateRawSync(data);
    off += 46 + nlen + xlen + clen;
  }
  return files;
}

function collectValues(obj, set) {
  if (obj == null) return;
  if (typeof obj === "object") {
    Object.values(obj).forEach((v) => collectValues(v, set));
    return;
  }
  norm(obj).forEach((n) => set.add(n));
}

function inventory(html) {
  const $ = cheerio.load(html);
  const items = [];
  const add = (section, field, value) => {
    const v = txt(value);
    if (v) items.push({ section, field, value: v });
  };
  $('section[id$="_mSection"]').each((i, s) => {
    const title = txt($(s).find(".title").first().text());
    if (SKIP_SECTIONS.test(title)) return;
    const sec = title.split(" - ")[0];
    const body = $(s).find(".module-content").first();
    body.find("table.tabular-data-two-column tr").each((j, tr) => {
      const cells = $(tr).children("th,td");
      if (cells.length >= 2) add(sec, txt($(cells[0]).text()), $(cells[cells.length - 1]).text());
    });
    body.find("table.tabular-data").each((j, t) => {
      const headers = $(t).find("thead tr").first().children("th,td").map((k, c) => txt($(c).text())).get();
      $(t)
        .find("tbody tr")
        .each((k, tr) => {
          $(tr)
            .children("th,td")
            .each((m, c) => {
              const h = headers[m] || `col${m}`;
              if (h === "Recording") return; // link text; the URL is checked below
              add(sec, h, $(c).text());
            });
          $(tr)
            .find("a[href]")
            .each((m, a) => {
              const href = $(a).attr("href");
              if (/cobbsuperiorcourtclerk/i.test(href)) add(sec, "Recording URL", href);
            });
        });
    });
    if (sec === "Owner") {
      body.find("span[id], a[id]").each((j, el) => {
        const id = $(el).attr("id").replace(/^ctlBodyPane_ctl\d+_ctl01_/, "");
        let v = txt($(el).text());
        if (/lblUpdated/.test(id)) v = (v.match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [""])[0];
        add(sec, id, v);
      });
    }
    if (sec === "Notice of Assessment") body.find("input[value]").each((j, el) => add(sec, "notice", $(el).attr("value")));
    if (sec === "Photos" || sec === "Sketches") {
      const n = body.find("img").length;
      if (n) add(sec, `${sec.toLowerCase()} count`, String(n));
    }
  });
  return items;
}

function main() {
  const [capDir, outDir] = process.argv.slice(2);
  const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;
  const report = { samples: [], gaps: {}, derived: {}, missing: {} };
  fs.readdirSync(outDir)
    .filter((f) => f.endsWith(".zip"))
    .sort()
    .forEach((zf) => {
      const pid = zf.replace(/\.zip$/, "");
      const html = fs.readFileSync(path.join(capDir, `${pid}.html`), "utf8");
      const files = readZip(path.join(outDir, zf));
      const byClass = {};
      const pay = new Set();
      Object.entries(files).forEach(([name, data]) => {
        const base = name.split("/").pop();
        if (base.endsWith(".ndjson")) {
          data
            .toString("utf8")
            .split("\n")
            .filter(Boolean)
            .forEach((l) => collectValues(JSON.parse(l), pay));
        } else if (base.endsWith(".json") && !/^(relationship|address_has_parcel|bafkrei)/.test(base) && !/^(property_seed|unnormalized_address)\.json$/.test(base)) {
          const cls = base.replace(/(_\d+)?\.json$/, "").replace(/^tax_\d{4}$/, "tax");
          byClass[cls] = byClass[cls] || new Set();
          collectValues(JSON.parse(data.toString("utf8")), byClass[cls]);
        }
      });
      const inClasses = (keys, classes, contains) =>
        classes.some((c) => byClass[c] && keys.some((k) => byClass[c].has(k) || (contains && [...byClass[c]].some((v) => v.includes(k)))));
      const counts = { total: 0, lexicon: 0, derived: 0, payload: 0, missing: 0 };
      inventory(html).forEach((it) => {
        counts.total += 1;
        const key = `${it.section}: ${it.field}`;
        const rule = FIELD_MAP[key];
        const keys = norm(it.value);
        const inPay = keys.some((k) => pay.has(k));
        const miss = (why) => {
          counts.missing += 1;
          (report.missing[key] = report.missing[key] || []).push(`${pid} (${why})`);
        };
        if (!rule) return miss("unclassified field");
        const num = parseFloat(it.value.replace(/[$,]/g, ""));
        if (rule.kind === "lexicon" || (rule.kind === "positive" && num > 0)) {
          if (inClasses(keys, rule.classes, false)) counts.lexicon += 1;
          else miss(`value not in ${rule.classes.join("/")}`);
        } else if (rule.kind === "positive") {
          if (inPay) counts.payload += 1;
          else miss("zero value not in source_payload");
        } else if (rule.kind === "derived") {
          if (!inPay) return miss("raw value not in source_payload");
          if (inClasses(keys, rule.classes, true)) counts.lexicon += 1;
          else counts.derived += 1;
          report.derived[key] = rule.note || "";
        } else {
          if (!inPay) return miss("gap value not in source_payload");
          counts.payload += 1;
          report.gaps[key] = rule.note || "";
        }
      });
      report.samples.push({ parcel: pid, ...counts });
    });
  console.log("parcel        total lexicon derived payload missing");
  const tot = { total: 0, lexicon: 0, derived: 0, payload: 0, missing: 0 };
  report.samples.forEach((s) => {
    Object.keys(tot).forEach((k) => (tot[k] += s[k]));
    console.log(`${s.parcel} ${[s.total, s.lexicon, s.derived, s.payload, s.missing].map((v) => String(v).padStart(7)).join(" ")}`);
  });
  console.log(`ALL         ${[tot.total, tot.lexicon, tot.derived, tot.payload, tot.missing].map((v) => String(v).padStart(7)).join(" ")}`);
  report.totals = tot;
  console.log("\nlexicon gaps (value kept in source_payload only):");
  Object.entries(report.gaps)
    .sort()
    .forEach(([k, v]) => console.log(`  ${k} -- ${v}`));
  console.log("\nmissing (extractor bug or unclassified field):");
  const miss = Object.entries(report.missing);
  if (!miss.length) console.log("  none");
  miss.forEach(([k, v]) => console.log(`  ${v.length}\t${k}\t${v.slice(0, 3).join("; ")}`));
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
  process.exitCode = miss.length ? 1 : 0;
}

main();
