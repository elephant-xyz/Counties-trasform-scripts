import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import AdmZip from "adm-zip";
import { beforeAll, describe, expect, it } from "vitest";

import { SCHEMAS, classifyParcel, countyPermits, main, normalizePermitNumber } from "../bin/build-permit-group.mjs";
import profile, { accelaType, arcgisRequest } from "../bin/permit-group-profiles/cobb.mjs";

const fx = JSON.parse(readFileSync(new URL("./fixtures/permit-group/fixture.json", import.meta.url), "utf8"));
const JOB = "fixture-job";

function zipOf(files) {
  const z = new AdmZip();
  for (const [name, body] of Object.entries(files)) z.addFile(name, Buffer.from(JSON.stringify(body)));
  return z.toBuffer();
}
const w = (file, body) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

/** Lay the fixture out as a runtime data dir. */
function dataDir() {
  const root = mkdtempSync(path.join(tmpdir(), "permit-group-"));
  const permits = `artifacts/permits/cobb/${JOB}`;
  for (const [parcel, p] of Object.entries(fx.parcels)) {
    const extracted = `${permits}/extracted/${p.jurisdiction}/${parcel}.json`;
    const raw = `${permits}/raw/${p.jurisdiction}/${parcel}.json`;
    w(path.join(root, extracted), { records: p.records });
    w(path.join(root, raw), { mode: "bulk-linked", bulkSources: p.bulk });
    w(path.join(root, permits, "status", `${parcel}.json`), {
      parcel_id: parcel,
      jurisdictionKey: p.jurisdiction,
      adapterKey: p.adapter,
      permits: p.records.map((r) => ({ sourceRecordId: r.sourceRecordId, permitNumber: r.permit_number, link: "linked" })),
      artifacts: { raw, extracted },
    });
    const zip = zipOf(fx.countyFiles[parcel]);
    w(path.join(root, "artifacts/appraisal/cobb", JOB, parcel, "transformed.zip"), zip);
    w(path.join(root, "groups/cobb", JOB, "county", `${parcel}.zip`), zip);
  }
  const bulk = path.join(root, "artifacts/permits/cobb/bulk/mableton");
  w(path.join(bulk, "snapshot.json"), fx.mabletonSnapshot);
  w(path.join(bulk, "raw/search-skip-000000.json"), fx.mabletonPage);
  return root;
}

const readZip = (file) =>
  Object.fromEntries(new AdmZip(file).getEntries().map((e) => [e.entryName, e.getData().toString("utf8")]));

describe("build-permit-group helpers", () => {
  it("normalizes permit numbers by trim + uppercase", () => {
    expect(normalizePermitNumber(" 24pdr-00010 ")).toBe("24PDR-00010");
    expect(normalizePermitNumber("  ")).toBeNull();
    expect(normalizePermitNumber(null)).toBeNull();
  });

  it("maps Accela types and ArcGIS query URLs", () => {
    expect(accelaType("Residential: HVAC")).toEqual({ improvement_type: "MechanicalHVAC", improvement_action: null });
    expect(accelaType("Commercial: Remodel").improvement_type).toBe("CommercialConstruction");
    expect(accelaType("Something: Odd").improvement_type).toBeNull();
    const r = arcgisRequest(
      "https://gis.cobbcounty.gov/gisserver/rest/services/comdev/Accela_Permits_PrevYr/FeatureServer/0/query?where=OBJECTID%3D706200&outFields=*&f=json",
    );
    expect(r.request_identifier).toBe("706200");
    expect(r.source_http_request).toEqual({
      method: "GET",
      url: "https://gis.cobbcounty.gov/gisserver/rest/services/comdev/Accela_Permits_PrevYr/FeatureServer/0/query",
      multiValueQueryString: { where: ["OBJECTID=706200"], outFields: ["*"], f: ["json"] },
    });
  });

  it("drops County-numbered and same-date unnumbered permits, keeps the rest", () => {
    const p = fx.parcels["11111111110"];
    const county = countyPermits(zipOf(fx.countyFiles["11111111110"]));
    const c = classifyParcel(p.records, county, profile);
    expect(c.inCounty.map((r) => r.sourceRecordId)).toEqual(["2026-000001"]);
    expect(c.dupUnnumbered.map((r) => r.sourceRecordId)).toEqual(["prevyear-2025:OBJECTID=900001"]);
    expect(c.keep.map((r) => r.sourceRecordId)).toEqual(["prevyear-2025:OBJECTID=900002", "2026-000002"]);
  });
});

describe("build-permit-group end to end", () => {
  let root;
  let report;
  let out;
  beforeAll(async () => {
    root = dataDir();
    out = path.join(root, "out");
    report = await main([
      "--county", "cobb", "--job", JOB, "--data-dir", root, "--out", out,
      "--report", path.join(root, "report.json"), "--manifest-check", "0",
    ]);
  });

  it("reports the measure", () => {
    expect(report.totals).toMatchObject({
      linked: 8, unnumbered: 2, inCountyGroup: 3, unnumberedPlainDuplicate: 1,
      netNewNumbered: 3, netNewUnnumbered: 1, netNew: 4, propertiesWithNetNew: 3,
    });
    expect(report.byJurisdiction["powder-springs"]).toMatchObject({ linked: 3, inCountyGroup: 2, netNew: 1 });
    expect(report.records.property_improvement).toBe(4);
    expect(readdirSync(out).sort()).toEqual(["11111111110.zip", "22222222220.zip", "33333333330.zip"]);
  });

  it("carries the County seed files byte for byte and one PI root", () => {
    for (const parcel of ["11111111110", "22222222220", "33333333330"]) {
      const files = readZip(path.join(out, `${parcel}.zip`));
      const county = fx.countyFiles[parcel];
      for (const n of [`data/${SCHEMAS.seed}.json`, "data/address.json", "data/parcel.json", "data/address_has_parcel.json", "data/property.json"]) {
        expect(files[n]).toBe(JSON.stringify(county[n]));
      }
      expect(files[`data/${SCHEMAS.county}.json`]).toBeUndefined();
      const root = JSON.parse(files[`data/${SCHEMAS.propertyImprovement}.json`]);
      expect(root.label).toBe("Property Improvement");
      expect(Object.keys(root.relationships)).toEqual(["property_has_property_improvement"]);
      const names = Object.keys(files).join(" ");
      expect(names).not.toMatch(/company|contractor|person|license|inspection/);
    }
  });

  it("maps each source to lexicon fields with request provenance", () => {
    const p1 = readZip(path.join(out, "11111111110.zip"));
    const first = JSON.parse(p1["data/property_improvement_1.json"]);
    expect(first).toMatchObject({ request_identifier: "900002", improvement_type: "CommercialConstruction", permit_issue_date: "2025-06-30" });
    expect(first.permit_number).toBeUndefined();
    const demo = JSON.parse(p1["data/property_improvement_2.json"]);
    expect(demo).toEqual({
      source_http_request: {
        method: "GET",
        url: "https://gis.cobbcounty.gov/gisserver/rest/services/comdev/Accela_PermitsDashboard/FeatureServer/5/query",
        multiValueQueryString: { where: ["PermitNo='2026-000002'"], outFields: ["*"], f: ["json"] },
      },
      request_identifier: "2026-000002",
      permit_number: "2026-000002",
      improvement_type: "Demolition",
      improvement_action: "Remove",
      improvement_status: "Completed",
      permit_issue_date: "2026-02-01",
      final_inspection_date: "2026-03-01",
      completion_date: null,
      contractor_type: null,
      permit_required: true,
    });

    const mab = JSON.parse(readZip(path.join(out, "22222222220.zip"))["data/property_improvement_1.json"]);
    expect(mab.source_http_request).toEqual({
      method: "POST",
      url: "https://us.cloudpermit.com/api/command/public-records/search-applications",
      headers: { "content-type": "application/json" },
      json: ["^ ", "~:domain-group-id", "US-GA067", "~:skip", 0, "~:limit", 500],
    });
    expect(mab).toMatchObject({ request_identifier: "US-GA067-B-2025-1", improvement_status: "Permitted", application_received_date: "2025-10-07" });

    const ps = JSON.parse(readZip(path.join(out, "33333333330.zip"))["data/property_improvement_1.json"]);
    expect(ps).toMatchObject({
      source_http_request: { method: "GET", url: "https://www.powderspringsga.gov/DocumentCenter/View/8213/Permits-Issued-Includes-Contractors---March-2024-Excel-spreadsheet" },
      request_identifier: "24PDR-00077",
      improvement_type: "ResidentialConstruction",
      improvement_status: "Completed",
      completion_date: "2024-07-10",
      contractor_type: null,
    });
    expect(JSON.stringify(ps)).not.toMatch(/Acme|131501|estimated_job_value/);
  });
});
