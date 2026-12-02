// node --test capture/permits/permit-browser/accela.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { accelaSoftBlockReason, applyDetail, DETAIL_PACER_SLOTS, DETAIL_EXTRAS, DETAIL_FROM, FLOOR_DATE, INTERLEAVE, Interleaver, isTempRecord, listTypeHint, OLDEST_KNOWN, nextWindowDays, parseInterleave, parseInspectionRowHtml, parseDetailHtml, parseInspectionRow, parseLicensedProfessionals, parsePartyBlock } from "../../capture/permits/permit-browser/accela.mjs";

test("details cover every year from the 1995 floor; extras off by default", () => {
  assert.equal(FLOOR_DATE, "1995-01-01");
  assert.equal(DETAIL_FROM, FLOOR_DATE);
  assert.equal(DETAIL_EXTRAS.size, 0);
  assert.equal(OLDEST_KNOWN, "2005-01-03");
});

test("inspection row HTML: the bold span is the result, even when the type starts upper-case", () => {
  const html = '<td><span style="font-size:1.1em;font-weight:bold;">PASS</span> <span style="font-size:1.2em;">HVAC Final (2546435)</span><br><span>Result by: Jody Christopher on 02/11/2022 at 09:04 AM</span></td>';
  const r = parseInspectionRowHtml(html);
  assert.deepEqual([r.result, r.inspectionType, r.inspectionId, r.inspector, r.inspectionDate], ["PASS", "HVAC Final", "2546435", "Jody Christopher", "2022-02-11"]);
  const legacy = parseInspectionRowHtml('<span style="font-weight:bold">FAIL0</span> <span>Electrical Final (324719)</span><br><span>Result by: unassigned on 06/19/2006 at 05:16 PM</span>');
  assert.deepEqual([legacy.result, legacy.inspectionType, legacy.inspectionDate], ["FAIL0", "Electrical Final", "2006-06-19"]);
});

test("list window adapts between 7 and 31 days and at most doubles", () => {
  assert.equal(nextWindowDays(7, 254), 7); // dense 2025 weeks stay weekly
  assert.equal(nextWindowDays(7, 600), 7);
  assert.equal(nextWindowDays(7, 0), 14); // empty: grow, but only 2x
  assert.equal(nextWindowDays(14, 0), 28);
  assert.equal(nextWindowDays(28, 0), 31);
  assert.equal(nextWindowDays(7, 100), 14);
  assert.equal(nextWindowDays(31, 1000), 8);
  assert.equal(nextWindowDays(14, 250), 14);
});

test("inspection rows", () => {
  assert.deepEqual(parseInspectionRow("PASS Plumbing Rough (3483107) Result by: Anthony Hancock on 10/27/2026 at 10:29 AM"), {
    inspectionType: "Plumbing Rough",
    inspectionId: "3483107",
    result: "PASS",
    inspector: "Anthony Hancock",
    inspectionDate: "2026-10-27",
    raw: "PASS Plumbing Rough (3483107) Result by: Anthony Hancock on 10/27/2026 at 10:29 AM",
  });
  const p = parseInspectionRow("PARTIAL PASS Building Final (1) Result by: A B on 1/2/2005 at 9:00 AM");
  assert.equal(p.result, "PARTIAL PASS");
  assert.equal(p.inspectionType, "Building Final");
  assert.equal(p.inspectionDate, "2005-01-02");
});

test("primary and additional licensed professionals", () => {
  const lp = [
    "CLAUD GARRETT a@b.com",
    "GARRETT ELECTRICAL LLC",
    "1162",
    "373 DUNAHOO ROAD",
    "WINDER, GA, 30680",
    "Company Phone: 6789636303",
    "ELEC EN217361",
    "View Additional Licensed Professionals>>",
    "1) PRESTON LEE DAULT",
    "LANDMARK URBAN CONSTRUCTION ATLANTA LLC",
    "BOC-0001091259",
    "PO BOX 315",
    "ATHENS, GA, 30601",
    "BLDR GCCO009399",
    "2) JOE SMITH",
    "SMITH LAWN",
    "PO BOX 12",
    "BLDR SP-SMITHLAWN",
  ].join("\n");
  const c = parseLicensedProfessionals(lp);
  assert.equal(c.length, 3);
  assert.deepEqual(c.map((x) => [x.businessName, x.licenseNumber, x.sourceRole, x.additional ?? false]), [
    ["GARRETT ELECTRICAL LLC", "EN217361", "licensed professional (ELEC)", false],
    ["LANDMARK URBAN CONSTRUCTION ATLANTA LLC", "GCCO009399", "licensed professional (BLDR)", true],
    ["SMITH LAWN", "SP-SMITHLAWN", "licensed professional (BLDR)", true],
  ]);
  assert.equal(c[0].phone, "6789636303");
  // A PO BOX line is never taken for a license.
  assert.equal(parseLicensedProfessionals("JOE\nJOE CO\nPO BOX 12\nATLANTA, GA, 30301")[0].licenseNumber, null);
});

const PAGE = `<html><body>
<span id="ctl00_PlaceHolderMain_per_permitDetail_label_permit">Building</span>&nbsp;<span id="ctl00_PlaceHolderMain_lblPermitNumber" dir="ltr">2019-009205</span>
<span id="ctl00_PlaceHolderMain_lblPermitType" class="span-permittype">Building/Residential/Addition/NA</span>
<span id="ctl00_PlaceHolderMain_lblRecordStatus">Finaled</span>
<div id="tab-record_detail" class="record-tab-content show">
<div><h1>Work Location</h1></div><div>3017 CANTON PINES *</div>
<div><h1>Licensed Professional:</h1></div><div>BRIAN DANH<br>DANH BUILDERS<br>3017 CANTON PINES PL<br>MARIETTA, GA, 30068<br>Company Phone: 4049900156<br>BLDR HB-DANH3017</div>
<div><h1>Project Description:</h1></div><div>ADDITION<br>CONVERT EXISTING DECK INTO SUNROOM &amp; PORCH</div>
<div><h1>Owner:</h1></div><div>MAI THAO &amp;DANH BRIAN *<br>3017 CANTON PINES PL<br>MARIETTA GA 30068</div>
<div><h1>More Details</h1></div>
<table><tr id="TRMoreDetail" style="display: none;"><td>Application Information GENERAL INFORMATION ConstructionValue: 45,000 Square Footage: 300 Parcel Information Parcel Number:16119800540 Block:16 Lot:1198</td></tr></table>
<div>Print/View Permit</div>
</div>
<div id="tab-inspections" class="record-tab-content">
<span id="ctl00_PlaceHolderMain_InspectionList_lblInspectionCompleted">Completed (2)</span>
<table id="ctl00_PlaceHolderMain_InspectionList_gvListCompleted"><tbody>
<tr class="InspectionListRow"><td><span style="font-weight:bold;">PASS</span> <span>Building Final (111)</span><br><span>Result by: Ann Lee on 03/04/2020 at 10:29 AM</span></td><td><a id="1" href="javascript:void(0)" onclick="x('a','b')" title="View Details">View Details</a></td></tr>
<tr class="InspectionListRow"><td><span style="font-weight:bold;">FAIL</span> <span>Framing (110)</span><br><span>Result by: Ann Lee on 01/02/2020 at 9:00 AM</span></td><td><a id="2" title="View Details">View Details</a></td></tr>
</tbody></table></div></div></div>
<!--Attachment--><div id="tab-attachments"></div>
</body></html>`;

test("parseDetailHtml + applyDetail: owner, work location, valuation, license, inspections", () => {
  const d = parseDetailHtml(PAGE);
  assert.equal(d.number, "2019-009205");
  assert.equal(d.type, "Building/Residential/Addition/NA");
  assert.equal(d.status, "Finaled");
  assert.equal(d.parcel, "16119800540");
  assert.equal(d.jobValue, "45,000");
  assert.equal(d.inspectionsCompletedCount, 2);
  const r = applyDetail({ sourceRecordId: "19BHM-00000-01", permitNumber: "2019-009205", raw: { project: "ADDITION" }, dates: { applied: "2019-09-25" } }, d, "https://x/CapDetail.aspx", { inspectionsLoaded: true, fetchedAt: "t" });
  assert.equal(r.description, "CONVERT EXISTING DECK INTO SUNROOM & PORCH");
  assert.equal(r.valuation, 45000);
  assert.equal(r.workLocation, "3017 CANTON PINES");
  assert.deepEqual(r.owner, { name: "MAI THAO &DANH BRIAN", address: "3017 CANTON PINES PL, MARIETTA GA 30068" });
  assert.equal(r.contractors[0].licenseNumber, "HB-DANH3017");
  assert.deepEqual(r.inspections.map((i) => [i.result, i.inspectionType, i.inspectionDate, i.inspector]), [
    ["PASS", "Building Final", "2020-03-04", "Ann Lee"],
    ["FAIL", "Framing", "2020-01-02", "Ann Lee"],
  ]);
  assert.equal(r.inspectionsLoaded, true);
  assert.equal(r.inspectionsTruncated, false);
  assert.ok(!/TRMoreDetail|</.test(d.moreDetails), d.moreDetails);
  assert.equal(r.detailVersion, 2);
  assert.equal(parsePartyBlock(null), null);
});

test("applyDetail on a re-fetch clears the offline re-parse markers' need for another fetch", () => {
  const d = parseDetailHtml(PAGE);
  const r = applyDetail({ sourceRecordId: "x", raw: {}, reparsedFrom: "raw/detail/x.html (v1 fetch)", inspectionsLoaded: false }, d, "u", { inspectionsLoaded: true });
  assert.equal(r.inspectionsLoaded, true);
  assert.equal(JSON.parse(JSON.stringify(r)).reparsedFrom, undefined);
});

test("interleave ratio: 1:1 by default, configurable, off", () => {
  assert.deepEqual(INTERLEAVE, process.env.COBB_ACCELA_INTERLEAVE ? parseInterleave(process.env.COBB_ACCELA_INTERLEAVE) : { list: 1, detail: 1 });
  assert.deepEqual(parseInterleave(undefined), { list: 1, detail: 1 });
  assert.deepEqual(parseInterleave("2:1"), { list: 2, detail: 1 });
  assert.deepEqual(parseInterleave(" 1 : 3 "), { list: 1, detail: 3 });
  assert.equal(parseInterleave("off"), null);
  assert.equal(parseInterleave("0"), null);
  assert.throws(() => parseInterleave("1:0"));
  assert.throws(() => parseInterleave("fast"));
});

/** Op sequence the list loop produces: before each list op, the due details. */
function sequence(ratio, listOps, queue = Infinity) {
  const mix = new Interleaver(ratio);
  const ops = [];
  let left = queue;
  for (let i = 0; i < listOps; i++) {
    for (let n = mix.due(); n > 0 && left > 0; n -= 1, left -= 1) ops.push("D");
    ops.push("L");
    mix.listDone();
  }
  return ops.join("");
}

test("1:1 alternates list and detail strictly; other ratios repeat their pattern", () => {
  assert.equal(sequence({ list: 1, detail: 1 }, 5), "DLDLDLDLDL");
  assert.equal(sequence({ list: 2, detail: 1 }, 6), "DLLDLLDLL");
  assert.equal(sequence({ list: 1, detail: 2 }, 3), "DDLDDLDDL");
  assert.equal(sequence(null, 4), "LLLL");
  // empty detail queue: the list runs alone
  assert.equal(sequence({ list: 1, detail: 1 }, 4, 2), "DLDLLL");
});

test("ops of both kinds go through one pacer: every start-to-start gap >= 40 s", async () => {
  const { Pacer } = await import("../../capture/permits/permit-browser/common.mjs");
  const p = new Pacer({ startMs: 45_000, floorMs: 40_000, stepMs: 1_000, cleanStep: 25, resetMs: 50_000, jitterMs: 5_000, log: () => {}, portal: "accela" });
  for (let i = 0; i < 2_000; i++) {
    const g = p.nextGapMs();
    assert.ok(g >= 40_000 && g <= 50_000 + 5_000);
    p.ok();
  }
});

test("temporary ACA drafts and rows without a CapDetail link are never queued", () => {
  assert.equal(isTempRecord({ sourceRecordId: "number:26TMP-062948", permitNumber: "26TMP-062948", detailUrl: null }), true);
  assert.equal(isTempRecord({ sourceRecordId: "1TMP24-00000-00042", permitNumber: "x", detailUrl: "https://x/CapDetail.aspx" }), true);
  assert.equal(isTempRecord({ sourceRecordId: "23BHM-00000-05756", permitNumber: "2023-007278", detailUrl: "https://x/CapDetail.aspx" }), false);
});

test("list type hint: capID1 group + Project Name work label", () => {
  assert.deepEqual(
    (({ group, work, label, capCode }) => ({ group, work, label, capCode }))(listTypeHint({ project: "HVAC REPLACEMENT" }, "26BHM-00000-06806")),
    { group: "Residential", work: "HVAC", label: "Residential - HVAC", capCode: "BHM" },
  );
  assert.equal(listTypeHint({ project: "NEW TENANT" }, "26BLD-00000-01234").label, "Commercial - New Tenant");
  assert.equal(listTypeHint({ project: "ADDITION/RENOVATION" }, "24BHM-00000-1").work, "Addition");
  assert.equal(listTypeHint({ project: "NEW HOME SINGLE FAMILY STICK BUILT" }, "23BHM-00000-1").work, "New Home");
  assert.equal(listTypeHint({ project: "Franco Reever" }, "23BHM-00000-05756").label, "Residential"); // a name: group only
  assert.equal(listTypeHint({ project: "Remodel" }, "number:26TMP-062948").label, "Renovation");
  assert.equal(listTypeHint({ project: "" }, "number:26TMP-1"), null);
});

test("a detail costs 2 pacer slots", () => {
  assert.equal(DETAIL_PACER_SLOTS, 2);
});

test("soft blocks: Accela error / maintenance / login pages served as 200, or missing elements", () => {
  // The page the tab showed on 2026-12-01 after the 2026-11-30 pause.
  const err = accelaSoftBlockReason({
    url: "https://aca-prod.accela.com/COBBCO/Error.aspx?ErrorId=c323",
    title: "Accela Citizen Access",
    text: "Logout\nACA Maintenance Alert: The portal is currently unavailable due to maintenance.\nAn error has occurred.\nInvalid Module param value\n",
    has: [false, false, false],
  }, "search");
  assert.match(err.reason, /^accela error page: Invalid Module param value \(maintenance notice\)/);
  assert.equal(err.title, "Accela Citizen Access");
  const login = accelaSoftBlockReason({ url: "https://aca-prod.accela.com/COBBCO/Login.aspx?ReturnUrl=x", title: "Accela Citizen Access", text: "Login", has: [false] }, "grid");
  assert.equal(login.reason, "login redirect");
  assert.match(accelaSoftBlockReason({ url: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx", title: "Maintenance", text: "The site is temporarily unavailable for scheduled maintenance", has: [false, false, false] }, "search").reason, /^maintenance page/);
  assert.equal(accelaSoftBlockReason({ url: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx", title: "x", text: "Logout", has: [false, true, true] }, "search").reason, "expected search elements missing");
  // Expected pages pass; a maintenance banner on a working page is not a block.
  assert.equal(accelaSoftBlockReason({ url: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx", title: "x", text: "ACA Maintenance Alert: tonight 9pm", has: [true, true, true] }, "search"), null);
  assert.equal(accelaSoftBlockReason({ url: "https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?capID1=1", title: "x", text: "Record 26BHM", has: [false, false, true] }, "detail"), null);
  assert.equal(accelaSoftBlockReason({ url: "https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?capID1=1", title: "x", text: "Logout", has: [false, false, false] }, "detail").reason, "expected detail elements missing");
});

// ---- request trim (2026-12-01) ----
import { ACCELA_TRIM, ACCELA_TRIM_DEFAULT, accelaTrimDecision, parseTrimConfig, parseProcessingHtml, processingHtml } from "../../capture/permits/permit-browser/accela.mjs";

const A = "https://aca-prod.accela.com/COBBCO";
const ON = parseTrimConfig("default");
const dec = (url, method, resourceType, trim = ON) => accelaTrimDecision({ url, method, resourceType }, trim);

test("trim config: default on, off switch, named subsets, unknown names rejected", () => {
  assert.deepEqual(parseTrimConfig(undefined), { enabled: true, rules: ACCELA_TRIM_DEFAULT });
  assert.deepEqual(parseTrimConfig(""), { enabled: false, rules: [] });
  for (const off of ["off", "0", "none", "OFF", " false "]) assert.equal(parseTrimConfig(off).enabled, false);
  assert.deepEqual(parseTrimConfig("fees,attachments").rules, ["fees", "attachments"]);
  assert.deepEqual(parseTrimConfig("default,fees").rules, ACCELA_TRIM_DEFAULT);
  assert.throws(() => parseTrimConfig("fees,inspections"), /unknown rule "inspections"/);
  assert.equal(process.env.COBB_ACCELA_TRIM === undefined ? ACCELA_TRIM.enabled : true, true);
});

test("trim denies: fees, attachments iframe, plan room, announcements (as the page sends them)", () => {
  assert.equal(dec(`${A}/Cap/CapDetail.aspx/DisplayFeePaid`, "POST", "XHR"), "fees");
  assert.equal(dec(`${A}/Cap/CapDetail.aspx/DisplayFeeNoPaid`, "POST", "xhr"), "fees");
  assert.equal(dec(`${A}/FileUpload/AttachmentsList.aspx?iframeid=ctl00_PlaceHolderMain_attachmentEdit&module=Building&isInConfirm=False`, "GET", "Document"), "attachments");
  assert.equal(dec(`${A}/Customization/COBBCO/Dpr/dpr.js?_=1796121472521`, "GET", "XHR"), "planroom");
  assert.equal(dec(`${A}/Customization/COBBCO/Dpr/Handlers/Api.ashx/ab/records/COBBCO-26BHM-00000-06475/planroom`, "GET", "XHR"), "planroom-api");
  assert.equal(dec(`${A}/WebService/AnnouncementService.asmx/GetAnnouncementOfSession`, "GET", "XHR"), "announcements");
  assert.equal(dec(`${A}/WebService/AnnouncementService.asmx/GetAnnouncementByTimer`, "GET", "xhr"), "announcements");
});

test("trim allows: record/search pages, list grid + inspection postbacks, processing, session, login, statics", () => {
  const detail = `${A}/Cap/CapDetail.aspx?Module=Building&TabName=Building&capID1=26BHM&capID2=00000&capID3=06476&agencyCode=COBBCO`;
  assert.equal(dec(detail, "GET", "Document"), null);
  assert.equal(dec(detail, "POST", "XHR"), null); // inspection-list postback (btnRefreshGridView)
  assert.equal(dec(`${A}/Cap/CapHome.aspx?module=Building&TabName=Building`, "GET", "Document"), null);
  assert.equal(dec(`${A}/Cap/CapHome.aspx?module=Building&TabName=Building`, "POST", "XHR"), null); // search / Next paging
  assert.equal(dec(`${A}/Cap/CapDetail.aspx/GetProcessingData`, "POST", "XHR"), null);
  assert.equal(dec(`${A}/Handlers/SessionTimeOutHandler.ashx?action=GET_LASTEST_REQUEST_TIME&_=1`, "GET", "XHR"), null);
  assert.equal(dec(`${A}/Handlers/SessionTimeOutHandler.ashx?action=GET_CULTURE&_=1`, "GET", "XHR"), null);
  assert.equal(dec(`${A}/api/PublicUser/AccountStatus`, "GET", "Fetch"), null);
  assert.equal(dec(`${A}/Login.aspx`, "GET", "Document"), null);
  assert.equal(dec(`${A}/WebService/AnnouncementService.asmx/js`, "GET", "Script"), null); // the service proxy script page JS needs
  assert.equal(dec(`${A}/ScriptResource.axd?d=x&t=y`, "GET", "Script"), null);
  assert.equal(dec(`${A}/Scripts/SessionTimeout.js`, "GET", "Script"), null);
  assert.equal(dec(`${A}/Scripts/GlobalConst.aspx`, "GET", "Script"), null);
  assert.equal(dec(`${A}/Customization/COBBCO/cap/capdetail.js`, "GET", "Script"), null);
  assert.equal(dec(`${A}/Customization/COBBCO/globalcustomscriptbefore.js`, "GET", "Script"), null);
  assert.equal(dec(`${A}/App_Themes/Default/style.css`, "GET", "Stylesheet"), null);
});

test("trim never touches other hosts, other methods/types, or anything when off", () => {
  assert.equal(dec("https://www.sagesgov.com/marietta-ga/Cap/CapDetail.aspx/DisplayFeePaid", "POST", "XHR"), null);
  assert.equal(dec("https://example.com/COBBCO/FileUpload/AttachmentsList.aspx", "GET", "Document"), null);
  assert.equal(dec("https://aca-prod.accela.com.evil.test/COBBCO/Cap/CapDetail.aspx/DisplayFeePaid", "POST", "XHR"), null);
  assert.equal(dec(`${A}/Cap/CapDetail.aspx/DisplayFeePaid`, "GET", "Document"), null); // a navigation, not the page method
  assert.equal(dec(`${A}/FileUpload/AttachmentsList.aspx`, "GET", "XHR"), null);
  assert.equal(dec("not a url", "GET", "XHR"), null);
  const off = parseTrimConfig("off");
  assert.equal(dec(`${A}/Cap/CapDetail.aspx/DisplayFeePaid`, "POST", "XHR", off), null);
  const feesOnly = parseTrimConfig("fees");
  assert.equal(dec(`${A}/Customization/COBBCO/Dpr/dpr.js`, "GET", "XHR", feesOnly), null);
  assert.equal(dec(`${A}/Cap/CapDetail.aspx/DisplayFeePaid`, "POST", "XHR", feesOnly), "fees");
});

test("processing status: GetProcessingData body -> tasks with status, date and person", () => {
  const html = "<table width='100%' role='presentation' border='1'><tr class='ACA_TabRow_Odd'><td class='ACA_ALeft' colSpan='2'><table role='presentation'><tr><td style='width:38px;' class=\"ACA_ARight\"><nobr><img title='complete' src='/COBBCO/app_themes/Default/assets/complete.png' alt='Complete' />&nbsp;</nobr></td><td class='ACA_ALeft' width='770px' >Permit Reviews</td></tr><tr id='b9' style='display:none'><td width='38px' ></td><td width='732px;' ><table><tr class='ACA_TabRow_Bold'><td width='3%'></td><td class='ACA_ALeft' width='715px;'><table><tr><td class='ACA_ALeft' width='30%'><div>Assigned to <span style=\"font-weight: bold;\">TBD</span></div>Marked as <span style=\"font-weight:bold;\">Complete</span> on <span style=\"font-weight:bold;\">09/24/2026</span> by <span style=\"font-weight:bold;\">Jennifer Johnson</span></td></tr></table></td></tr></table></td></tr><tr><td style='width:38px;' class=\"ACA_ARight\"><nobr></nobr></td><td class='ACA_ALeft' width='770px' >Zoning Review</td></tr></table></td></tr></table>";
  const body = JSON.stringify({ d: html });
  assert.equal(processingHtml(body), html);
  assert.equal(processingHtml("<html>error</html>"), null);
  assert.equal(processingHtml('{"d":null}'), null);
  const p = parseProcessingHtml(processingHtml(body));
  assert.equal(p.tasks.length, 2);
  assert.deepEqual(p.tasks[0], { task: "Permit Reviews", icon: "complete", assignedTo: "TBD", status: "Complete", statusDate: "2026-09-24", by: "Jennifer Johnson", due: null });
  assert.deepEqual(p.tasks[1], { task: "Zoning Review", icon: null, assignedTo: null, status: null, statusDate: null, by: null, due: null });
  assert.match(p.text, /Permit Reviews/);
});

test("applyDetail keeps the captured processing status and its provenance", () => {
  const rec = { sourceRecordId: "26BHM-00000-06476", raw: { project: "X" }, permitNumber: "26BHM-06476" };
  const d = { number: "26BHM-06476", type: "Residential - HVAC", status: "Issued", inspectionsCompleted: [], inspectionsUpcoming: [] };
  const processing = { captured: true, tasks: [{ task: "Permit Reviews" }], text: "Permit Reviews", raw: "raw/workflow/26BHM-00000-06476.html" };
  const out = applyDetail(rec, d, "https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?x", { inspectionsLoaded: true, processing });
  assert.deepEqual(out.processing, processing);
  assert.match(out.detailProvenance.processing, /GetProcessingData/);
  const none = applyDetail(rec, d, "u", { inspectionsLoaded: true, processing: { captured: false, error: "x" } });
  assert.equal(none.detailProvenance.processing, null);
  assert.equal(applyDetail(rec, d, "u", {}).processing, undefined);
});
