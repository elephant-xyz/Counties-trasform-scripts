import assert from "node:assert/strict";
import test from "node:test";

import { parseDetailHtml, parseListHtml, redact, toSourceRecord } from "../../capture/permits/permit-browser/kennesaw.mjs";
import { classifyNumber, parseQpublicPermits, toSourceRecord as qpRecord } from "../../capture/permits/permit-browser/kennesaw-qpublic.mjs";

const LIST = `<main id="content"><div><h3 class="text-center">Permit #: '2025'</h3></div>
<div class="record-table table-responsive d-none d-lg-block"><table class="table table-sm"><thead class="thead-primary"><tr><th scope="col">Permit #</th><th>Primary Site Address</th><th>Application Type</th><th>Status</th><th>View</th></tr></thead> <tbody>
<tr><th scope="row" data-label="Permit #" class="permit-open"><a href="https://kennesaw.portal.iworq.net/KENNESAW/permit/601/29783415">20250216</a></th> <td data-label="Primary Site Address">
   2910 CHEROKEE ST UNIT 100 </td> <td>ZVO - Zoning Verification for Occupancy</td> <td data-label="Status">Approved</td> <td><a href="https://kennesaw.portal.iworq.net/KENNESAW/permit/601/29783415">&nbsp;View</a></td></tr>
<tr><th scope="row"><a href="https://kennesaw.portal.iworq.net/KENNESAW/permit/601/14864680">0</a></th> <td> — </td> <td> — </td> <td> — </td> <td><a href="https://kennesaw.portal.iworq.net/KENNESAW/permit/601/14864680">View</a></td></tr>
</tbody></table></div>
<div id="cc-paginate" class="d-flex justify-content-center"><ul role="navigation" class="pagination"><li aria-current="page" class="page-item active"><span aria-label="Page 1" class="page-link">1</span></li> <li class="page-item"><a href="https://kennesaw.portal.iworq.net/KENNESAW/permits/601?searchField=permitnum_id&amp;search=2025&amp;g-recaptcha-response=03AFabc&amp;page=2" aria-label="Page 2" class="page-link">2</a></li> <li class="page-item"><a href="https://kennesaw.portal.iworq.net/KENNESAW/permits/601?searchField=permitnum_id&amp;search=2025&amp;g-recaptcha-response=03AFabc&amp;page=15" aria-label="Page 15" class="page-link">15</a></li> <li class="page-item"><a href="https://kennesaw.portal.iworq.net/KENNESAW/permits/601?searchField=permitnum_id&amp;search=2025&amp;g-recaptcha-response=03AFabc&amp;page=2" rel="next" aria-label="Next »" class="page-link">›</a></li></ul></div></main>`;

const DETAIL = `<div class="col-sm-12"><h2>Permit Information</h2></div><div class="col-sm-12 columns">
<div class="row"><div class="col">
 Permit Number:
</div><div class="col">
 20260235
</div></div>
<div class="row"><div class="col">Permit Date:</div><div class="col">  10/06/2026 </div></div>
<div class="row"><div class="col">Date Application Received:</div><div class="col" title="10/06/2026"> 10/06/2026 </div></div>
<div class="row"><div class="col">Applicant Name:</div><div class="col" title="A &amp; B"> A &amp; B </div></div>
<div class="row"><div class="col">Primary Site Address:</div><div class="col"> 3541 CHEROKEE ST BLDG 100 </div></div>
<div class="row"><div class="col">Parcel ID Number:</div><div class="col"> 20009901480 </div></div>
<div class="row"><div class="col">Application Type:</div><div class="col"> ZVO - Zoning Verification for Occupancy </div></div>
<div class="row"><div class="col">Description of Request:</div><div class="col"> Administrative </div></div>
<div class="row"><div class="col">Approval Date:</div><div class="col"> 10/09/2026 </div></div>
<div class="row"><div class="col">Action Taken:</div><div class="col"> Denied </div></div>
<div class="row"><div class="col">Status:</div><div class="col"> Denied </div></div>
</div><h2>Property Information</h2><div>Parcel #: 20009901480 <br> 3541 CHEROKEE ST</div>
<h2>Plan Reviews</h2><div class="row">
        <div class="col">
          10/07/2026 -
            Planning/Zoning
        </div><div class="col"> Denied - PRISCILLA COLEY </div></div>
<form><input type="hidden" name="_token" value="SECRET"></form><h2>Letters</h2><div>10/06/2026 - Web Form - Occupancy Verification</div><div id="templates"></div>`;

test("parseListHtml reads rows and pager", () => {
  const r = parseListHtml(LIST);
  assert.equal(r.heading, "Permit #: '2025'");
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], {
    permitNumber: "20250216",
    address: "2910 CHEROKEE ST UNIT 100",
    applicationType: "ZVO - Zoning Verification for Occupancy",
    status: "Approved",
    detailUrl: "https://kennesaw.portal.iworq.net/KENNESAW/permit/601/29783415",
    detailId: "29783415",
  });
  assert.equal(r.rows[1].address, null);
  assert.equal(r.page, 1);
  assert.equal(r.lastPage, 15);
  assert.equal(r.hasNext, true);
});

test("parseDetailHtml + toSourceRecord map the P&Z fields", () => {
  const d = parseDetailHtml(DETAIL);
  assert.equal(d.ok, true);
  assert.equal(d.fields["Parcel ID Number"], "20009901480");
  assert.equal(d.fields["Applicant Name"], "A & B");
  assert.equal(d.propertyParcel, "20009901480");
  assert.equal(d.planReviews.length, 1);
  assert.match(d.planReviews[0], /^10\/07\/2026 - Planning\/Zoning Denied - PRISCILLA COLEY/);
  assert.deepEqual(d.letters, ["10/06/2026 - Web Form - Occupancy Verification"]);
  const rec = toSourceRecord(parseListHtml(LIST).rows[0], d, { listProvenance: { url: "u" }, harvestedAt: "t" });
  assert.equal(rec.sourceRecordId, "29783415");
  assert.equal(rec.permitNumber, "20260235");
  assert.equal(rec.parcelPrinted, "20009901480");
  assert.deepEqual(rec.dates, { opened: "2026-10-06", applied: "2026-10-06", issued: "2026-10-09", completed: null });
  assert.equal(rec.workClass, "Denied");
  assert.equal(rec.status, "Denied");
  assert.equal(rec.detailDone, true);
});

test("redact strips reCAPTCHA and CSRF tokens", () => {
  assert.equal(redact("https://x/601?searchField=a&search=b&g-recaptcha-response=abc&page=2"), "https://x/601?searchField=a&search=b&page=2");
  assert.equal(redact("/601?g-recaptcha-response=zz&sort=x"), "/601?sort=x");
  assert.equal(redact('<input type="hidden" name="_token" value="SECRET">'), '<input type="hidden" name="_token" value="">');
  assert.ok(!redact(LIST).includes("03AFabc"));
});

const QP = `<table class="tabular-data" id="ctlBodyPane_ctl17_ctl01_gvwPermits"><thead><tr>
<th align="left" scope="col">Date</th><th align="right" scope="col">Number</th><th align="right" scope="col">Amount</th><th align="right" scope="col">Purpose</th>
</tr></thead><tbody>
<tr><th align="left" scope="row">05/07/2026</th><td align="right">260780</td><td align="right">$27,000</td><td align="right">DECK</td></tr>
<tr><th align="left" scope="row">01/24/2017</th><td align="right">RP-1-17-15894</td><td align="right">$3,400</td><td align="right">MISC</td></tr>
<tr><th align="left" scope="row">03/02/2004</th><td align="right">0403410</td><td align="right">$0</td><td align="right">&nbsp;</td></tr>
</tbody></table>`;

test("qPublic permits table parse + number attribution", () => {
  const rows = parseQpublicPermits(QP);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].date, rows[0].number, rows[0].amount, rows[0].purpose], ["05/07/2026", "260780", "$27,000", "DECK"]);
  assert.equal(rows[2].purpose, null);
  assert.equal(classifyNumber("260780").owner, "kennesaw");
  assert.equal(classifyNumber("RP-1-17-15894").owner, "kennesaw");
  assert.equal(classifyNumber("RP2003-272").owner, "kennesaw");
  assert.equal(classifyNumber("01-00273").owner, "kennesaw");
  assert.equal(classifyNumber("2005-21").owner, "kennesaw");
  assert.equal(classifyNumber("0403410").owner, "cobb-county");
  assert.equal(classifyNumber("2023-011267").owner, "cobb-county");
  assert.equal(classifyNumber("2014-1234").owner, "cobb-county");
  const rec = qpRecord("20005100190", "4345 RICHMOND PL", rows[0], { url: "q" });
  assert.equal(rec.sourceRecordId, "20005100190:260780:2026-05-07");
  assert.equal(rec.valuation, 27000);
  assert.equal(rec.dates.issued, "2026-05-07");
  assert.equal(rec.parcelPrinted, "20005100190");
});
