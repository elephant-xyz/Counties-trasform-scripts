import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { ImagesUnavailable, isPrimary, isSessionExpired, makeApi, parseImageCount, parseImageUrls, parseResultRow, parseSearchPage, selectTypes, viewerGate } from "./landmark.mjs";
import { classifyLandmark } from "./site.mjs";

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
  // 2026-11-30+: the entry URL /landmark renders the Landmark home page itself (no redirect to /LandmarkWeb)
  assert.equal(classifyLandmark({ ...base, url: "https://superiorcourtclerk.cobbcounty.gov/landmark" }), "ready");
  assert.equal(classifyLandmark({ ...base, url: "https://superiorcourtclerk.cobbcounty.gov/landmark", acceptVisible: true }), "plain");
  assert.equal(classifyLandmark({ ...base, url: "https://superiorcourtclerk.cobbcounty.gov/landmark-records-info/" }), "offsite");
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

test("isSessionExpired: Landmark 'Session Has Expired' page vs normal pages", () => {
  const expired = '<html><head><title>Session Has Expired</title></head><body><div style="font-size: 30px">Session has Expired</div></body></html>';
  assert.equal(isSessionExpired(expired), true);
  assert.equal(isSessionExpired('<html><head><title>Landmark Web Home Page</title></head><body>search</body></html>'), false);
  assert.equal(isSessionExpired('{"data":[],"recordsTotal":0}'), false);
  assert.equal(isSessionExpired(null), false);
});

test("parseSearchPage: Cobb Landmark 1.5 document-type modal + DocumentType record counts", () => {
  const html = `
    <select id="documentCategory-DocumentType"><option value="custom">Custom Selection</option></select>
    <select id="lastNumOfDays-DocumentType"><option value="7D">Last 7 Days</option></select>
    <select id="numberOfRecords-Name"><option value='50'>Show first 50 records</option></select>
    <input type="checkbox" class="selectDocument-DocumentType" id="dt-DocumentType-3" style="margin-top: 0" value="3" />
    <input type="hidden" id="h-DocumentType-3" value="ABSTJDG" /> ABSTRACT JUDGEMENT<br />
    <input type="checkbox" class="selectDocument-DocumentType" id="dt-DocumentType-41" style="margin-top: 0" value="41" />
    <input type="hidden" id="h-DocumentType-41" value="SD" /> SECURITY DEED<br />
    <select id="numberOfRecords-DocumentType"><option value='500'>Show first 500 records</option><option value='2000'>Show first 2000 records</option></select>`;
  const r = parseSearchPage(html);
  assert.deepEqual(r.types.map((t) => [t.id, t.name, t.code]), [["3", "ABSTRACT JUDGEMENT", "ABSTJDG"], ["41", "SECURITY DEED", "SD"]]);
  assert.deepEqual(r.recordCounts, [500, 2000]);
});

test("parseResultRow: Cobb Landmark positional DataTables row", () => {
  const raw = { 0: "nobreak_   1", 3: "V", 4: "hidden_", 5: "STEWART EMILY<div class='nameSeperator'></div>STEWART JOHN", 6: "MERS<div class='nameSeperator'></div>ACME MORTGAGE LLC",
    7: "nobreak_11/19/2026", 8: "nobreak_SECURITY DEED", 9: "DE", 10: "16403", 11: "3365", 12: "nobreak_2026101811", 13: "nobreak_DE 14204 / 3328\r\n", 15: "DIS:18 LAND:0594 LOT:61", 24: "hidden_7959341", DT_RowId: "doc_7959341" };
  const r = parseResultRow(raw, []);
  assert.equal(r.key, "doc:7959341");
  assert.equal(r.grantor, "STEWART EMILY; STEWART JOHN");
  assert.equal(r.grantee, "MERS; ACME MORTGAGE LLC");
  assert.equal(r.recorded, "2026-11-19");
  assert.equal(r.type, "SECURITY DEED");
  assert.deepEqual([r.bookType, r.book, r.page, r.instrument], ["DE", "16403", "3365", "2026101811"]);
  assert.equal(r.crossRefs, "DE 14204 / 3328");
});

test("classifyLandmark: real Cobb URL patterns seen 2026-12-02 (case-insensitive)", () => {
  const o = "https://superiorcourtclerk.cobbcounty.gov";
  const ready = [
    `${o}/landmark`, // entry: renders the Landmark home page itself since 2026-11-30 15:40Z
    `${o}/Landmark/`,
    `${o}/LANDMARK?x=1`,
    `${o}/LandmarkWeb/home/index`, // home
    `${o}/LandmarkWeb/Home/RedirectToHome`,
    `${o}/LandmarkWeb/search/index?theme=.blue&section=searchCriteriaDocuments&quickSearchSelection=`, // search + results (results are XHR on this page)
    `${o}/landmarkweb/Search/Index`,
  ];
  for (const url of ready) assert.equal(classifyLandmark({ url, title: "Landmark Web Official Records Search", body: "Welcome to the Home Page" }), "ready", url);
  // the plain disclaimer modal (Accept / No) on the home page
  assert.equal(classifyLandmark({ url: `${o}/landmark`, title: "Landmark Web Home Page", body: "Disclaimer ... Accept No", acceptVisible: true }), "plain");
  assert.equal(classifyLandmark({ url: `${o}/LandmarkWeb/home/index`, title: "x", body: "", acceptVisible: true, captcha: true }), "captcha");
  for (const url of [`${o}/`, `${o}/landmarks-info/`, `${o}/real-estate/landmark-help`, "https://cobbcounty.gov/landmark"])
    assert.equal(classifyLandmark({ url, title: "", body: "" }), "offsite", url);
});

test("parseResultRow keeps the Landmark row number from DT_RowId (posted to /Document/Index)", () => {
  const raw = { 0: "nobreak_   1", 5: "FARMER TIMOTHY B", 7: "nobreak_11/19/2026", 8: "nobreak_SECURITY DEED", 12: "nobreak_2026101809", 24: "hidden_7959339", DT_RowId: "doc_7959339_1" };
  const r = parseResultRow(raw, []);
  assert.equal(r.docId, "7959339");
  assert.equal(r.rowNum, "1");
  assert.equal(r.key, "doc:7959339");
  assert.equal(r.recorded, "2026-11-19");
  assert.equal(r.type, "SECURITY DEED");
});

test("oldest probe starts at an ISO minDate >= 1753 (Landmark 500s on earlier dates)", () => {
  const api = makeApi();
  assert.match(api.minDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(api.minDate >= "1753-01-01");
});

test("viewerGate: CAPTCHA / login / purchase stop images; a plain viewer passes", () => {
  assert.throws(() => viewerGate('<div class="g-recaptcha" data-sitekey="6Lc_abc"></div>', "v"), ImagesUnavailable);
  assert.throws(() => viewerGate("Captcha-Additional navigation is required to prove you are not a robot.", "v"), ImagesUnavailable);
  assert.throws(() => viewerGate("You must log in to view images", "v"), ImagesUnavailable);
  assert.throws(() => viewerGate("Please purchase this document to view the image", "v"), ImagesUnavailable);
  assert.doesNotThrow(() => viewerGate('<img src="/LandmarkWeb/Document/GetDocumentImage/?documentId=1&index=0&pageNum=1">', "v"));
  // the search page's inactive v3 form has an empty site key
  assert.doesNotThrow(() => viewerGate('<input type="hidden" id="g-recaptcha-response" name="g-recaptcha-response" />', "v"));
});

test("parseImageUrls / parseImageCount: the real Cobb viewer + image section (2026-12-02)", () => {
  const car = `<img id="documentImageInner" class="widthFit documentImageInner documentImageIn" alt="Document Image" />
    <div id="documentImageInnerWatermark" class="waterMarkHalfScreen">Unofficial Copy</div>
    CurrentDocumentImage.src = site + "/Document/GetDocumentImage/?documentId=7962647&index=0&pageNum=1&type=normal&time=12/2/2026 9:57:54 AM&rotate=0";
    <img src="/LandmarkWeb/images/AjaxLoad/ajax-loader.blue.gif">`;
  assert.deepEqual(parseImageUrls(car), ["/LandmarkWeb/Document/GetDocumentImage/?documentId=7962647&index=0&pageNum=1&type=normal&time=12/2/2026 9:57:54 AM&rotate=0"]);
  assert.deepEqual(parseImageUrls('<img src="/LandmarkWeb/Document/GetDocumentImage/?documentId=1&amp;index=0&amp;pageNum=1">'), ["/LandmarkWeb/Document/GetDocumentImage/?documentId=1&index=0&pageNum=1"]);
  assert.equal(parseImageCount("<script>\n    var imageCount = 6;\n    var transImageCount = 0;"), 6);
  assert.equal(parseImageCount("<div>no count</div>"), null);
});

test("images: SECURITY DEED only; the other 11 selected types are indexed, not imaged", async () => {
  const { isImageType } = await import("./landmark.mjs");
  assert.ok(isImageType("SECURITY DEED") && isImageType("SECURITY_DEED"));
  for (const t of ["ASSIGNMENT", "ASSIGNMENT OF SECURITY DEED", "ASSIGNMENT OF SECURITY DEED 3X", "ASSIGNMENT SECURITY DEED 1XREF", "CANCELLATION", "CANCELLATION OF SECURITY DEED", "CANCELLATION X1 CROSS REFERENC", "CANCELLATION X2 CROSS REFERENC", "DEED - FORECLOSURE", "QCD ATTCH TO SECURITY DEED", "SUBORDINATION AGREEMENT", "RELEASE"]) {
    assert.ok(!isImageType(t), t);
  }
  const api = makeApi();
  assert.equal(api.imageOnly, isImageType);
  assert.ok(typeof api.fetchImagesBatch === "function" && typeof api.imageConfig === "function");
});

test("image config: defaults, file values, page concurrency clamped 1..8", async () => {
  const { readImageConfig, pageConcurrency } = await import("./landmark.mjs");
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const os = await import("node:os");
  const d = mkdtempSync(path.join(os.tmpdir(), "cobbcfg-"));
  assert.deepEqual(readImageConfig(path.join(d, "missing.json")), { concurrency: 1, indexPerImage: 4, docsPerTurn: 1 });
  writeFileSync(path.join(d, "c.json"), JSON.stringify({ concurrency: 3 }));
  assert.equal(readImageConfig(path.join(d, "c.json")).concurrency, 3);
  assert.equal(readImageConfig(path.join(d, "c.json")).indexPerImage, 4);
  assert.equal(pageConcurrency({ concurrency: 0 }), 1);
  assert.equal(pageConcurrency({ concurrency: 99 }), 8);
});

/** Fake Landmark tab: viewer (imageCount) + carousel (page-1 URL) + PNG pages; records in-flight page fetches. */
function fakeTab({ pages = 7, failPage = null } = {}) {
  const seen = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const page = {
    evaluate: async (_fn, { url }) => {
      if (/\/Document\/Index$/.test(url)) return { status: 200, text: `<script>var imageCount = ${pages};</script>` };
      if (/DocumentImageCarouselImage2/.test(url)) return { status: 200, text: `CurrentDocumentImage.src = site + "/Document/GetDocumentImage/?documentId=42&index=0&pageNum=1&type=normal&time=t&rotate=0"; <div id="documentImageInnerWatermark">Unofficial Copy</div>` };
      const p = Number(/pageNum=(\d+)/.exec(url)[1]);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      seen.push(p);
      if (p === failPage) return { status: 429, url };
      return { status: 200, ct: "image/png", b64: Buffer.from(`PNG${p}`).toString("base64"), bytes: 4 + String(p).length };
    },
  };
  return { page, seen, max: () => maxInFlight };
}
function fakeCtx(page) {
  const ev = { waits: 0, bursts: [], logs: [] };
  return {
    ev,
    ctx: { page, st: { landmark: { viewerSaved: true, carouselSaved: true } }, log: (e, d) => ev.logs.push([e, d]), notify: async () => {}, pacer: { wait: async () => (ev.waits += 1), burst: (n) => ev.bursts.push(n) } },
  };
}

test("fetchDocument: pages go `conc` at a time, one paced slot per group, in page order", async () => {
  const { fetchDocument } = await import("./landmark.mjs");
  const tab = fakeTab({ pages: 7 });
  const { ctx, ev } = fakeCtx(tab.page);
  const got = await fetchDocument(ctx, { key: "doc:42", docId: "42" }, { conc: 3 });
  assert.equal(got.pages, 7);
  assert.deepEqual(got.files.map((f) => f.name), ["p0001.png", "p0002.png", "p0003.png", "p0004.png", "p0005.png", "p0006.png", "p0007.png"]);
  assert.equal(got.files[6].buf.toString(), "PNG7");
  assert.match(got.files[3].url, /pageNum=4&/);
  assert.equal(ev.waits, 2 + 3); // viewer + carousel + ceil(7/3) page slots
  assert.deepEqual(ev.bursts, [3, 3, 1]);
  assert.equal(tab.max(), 3);
  assert.equal(ev.logs.filter(([e, d]) => e === "img_req" && d.stage === "page").length, 7);
  assert.match(got.watermark, /Unofficial Copy/);
  // conc 1 = the old sequential chain: one slot per page
  const tab1 = fakeTab({ pages: 4 });
  const c1 = fakeCtx(tab1.page);
  await fetchDocument(c1.ctx, { key: "doc:42", docId: "42" }, { conc: 1 });
  assert.equal(c1.ev.waits, 6);
  assert.equal(tab1.max(), 1);
});

test("fetchImagesBatch: a 429 on a page is returned as a failure; onImageTrouble steps concurrency down one", async () => {
  const lm = await import("./landmark.mjs");
  const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import("node:fs");
  const tab = fakeTab({ pages: 5, failPage: 4 });
  const { ctx, ev } = fakeCtx(tab.page);
  const os = await import("node:os");
  const cfgFile = path.join(mkdtempSync(path.join(os.tmpdir(), "cobbcfg-")), "image-config.json");
  const api2 = lm.makeApi({ imageConfigFile: cfgFile });
  writeFileSync(cfgFile, JSON.stringify({ concurrency: 3, indexPerImage: 4, docsPerTurn: 1 }));
  const res = await api2.fetchImagesBatch(ctx, [{ key: "doc:42", docId: "42" }]);
  assert.equal(res.length, 1);
  assert.deepEqual(res[0].fail, { stage: "page", kind: "http_429", detail: "status=429" });
  assert.equal(tab.max(), 3);
  await api2.onImageTrouble(ctx, { conc: 3, fails: res });
  const cfg = JSON.parse(readFileSync(cfgFile, "utf8"));
  assert.equal(cfg.concurrency, 2);
  assert.equal(cfg.lastStepDown.from, 3);
  assert.ok(ev.logs.some(([e]) => e === "ramp_stop"));
  // never below 1
  writeFileSync(cfgFile, JSON.stringify({ concurrency: 1 }));
  await api2.onImageTrouble(ctx, { conc: 1, fails: res });
  assert.equal(JSON.parse(readFileSync(cfgFile, "utf8")).concurrency, 1);
  rmSync(path.dirname(cfgFile), { recursive: true, force: true });
});
