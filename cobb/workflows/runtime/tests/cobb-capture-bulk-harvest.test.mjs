import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  classifyPage,
  hasSummarySection,
  multiValueQueryString,
  reportUrl,
  TRIM_SELECTOR,
  trimReport,
} from "../src/counties/cobb/capture.mjs";
import { requirePermitProfile } from "../src/counties/permit-profiles.mjs";
import { harvestPermitProperty } from "../src/permits/harvest.mjs";

// Synthetic fixtures only: no captured county page or real address.

describe("Cobb qPublic capture helpers", () => {
  it("builds the report request the transform records as provenance", () => {
    expect(reportUrl("01234567890")).toBe(
      "https://qpublic.schneidercorp.com/Application.aspx?AppID=1051&LayerID=23951&PageTypeID=4&PageID=9969&KeyValue=01234567890",
    );
    expect(multiValueQueryString("01234567890")).toEqual({
      AppID: ["1051"],
      LayerID: ["23951"],
      PageTypeID: ["4"],
      PageID: ["9969"],
      KeyValue: ["01234567890"],
    });
  });

  it("tells a real report from a blank shell and a challenge page", () => {
    const heading = (title) => `<span id="ctlBodyPane_ctl03_lblName" class="title" role="heading">${title}</span>`;
    expect(hasSummarySection(`<html>${heading("Composite Summary")}${heading("Owner")}</html>`)).toBe(true);
    expect(hasSummarySection(`<html><a>Composite Summary</a>${heading("Map")}</html>`)).toBe(false);
    expect(classifyPage({ title: "Just a moment...", html: "<div id=cf-chl-widget></div>" })).toBe("challenge");
    expect(classifyPage({ title: "qPublic - Cobb County, GA - Report", html: "<p>loading</p>" })).toBe("not-ready");
    expect(classifyPage({ title: "qPublic - Cobb County, GA - Report: 01234567890", html: "<p>half</p>" })).toBe("partial-report");
  });

  // Page chrome around the report: scripts (one holding a literal "</main>"),
  // navigation, a footer, and a decoy module outside main#maincontent.
  const module = (n, title) =>
    `<section id="ctlBodyPane_ctl${n}_mSection" class="module"><header><div class="title">${title}</div></header>` +
    `<div class="module-content"><table class="tabular-data-two-column"><tbody><tr><th>A &amp; B</th><td>1&nbsp;2</td></tr></tbody></table></div></section>`;
  const main = `<main id="maincontent" role="main"><script>var s = "</main>";</script>${module("03", "Composite Summary")}${module("07", "Owner")}</main>`;
  const fullPage = (inner) =>
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Report: 01234567890 &amp; more</title><script>var t = "<main id=\\"maincontent\\">";</script></head>` +
    `<body><form id="form1"><nav><section id="ctlBodyPane_ctl99_mSection"><div class="title">Composite Summary</div></section></nav>${inner}<footer>x</footer></form><script>${"x".repeat(5000)}</script></body></html>`;

  it("trims the report to <title> + main#maincontent, copied verbatim", () => {
    const html = fullPage(main);
    const trimmed = trimReport(html);
    expect(TRIM_SELECTOR).toBe("main#maincontent");
    expect(trimmed).toEqual({
      ok: true,
      sections: 2,
      html: `<!doctype html><html><head><title>Report: 01234567890 &amp; more</title></head><body>${main}</body></html>`,
    });
    // Trimming a trimmed report changes nothing.
    expect(trimReport(trimmed.html).html).toBe(trimmed.html);
    expect(Buffer.byteLength(trimmed.html)).toBeLessThan(Buffer.byteLength(html));
  });

  it("fails the trim when main#maincontent is missing or holds no report module", () => {
    expect(trimReport(fullPage(`<div id="maincontent">${module("03", "Composite Summary")}</div>`))).toEqual({
      ok: false,
      reason: "no main#maincontent",
    });
    expect(trimReport(fullPage(`<main id="maincontent"><section id="other_mSection"></section></main>`))).toEqual({
      ok: false,
      reason: "main#maincontent has no ctlBodyPane report modules",
    });
    // An unclosed main (closed implicitly by </form> or the end of input) is
    // not a browser serialization; never guess where it ends.
    for (const html of [
      fullPage(`<main id="maincontent">${module("03", "Composite Summary")}`),
      `<html><body><main id="maincontent">${module("03", "Composite Summary")}`,
    ]) {
      expect(trimReport(html)).toEqual({ ok: false, reason: "main#maincontent is not closed in the captured document" });
    }
  });
});

function syntheticRecord({ parcel, jurisdictionKey, permitNumber, id }) {
  return {
    property_improvement_id: id,
    property_id: null,
    parcel_identifier: parcel,
    permit_number: permitNumber,
    improvement_type: "Reroof",
    improvement_status: null,
    improvement_action: null,
    permit_issue_date: "2025-03-04",
    application_received_date: null,
    final_inspection_date: null,
    permit_close_date: null,
    completion_date: null,
    expiration_date: null,
    opened_date: null,
    source_system: "synthetic_permits",
    county_name: "Cobb",
    project_description: null,
    description: "Reroof",
    estimated_job_value: null,
    fee: null,
    schemaVersion: "elephant.normalized-permit-record.v1",
    countyKey: "cobb",
    jurisdictionKey,
    sourceRecordId: permitNumber,
    sourceUrl: "https://example.invalid/permits",
    requestedParcelIdentifier: parcel,
    requestedPropertyId: null,
    workAddress: "1 EXAMPLE ST",
    isRoofPermit: true,
    contractors: [],
    inspections: [],
    relatedRecords: [],
    sourcePayload: { linkResolution: null },
  };
}

async function writeBulk(bulkDir, subdir, jurisdictionKey, routeKey, records) {
  await mkdir(path.join(bulkDir, subdir), { recursive: true });
  await writeFile(
    path.join(bulkDir, subdir, "linked-permits.jsonl"),
    records.map((record) => JSON.stringify(record)).join("\n") + "\n",
  );
  await writeFile(
    path.join(bulkDir, subdir, "summary.json"),
    JSON.stringify({ jurisdictionKey, routeKey, adapterKey: "synthetic", snapshotSha256: "0".repeat(64) }),
  );
}

describe("PermitHarvest bulk-linked path", () => {
  const profile = requirePermitProfile("cobb");
  let root;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("reads a parcel's linked records from the bulk snapshot, including a blocked primary's public route", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "cobb-bulk-"));
    const bulkDir = path.join(root, "bulk");
    await writeBulk(bulkDir, "county-gis-extract", "cobb-unincorporated", "county-gis-extract", [
      syntheticRecord({ parcel: "11111111111", jurisdictionKey: "cobb-unincorporated", permitNumber: "2025-000002", id: "b".repeat(32) }),
      syntheticRecord({ parcel: "11111111111", jurisdictionKey: "cobb-unincorporated", permitNumber: "2025-000001", id: "a".repeat(32) }),
      syntheticRecord({ parcel: "22222222222", jurisdictionKey: "cobb-unincorporated", permitNumber: "2025-000003", id: "c".repeat(32) }),
    ]);
    const outputDir = path.join(root, "job");
    const row = { parcel_identifier: "11111111111", property_id: null, city: "UNINCORPORATED COBB", situs_address: null };
    const options = { bulkLinkedDir: bulkDir, bulkSnapshotDir: bulkDir };
    const first = await harvestPermitProperty({ row, profile, outputDir, jobId: "t", adapterOptions: options });
    expect(first.status).toMatchObject({ status: "done", permitCount: 2, jurisdictionKey: "cobb-unincorporated" });
    expect(first.records.map((record) => record.permit_number)).toEqual(["2025-000001", "2025-000002"]);
    expect(first.resumed).toBe(false);
    const again = await harvestPermitProperty({ row, profile, outputDir, jobId: "t", adapterOptions: options });
    expect(again.resumed).toBe(true);

    const none = await harvestPermitProperty({
      row: { ...row, parcel_identifier: "33333333333" },
      profile,
      outputDir,
      jobId: "t",
      adapterOptions: options,
    });
    expect(none.status).toMatchObject({ status: "done", permitCount: 0 });
  });

  it("falls back to the jurisdiction status when no bulk snapshot exists", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "cobb-bulk-"));
    const result = await harvestPermitProperty({
      row: { parcel_identifier: "11111111111", property_id: null, city: "MARIETTA", situs_address: null },
      profile,
      outputDir: path.join(root, "job"),
      jobId: "t",
      adapterOptions: { bulkLinkedDir: path.join(root, "bulk") },
    });
    expect(result.status.status).toBe("blocked");
    const raw = JSON.parse(await readFile(path.join(root, "job", "raw", "marietta", (await import("node:fs")).readdirSync(path.join(root, "job", "raw", "marietta"))[0]), "utf8"));
    expect(raw.failures[0].classification).toBe("blocked");
  });
});
