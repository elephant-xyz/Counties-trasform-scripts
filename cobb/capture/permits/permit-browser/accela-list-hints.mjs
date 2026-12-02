#!/usr/bin/env node
/**
 * Offline (zero requests): add the provisional `typeHint` (capID1 group +
 * "Project Name" work label, see listTypeHint in accela.mjs) to Accela list
 * rows saved before 2026-11-30, when the list phase started writing it. The
 * COBBCO list grid has no Record Type column (Date, Building Number, Project
 * Name, Address, Status, Action, Short Notes) and raw list pages were never
 * saved, so this is all the list can give. Detailed records keep their real
 * permitType; their hint is scored against it.
 * Run only while cobb-permit-browser-harvest is stopped (same records file).
 *
 *   node capture/permits/permit-browser/accela-list-hints.mjs [--dry-run]
 */
import { listTypeHint } from "./accela.mjs";
import { PortalStore } from "./common.mjs";
import { readLatestJsonl } from "./snapshot.mjs";

const dry = process.argv.includes("--dry-run");
const store = new PortalStore("accela");
const latest = await readLatestJsonl(store.recordsPath);

/** Detail Record Type -> the same work vocabulary as the hint. */
function detailWork(type) {
  const t = String(type ?? "");
  const parts = t.split("/");
  if (parts.length >= 3 && parts[0] === "Building") return { "Basement Finish": "Basement Finish", "New Home": "New Home" }[parts[2]] ?? parts[2];
  const m = /^(?:Residential|COMMERCIAL) - ([^-]+?)(?: - |$)/i.exec(t);
  if (m) return m[1].trim().replace(/^Remodel$/i, "Renovation");
  if (/Plan Revision/i.test(t)) return "Plan Revision";
  return null;
}

const out = [];
const stats = { records: latest.size, listRows: 0, hinted: 0, withGroup: 0, withWork: 0, alreadyHinted: 0, scored: 0, workAgree: 0, workDisagree: 0, workMissing: 0 };
const confusion = {};
for (const r of latest.values()) {
  const hint = listTypeHint(r.raw ?? {}, r.sourceRecordId);
  if (r.detailDone) {
    const want = detailWork(r.permitType);
    if (want) {
      stats.scored += 1;
      if (!hint?.work) stats.workMissing += 1;
      else if (hint.work === want) stats.workAgree += 1;
      else {
        stats.workDisagree += 1;
        const k = `${hint.work} -> ${want}`;
        confusion[k] = (confusion[k] ?? 0) + 1;
      }
    }
    continue; // the detail's Record Type is authoritative; leave detailed records as they are
  }
  stats.listRows += 1;
  if (r.typeHint) {
    stats.alreadyHinted += 1;
    continue;
  }
  if (!hint) continue;
  stats.hinted += 1;
  if (hint.group) stats.withGroup += 1;
  if (hint.work) stats.withWork += 1;
  out.push({ ...r, typeHint: hint, typeHintAt: new Date().toISOString() });
}
if (!dry) store.appendRecords(out);
const top = Object.entries(confusion).sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log(JSON.stringify({ dry, appended: dry ? 0 : out.length, ...stats, workPrecision: +(stats.workAgree / Math.max(1, stats.workAgree + stats.workDisagree)).toFixed(3), workRecall: +(stats.workAgree / Math.max(1, stats.scored)).toFixed(3), topConfusions: top }, null, 1));
