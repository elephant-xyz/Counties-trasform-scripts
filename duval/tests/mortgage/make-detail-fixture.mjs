#!/usr/bin/env node
/**
 * Build the clerk-parse fixture from one captured Acclaim detail page (raw/detail/<n>.html.gz):
 * keep only the instrument-number input and the labelled detail rows, drop every other
 * hidden input and script (session-bound tokens), and replace party names with placeholders
 * (BORROWER n / LENDER n; MERS kept as the public registry it is). Writes
 * duval/fixtures/mortgage/detail-<instrument>.html.
 *
 * Usage: node make-detail-fixture.mjs <raw/detail/<instrument>.html.gz>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDetail } from "../../mortgage/clerk-parse.mjs";

const html = gunzipSync(readFileSync(process.argv[2])).toString("utf8");
const facts = parseDetail(html);
const start = html.indexOf('<div class="detailLabel"');
const endHr = html.lastIndexOf("<hr");
let section = html.slice(start, html.indexOf(">", endHr) + 1).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<input[^>]*>/g, "");
const MERS = /MORTGAGE ELECTRONIC REGISTRATION/i;
const replace = (names, label) => names.forEach((n, i) => { if (!MERS.test(n)) section = section.split(n).join(`${label} ${i + 1}`); });
replace(facts.grantors, "BORROWER");
replace(facts.grantees, "LENDER");
const out = `<!-- Fixture: Duval Clerk (Acclaim) detail page, instrument ${facts.instrumentNumber}, party names replaced, tokens removed -->
<input type="hidden" id="hdnInstrumentNumber" value="${facts.instrumentNumber}" />
${section}
`;
const dest = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "mortgage", `detail-${facts.instrumentNumber}.html`);
writeFileSync(dest, out);
console.log(JSON.stringify({ dest: dest.split("/").slice(-3).join("/"), bytes: Buffer.byteLength(out) }));
