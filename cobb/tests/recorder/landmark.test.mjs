import test from "node:test";
import assert from "node:assert/strict";
import { isPrimary, parseResultRow, parseSearchPage, selectTypes } from "../../capture/recorder/cobb/landmark.mjs";
import { classifyLandmark } from "../../capture/recorder/cobb/site.mjs";

test("classifyLandmark: ASP.NET 500 page is down", () => {
  assert.equal(
    classifyLandmark({ url: "https://superiorcourtclerk.cobbcounty.gov/landmark", title: "Runtime Error", body: "Server Error in '/LandmarkWeb' Application." }),
    "down",
  );
});

test("classifyLandmark: plain disclaimer vs captcha vs ready vs clerk WordPress", () => {
  const base = { url: "https://superiorcourtclerk.cobbcounty.gov/LandmarkWeb/Home/Index", title: "Landmark Web", body: "Disclaimer ..." };
  assert.equal(classifyLandmark({ ...base, acceptVisible: true }), "plain");
  assert.equal(classifyLandmark({ ...base, acceptVisible: true, captcha: true }), "captcha");
  assert.equal(classifyLandmark({ ...base }), "ready");
  assert.equal(classifyLandmark({ ...base, url: "https://superiorcourtclerk.cobbcounty.gov/records-search/" }), "offsite");
  assert.equal(classifyLandmark({ ...base, url: "https://example.com/" }), "offsite");
});

test("selectTypes picks Georgia mortgage instruments and the security-deed primaries", () => {
  const list = [
    "SECURITY DEED",
    "DEED TO SECURE DEBT",
    "ASSIGNMENT",
    "ASSIGNMENT OF SECURITY DEED",
    "CANCELLATION",
    "SATISFACTION",
    "MODIFICATION",
    "SUBORDINATION",
    "FORECLOSURE DEED",
    "DEED UNDER POWER",
    "WARRANTY DEED",
    "UCC FINANCING STATEMENT",
    "LIS PENDENS",
    "PLAT",
  ].map((name, i) => ({ id: String(i + 1), name }));
  const { selected, primary } = selectTypes(list);
  assert.deepEqual(selected.map((t) => t.name), [
    "SECURITY DEED",
    "DEED TO SECURE DEBT",
    "ASSIGNMENT",
    "ASSIGNMENT OF SECURITY DEED",
    "CANCELLATION",
    "SATISFACTION",
    "MODIFICATION",
    "SUBORDINATION",
    "FORECLOSURE DEED",
    "DEED UNDER POWER",
  ]);
  assert.deepEqual(primary.map((t) => t.name), ["SECURITY DEED", "DEED TO SECURE DEBT"]);
  assert.equal(isPrimary("SECURITY_DEED"), true);
  assert.equal(isPrimary("ASSIGNMENT_OF_SECURITY_DEED"), false);
});

test("parseSearchPage reads doc-type options and record-count options", () => {
  const html = `
    <select id="documentType-DocumentType" multiple><option value="12">SECURITY DEED</option><option value="13">CANCELLATION &amp; SATISFACTION</option></select>
    <select id="numberOfRecords-DocumentType"><option value="500">500</option><option value="2000">2000</option></select>`;
  const r = parseSearchPage(html);
  assert.deepEqual(r.types.map((t) => [t.id, t.name]), [["12", "SECURITY DEED"], ["13", "CANCELLATION & SATISFACTION"]]);
  assert.deepEqual(r.recordCounts, [500, 2000]);
});

test("parseResultRow maps DataTables cells by header and keys by document id", () => {
  const columns = ["", "Grantor", "Grantee", "Record Date", "Doc Type", "Book", "Page", "Instrument #", "Legal"];
  const raw = {
    0: '<input type="checkbox" data-documentid="5551234">',
    1: "<div>SMITH JOHN</div>",
    2: "<div>WELLS FARGO BANK NA</div>",
    3: "11/24/2026 9:15:02 AM",
    4: "SECURITY DEED",
    5: "16301",
    6: "00412",
    7: "2026-0123456",
    8: "LOT 4 BLK B",
    DT_RowId: "doc_5551234_1",
  };
  const r = parseResultRow(raw, columns);
  assert.equal(r.key, "doc:5551234");
  assert.equal(r.type, "SECURITY DEED");
  assert.equal(r.recorded, "2026-11-24");
  assert.equal(r.grantor, "SMITH JOHN");
  assert.equal(r.grantee, "WELLS FARGO BANK NA");
  assert.equal(r.book, "16301");
  assert.equal(r.page, "00412");
  assert.equal(r.instrument, "2026-0123456");
});
