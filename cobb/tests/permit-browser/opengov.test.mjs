// node --test capture/permits/permit-browser/opengov.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { runtimeModule } from "../../capture/permits/oracle-runtime.mjs";
const { requirePermitProfile } = await runtimeModule("src/counties/permit-profiles.mjs");
const { buildSeedContext } = await runtimeModule("src/permits/seed-link.mjs");
import { linkRecord } from "../../capture/permits/permit-browser/snapshot.mjs";
import {
  classifyRecordType,
  lastPageHint,
  linkMethodOf,
  localDate,
  mblParcel,
  OPENGOV_PORTALS,
  parseRecordRow,
  applyForms,
  labelsFromFormFields,
  windowPlan,
} from "../../capture/permits/permit-browser/opengov.mjs";

const row = (id, attributes) => ({ id: String(id), type: "records", attributes: { recordID: id, ...attributes } });
const ctx = { key: "austell", url: "https://api-east.viewpointcloud.com/v2/austellga/records?x", page: 1, recordTypeID: 6334, harvestedAt: "2026-11-27T00:00:00.000Z" };

test("parses a submitted record row into a source record", () => {
  const r = parseRecordRow(
    row(16570, {
      recordNo: "BR-26-74",
      recordTypeID: 6334,
      recordTypeName: "Austell Residential Building Permit",
      dateCreated: "2026-11-25T19:36:26.433Z",
      dateSubmitted: "2026-11-26T02:47:25.000Z",
      recordCompletionDate: null,
      expirationDate: "2027-05-25T04:00:00.000Z",
      status: 1,
      isOpen: true,
      mbl: "18013500290",
      fullAddress: "6312 WELLINGTON WAY, Austell, GA 30106",
      description: "Deck",
    }),
    ctx,
  );
  assert.equal(r.sourceRecordId, "16570");
  assert.equal(r.permitNumber, "BR-26-74");
  assert.equal(r.permitType, "Austell Residential Building Permit");
  assert.equal(r.status, "Open");
  assert.equal(r.parcelPrinted, "18013500290");
  assert.equal(r.address, "6312 WELLINGTON WAY, Austell, GA 30106");
  // 02:47Z on the 26th is still the 25th in Georgia.
  assert.deepEqual(r.dates, { opened: "2026-11-25", applied: "2026-11-25", completed: null, expires: "2027-05-25" });
  assert.equal(r.detailUrl, "https://austellga.portal.opengov.com/records/16570");
  assert.equal(r.raw.mbl, "18013500290");
});

test("skips drafts but keeps historical rows with a null status", () => {
  assert.deepEqual(parseRecordRow(row(16557, { status: 0, recordNo: null, fullAddress: "" }), ctx), { skip: "draft", recordID: 16557 });
  const hist = parseRecordRow(row(1139, { status: null, recordNo: "BR-20-6", historicalPermitNo: "1868", fullAddress: null, streetNo: "2861", streetName: "Veterans Memorial Hwy.", dateCreated: "2020-08-07T04:00:00.000Z" }), ctx);
  assert.equal(hist.permitNumber, "BR-20-6");
  assert.equal(hist.address, "2861 Veterans Memorial Hwy.");
  assert.equal(hist.dates.opened, "2020-08-07");
  assert.equal(hist.status, null);
  // A submitted row (status 0 is only a draft without a number).
  assert.ok(!parseRecordRow(row(5, { status: 0, recordNo: "X-1" }), ctx).skip);
});

test("classifies record types: permits in, licenses / complaints / planning out", () => {
  const inc = [
    "Austell Residential Building Permit", "Austell Commercial Building Permit", "Austell Electrical Permit", "Austell Mechanical Permit ",
    "Austell Plumbing Permit ", "Austell Solar Panel Permit ", "Fire Alarm System Permit", "Fire Suppression System NFPA 17A", "Sprinkler System Permit",
    "Misc Land Disturbance Permit", "Clearing And/or Grading Permit", "Right-Of-Way Driveway Permit Only", "Driveway Permitting ", "Right-Of-Way Utility Permit ",
    "Austell Sign Permit", "HVAC Permit (Standalone)", "Demolition Permit", "Pool Permit", "Retaining/Detention Wall Permit", "Fire Marshal - Fire/Safety System Permit",
    "Tree Removal Permit", "Right-of-Way Utility Permit", "Fire Marshal - Fire Safety System Removal Permit",
  ];
  const exc = [
    "Austell Code Complaint", "Austell Business License  ", "Austell Alcohol License", "Variance Request", "Zoning", "SLUP Request", "Special Events Permit",
    "Vendor Permit", "Yard Sale Permit", "Soil Erosion Control Affidavit", "2. Applying for a Permit & Paying Fees", "Home Business Occupation Tax Certificate",
    "Water Meter Request", "Rezoning Application", "Plat Approval", "Fire Marshal - Burn Permit", "Fire Marshal - Public Fireworks Display Permit",
    "Tree Assessment Report", "Zoning Verification Letter", "Fire Hydrant Meter Rental", "Film Permit", "Short-Term Rental License",
  ];
  for (const n of inc) assert.equal(classifyRecordType(n).include, true, n);
  for (const n of exc) assert.equal(classifyRecordType(n).include, false, n);
});

test("reads the page hint from a mangled links.last and plans wide windows", () => {
  assert.equal(lastPageHint({ last: "https://x/v2/smyrnaga/records?page%5Bnumber%5D=1&page%5Bsize%5D=100&recordTypeID=6475&sort=-recordID?page%5Bnumber%5D=2&page%5Bsize%5D=100" }), 2);
  assert.equal(lastPageHint({ last: "https://x/v2/smyrnaga/records?page%5Bnumber%5D=482&page%5Bsize%5D=25&recordTypeID=6475&sort=-recordID" }), 482);
  assert.equal(lastPageHint({ last: null }), null);
  assert.deepEqual(windowPlan(0), { windows: [{ sort: "-recordID", size: 500 }], gapPossible: false });
  assert.deepEqual(windowPlan(1175), { windows: [{ sort: "-recordID", size: 2000 }], gapPossible: false });
  assert.deepEqual(windowPlan(12050), { windows: [{ sort: "-recordID", size: 10000 }, { sort: "recordID", size: 10000 }], gapPossible: false });
  assert.equal(windowPlan(25000).gapPossible, true);
});

test("folds public labelled form entries into valuation / contractor / description", () => {
  const rec = parseRecordRow(row(9, { recordNo: "BR-1" }), ctx);
  const entries = [
    { attributes: { formFieldID: 1, value: "$12,500.00" } },
    { attributes: { formFieldID: 2, value: "Acme Builders LLC" } },
    { attributes: { formFieldID: 3, value: "RBCO001234" } },
    { attributes: { formFieldID: 4, value: "Repair deck&nbsp;<br>" } },
    { attributes: { formFieldID: 5, value: "" } },
    { attributes: { formFieldID: 6, value: "Jane Doe" } },
    { attributes: { formFieldID: 7, value: "secret note" } },
    { attributes: { formFieldID: 8, value: "BL0001" } },
  ];
  const labels = {
    1: { label: "Project Cost ", public: true },
    2: { label: "Plumbing Contractor Company Name ", public: true },
    3: { label: "State License #", public: true },
    4: { label: "Description of Work ", public: true },
    5: { label: "Notes", public: true },
    6: { label: "Plumbing Contractor", public: true },
    7: { label: "Internal notes", public: false },
    8: { label: "Business License #", public: true },
  };
  const out = applyForms(rec, entries, labels);
  assert.equal(out.valuation, 12500);
  assert.deepEqual(out.contractors, [{ businessName: "Acme Builders LLC", qualifierName: "Jane Doe", licenseNumber: "RBCO001234", phone: null, email: null, sourceRole: "form: Plumbing Contractor Company Name" }]);
  assert.equal(out.description, "Repair deck");
  assert.equal(out.detailDone, true);
  assert.ok(!("Internal notes" in out.formFields), "fields hidden on the portal are dropped");
  const fromApi = labelsFromFormFields({ data: [
    { id: 1, attributes: { formFieldID: 1, fieldLabel: "Project Cost ", isPublicViewable: true, showToPublic: 1, dataType: 0 } },
    { id: 2, attributes: { formFieldID: 2, fieldLabel: "Hidden", isPublicViewable: false, showToPublic: 1, dataType: 0 } },
    { id: 3, attributes: { formFieldID: 3, fieldLabel: "Static", isPublicViewable: true, showToPublic: 1, dataType: 6 } },
  ] });
  assert.deepEqual(fromApi, { 1: { label: "Project Cost", public: true }, 2: { label: "Hidden", public: false }, 3: { label: "Static", public: false } });
  // Without labels the raw ids are kept and nothing is guessed.
  const bare = applyForms(rec, entries, null);
  assert.equal(bare.valuation, null);
  assert.deepEqual(bare.contractors, []);
  assert.ok(bare.formFields["field 1"]);
});

test("mbl must be 11 digits", () => {
  assert.equal(mblParcel("18013500290"), "18013500290");
  assert.equal(mblParcel("18 0135 00290"), "18013500290");
  assert.equal(mblParcel("1801350029"), null);
  assert.equal(mblParcel(null), null);
});

test("links by mbl, then unique address, else unlinked", () => {
  const csv = [
    "parcel_id,source_identifier,situs_address,pin,unit_num,class,tax_dist",
    "18013500290,18013500290,6312 WELLINGTON WAY,18013500290,,R3,1",
    "17067100660,17067100660,1864 CEDAR CLIFF DR,17067100660,,R3,1",
    "17000000001,17000000001,10 TWIN ST,17000000001,,R3,1",
    "17000000002,17000000002,10 TWIN ST,17000000002,,R3,1",
  ].join("\n");
  const seed = buildSeedContext(requirePermitProfile("cobb"), csv);
  const rec = (mbl, fullAddress) => parseRecordRow(row(1, { recordNo: "A-1", mbl, fullAddress }), ctx);

  const byMbl = linkRecord(rec("18013500290", "999 NOWHERE RD"), seed);
  assert.equal(byMbl.parcel, "18013500290");
  assert.equal(linkMethodOf(byMbl), "mbl");

  const byAddr = linkRecord(rec(null, "1864 CEDAR CLIFF DR SE, SMYRNA, GA 30080"), seed);
  assert.equal(byAddr.parcel, "17067100660");
  assert.equal(linkMethodOf(byAddr), "address");

  // Douglas-county / foreign mbl falls back to the address.
  const foreignMbl = linkRecord(rec("99999999999", "1864 CEDAR CLIFF DR"), seed);
  assert.equal(linkMethodOf(foreignMbl), "address");

  const ambiguous = linkRecord(rec(null, "10 TWIN ST"), seed);
  assert.equal(linkMethodOf(ambiguous), "unlinked");
  assert.equal(ambiguous.reason, "situs-ambiguous");
  assert.equal(linkMethodOf(linkRecord(rec(null, "Rockhill"), seed)), "unlinked");
});

test("portal hosts match only their own tenant", () => {
  assert.ok(OPENGOV_PORTALS.austell.host.test("https://austellga.portal.opengov.com/search"));
  assert.ok(!OPENGOV_PORTALS.austell.host.test("https://smyrnaga.portal.opengov.com/search"));
  assert.ok(!OPENGOV_PORTALS.smyrna.host.test("https://aca-prod.accela.com/COBBCO/"));
  assert.equal(localDate("bad"), null);
});

// --- issued documents (/docs?recordID=) ---
import { afterDocsPhase, applyDocs, docText, labelValue, parseDocs, printedDate, resumeDocsPhase } from "../../capture/permits/permit-browser/opengov.mjs";

const smyrnaPermitHtml = `<meta name="plc.usedFieldIds" content="[1]" /><table><tr><td><div><strong>RBP-22-1</strong></div><div>Issue Date: May 13, 2022</div></td></tr>
<tr><td><strong>&nbsp;Business Name:&nbsp;</strong>Cornerstone Remodeling LLC</td><td><strong>&#xA0;Contractor License Number:</strong> RBI003190</td></tr>
<tr><td><strong>&nbsp;Business License Number:</strong> CON001109</td><td><strong>Email:</strong> x@example.com</td></tr>
<tr><td><strong>&nbsp;Project&nbsp;Sq. Ft:&nbsp;</strong>1,475</td><td><strong>&nbsp;Estimated Cost of Construction:</strong>&nbsp;$55,000</td></tr></table>
<strong>Scope of Work:&nbsp;</strong>BASEMENT FINISH&#xA0;<strong><br>Permit Details:&nbsp;</strong><br>`;
const certHtml = `<div>CERTIFICATE OF COMPLETION</div><div>Date Issued:</div><div>August 10, 2022</div><div>Final Inspection:</div><div>August 9, 2022</div><div>Contractor Business Name:</div><div>Cornerstone Remodeling LLC</div>`;
const docsJson = (rows) => ({ data: rows.map((a, i) => ({ id: String(i + 1), type: "docs", attributes: { isEnabled: true, ...a } })) });

test("docText decodes entities and keeps one line per cell", () => {
  const t = docText(smyrnaPermitHtml);
  assert.match(t, /^Business Name: Cornerstone Remodeling LLC$/m);
  assert.match(t, /^Contractor License Number: RBI003190$/m);
  assert.doesNotMatch(t, /&#x|&nbsp;|plc\.usedFieldIds/);
});

test("labelValue reads same-line and next-line values, never the next label", () => {
  assert.equal(labelValue("Contractor:\nLicense:\nOwner: Bob", ["Contractor"]), null);
  assert.equal(labelValue("Final Inspection:\nAugust 9, 2022", ["Final Inspection"]), "August 9, 2022");
  assert.equal(labelValue("Valuation: $0", ["Valuation"]), null);
  assert.equal(printedDate("August 9, 2022"), "2022-08-09");
  assert.equal(printedDate("08/09/2022"), "2022-08-09");
});

test("parseDocs takes issue date, cost, contractor and scope from the permit, final inspection from the certificate", () => {
  const p = parseDocs(docsJson([
    { docTitle: "Certificate of Completion", doc_type: "certificate", docType: 2, dateIssued: "2022-08-10T15:16:00.000Z", html: certHtml },
    { docTitle: "Residential Building Permit", doc_type: "permit_license", docType: 1, dateIssued: "2022-05-13T16:56:00.000Z", html: smyrnaPermitHtml },
    { docTitle: "Work Hours Notification", doc_type: "other", docType: 0, dateIssued: "2022-05-01T16:56:00.000Z", html: "<div>Hours</div>" },
  ]));
  assert.equal(p.issued, "2022-05-13");
  assert.equal(p.certificateIssued, "2022-08-10");
  assert.equal(p.finalInspection, "2022-08-09");
  assert.equal(p.valuation, 55000);
  assert.equal(p.sqft, 1475);
  assert.equal(p.contractor.businessName, "Cornerstone Remodeling LLC");
  assert.equal(p.contractor.licenseNumber, "RBI003190");
  assert.equal(p.contractor.businessLicense, "CON001109");
  assert.equal(p.description, "BASEMENT FINISH");
  assert.equal(p.docs.length, 3);
});

test("a certificate alone gives no issue date; forms win over docs", () => {
  assert.equal(parseDocs(docsJson([{ docTitle: "Certificate of Occupancy", doc_type: "permit_license", docType: 1, dateIssued: "2024-05-30T12:00:00.000Z", html: "<div>x</div>" }])).issued, null);
  const rec = { recordID: 1, dates: { applied: "2022-05-01" }, valuation: 1000, contractors: [{ businessName: "From Form" }], description: "form desc" };
  const out = applyDocs(rec, docsJson([{ docTitle: "Residential Building Permit", doc_type: "permit_license", docType: 1, dateIssued: "2022-05-13T16:56:00.000Z", html: smyrnaPermitHtml }]));
  assert.equal(out.dates.issued, "2022-05-13");
  assert.equal(out.valuation, 1000);
  assert.equal(out.contractors[0].businessName, "From Form");
  assert.equal(out.description, "form desc");
  assert.equal(out.rawDetail.issuedDocs.length, 1);
  assert.equal(out.docsDone, true);
});

test("phase resume: complete -> docs -> forms-legacy -> complete", () => {
  const s = { phase: "complete", formsProbe: { ok: true } };
  assert.equal(resumeDocsPhase(s), true);
  assert.equal(s.phase, "docs");
  s.phase = "complete";
  s.docsCompleteAt = "x";
  assert.equal(resumeDocsPhase(s), true);
  assert.equal(s.phase, "forms-legacy");
  s.phase = "complete";
  s.formsLegacyCompleteAt = "y";
  assert.equal(resumeDocsPhase(s), false);
  const smyrna = { phase: "complete", formsProbe: { ok: false }, docsProbe: { ok: false } };
  assert.equal(resumeDocsPhase(smyrna), false);
  assert.equal(afterDocsPhase({ formsProbe: { ok: true }, formsDone: { 1: 1 } }, [{ recordID: 1 }, { recordID: 2 }]), "forms-legacy");
  assert.equal(afterDocsPhase({ formsProbe: { ok: false } }, [{ recordID: 2 }]), "complete");
});
