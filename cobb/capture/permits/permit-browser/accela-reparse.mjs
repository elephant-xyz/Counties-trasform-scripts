#!/usr/bin/env node
/**
 * Re-parse saved Accela CapDetail pages (raw/detail/<capID>.html) of v1
 * detail records with the v2 parser (owner, applicant, work location, all
 * licensed professionals, ConstructionValue, inspections when the saved page
 * had them). No network. Appends the updated records (last write wins).
 * Run only while cobb-permit-browser-harvest is stopped (same records file).
 *
 *   node capture/permits/permit-browser/accela-reparse.mjs [--dry-run 1]
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { applyDetail, parseDetailHtml } from "./accela.mjs";
import { PortalStore } from "./common.mjs";
import { readLatestJsonl } from "./snapshot.mjs";

const dry = process.argv.includes("--dry-run");
const store = new PortalStore("accela");
const latest = await readLatestJsonl(store.recordsPath);
const out = [];
const stats = { v1: 0, missingHtml: 0, withInspections: 0, owners: 0, extraLps: 0 };
for (const r of latest.values()) {
  if (!r.detailDone || r.detailVersion >= 2) continue;
  stats.v1 += 1;
  const file = path.join(store.dir, "raw/detail", `${r.sourceRecordId}.html`);
  if (!existsSync(file)) {
    stats.missingHtml += 1;
    continue;
  }
  const d = parseDetailHtml(readFileSync(file, "utf8"));
  // v1 saved the page before its inspection postback returned: rows present
  // means they loaded; none means unknown, not "no inspections".
  const loaded = (d.inspectionsCompleted?.length ?? 0) > 0;
  const next = applyDetail(r, d, r.detailUrl, { inspectionsLoaded: loaded, fetchedAt: r.detailAt });
  next.reparsedAt = new Date().toISOString();
  next.reparsedFrom = `raw/detail/${r.sourceRecordId}.html (v1 fetch)`;
  if (loaded) stats.withInspections += 1;
  if (next.owner) stats.owners += 1;
  stats.extraLps += Math.max(0, next.contractors.length - 1);
  out.push(next);
}
if (!dry) store.appendRecords(out);
console.log(JSON.stringify({ dry, appended: dry ? 0 : out.length, ...stats }));
