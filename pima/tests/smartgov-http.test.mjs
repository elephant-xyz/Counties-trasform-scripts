import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  createSmartGovHttpAdapter,
  formValidatorToken,
  parseSmartGovLandingPage,
  parseSmartGovParcelPage,
  parseSmartGovParcelSearchPage,
  parseSmartGovSearchResults,
} from "../src/permits/adapters/smartgov-http.mjs";

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures/smartgov-oro-valley",
);
const fixture = (name) => readFileSync(path.join(fixtureRoot, name), "utf8");
const ORIGIN = "https://twn-orovalley-az.smartgovcommunity.com";
const PARCEL_ID = "7a0eaa88-5ed7-4f92-aedd-d676d1dc0f10";
const CASE_ID = "a0fd5f90-efa7-41b9-a07c-b2c7000fcf63";

const jurisdiction = {
  key: "oro-valley",
  adapterConfig: {
    sourceSystem: "pima_oro_valley_smartgov_permits",
    baseUrl: `${ORIGIN}/Parcels/ParcelHome`,
    module: "Permitting",
    minimumDelayMs: 1500,
    transport: "http",
    parcelIdentifierFormat: "pima-parcel",
  },
};
const idlePacer = { wait: async () => {}, ok() {}, limited() {} };

function response(status, body = "", headers = {}) {
  return new Response(status === 302 ? null : body, { status, headers });
}

describe("SmartGov HTTP parsers (Oro Valley)", () => {
  it("reads every application and its description from the parcel page", () => {
    const page = parseSmartGovParcelPage(fixture("parcel-22401194A.html"), {
      pageUrl: `${ORIGIN}/Parcels/ParcelDetail/Index/${PARCEL_ID}`,
    });
    expect(page).toMatchObject({
      parcelId: PARCEL_ID,
      parcelNumber: "22401194A",
      counts: { Pending: 0, Issued: 1, Closed: 6 },
      reportedApplications: 7,
    });
    expect(page.details.Acres).toBe("21.45210041");
    expect(page.zoning).toEqual([{ Zone: "PAD", Begin: "6/17/2022", End: null }]);
    expect(page.applications).toHaveLength(7);
    expect(page.applications[0]).toMatchObject({
      caseId: CASE_ID,
      permitNumber: "2500833",
      module: "Permitting",
      permitType: "Type 3 Grading (Utility, Stockpile, Misc)",
      status: "Permit Issued",
      submitted: "4/21/2025",
      issued: "11/25/2026",
      closed: null,
    });
    expect(page.applications[0].description).toMatch(/^Replace and existing failing masonry/);
    expect(page.applications.at(-1).description).toBeNull();
  });

  it("accepts a parcel without applications and lists cancelled ones beyond the counts", () => {
    const empty = parseSmartGovParcelPage(fixture("parcel-21916016A-empty.html"));
    expect(empty.reportedApplications).toBe(0);
    expect(empty.applications).toEqual([]);
    const cancelled = parseSmartGovParcelPage(fixture("parcel-223072210-cancelled.html"));
    expect(cancelled.reportedApplications).toBe(2);
    expect(cancelled.applications.map((entry) => entry.status)).toEqual([
      "Finaled",
      "Application Cancelled",
      "Finaled",
    ]);
  });

  it("reads search rows with status date and primary parties", () => {
    const parsed = parseSmartGovSearchResults(fixture("search-page-22401194A.html"));
    expect(parsed.total).toBe(7);
    expect(parsed.rows).toHaveLength(7);
    expect(parsed.rows[0]).toMatchObject({
      caseId: CASE_ID,
      permitNumber: "2500833",
      status: "Permit Issued",
      statusDate: "2026-11-25",
      primaryContact: "Perko, Kevin",
      primaryContractor: "Leiber Excavation and Construction LLC",
    });
    expect(parsed.rows[1].parties).toEqual([]);
  });

  it("identifies an application without a record number by its reference number", () => {
    const landing = parseSmartGovLandingPage(fixture("landing-reference-26-2255.html"));
    expect(landing).toMatchObject({
      permitNumber: "REFERENCE-26-2255",
      status: "Application Cancelled",
      parcelNumbers: ["219050330"],
    });
  });

  it("reads the landing page header, dates and sections", () => {
    const landing = parseSmartGovLandingPage(fixture("landing-2500833.html"));
    expect(landing).toMatchObject({
      caseId: CASE_ID,
      permitNumber: "2500833",
      status: "Permit Issued",
      referenceNumber: "REFERENCE-25-0829",
      category: "Engineering Permits (Grading, Right-of-Way, Floodplain)",
      currentFeesDue: 0,
      workAddress: "300 W NARANJA DR, TUCSON, AZ 85737",
      parcelNumbers: ["22401194A"],
      dates: {
        created: "2025-04-21",
        submitted: "2025-04-21",
        approved: "2025-05-30",
        issued: "2026-11-25",
        closed: null,
        expires: "2027-05-24",
      },
    });
    const contacts = landing.sections.find((section) => section.id === "contacts-section");
    expect(contacts.tables[0].rows.map((row) => [row.Contact, row.Role])).toEqual([
      ["Perko, Kevin", "Submitter of the Application"],
      ["MONTERRA HILLS HOA INC", "Owner of Record"],
    ]);
  });

  it("recognizes an unknown parcel", () => {
    expect(parseSmartGovParcelSearchPage(fixture("parcel-search-no-results.html"))).toEqual({
      noResults: true,
      parcels: [],
    });
  });

  it("builds the portal's form validator token shape", () => {
    expect(formValidatorToken(Date.UTC(2026, 10, 28))).toMatch(/^[a-z0-9]{18}$/);
  });
});

describe("SmartGov HTTP adapter", () => {
  function portal(overrides = {}) {
    const calls = [];
    const fetchImpl = async (url, init) => {
      const { pathname } = new URL(url);
      calls.push(`${init.method} ${pathname}`);
      if (overrides[pathname]) return overrides[pathname](init);
      if (pathname === "/Parcels/ParcelHome/ParcelSelected") {
        return response(302, "", { location: `/Parcels/ParcelDetail/Index/${PARCEL_ID}?_conv=1` });
      }
      if (pathname.startsWith("/Parcels/ParcelDetail/Index/")) {
        return response(200, fixture("parcel-22401194A.html"));
      }
      if (pathname === "/ApplicationPublic/ApplicationSearchAdvanced/SearchPage") {
        expect(init.body).toContain("PrimaryParcel.Parcel.ParcelNumber=22401194A");
        expect(init.body).toContain("_applicationSearchPage=0");
        return response(200, fixture("search-page-22401194A.html"));
      }
      if (pathname === `/PermittingPublic/PermitLandingPagePublic/Index/${CASE_ID}`) {
        return response(200, fixture("landing-2500833.html"));
      }
      throw new Error(`unexpected ${pathname}`);
    };
    return { calls, fetchImpl };
  }

  it("sends three calls per parcel and one per permit, and keeps every section", async () => {
    const { calls, fetchImpl } = portal();
    const adapter = createSmartGovHttpAdapter(jurisdiction, { fetchImpl, pacer: idlePacer });
    const references = await adapter.searchParcel("224-01-194A");
    expect(references).toHaveLength(7);
    expect(references.reconciliation).toMatchObject({
      parcelFound: true,
      reported: 7,
      listed: 7,
      extracted: 7,
      searchReported: 7,
      searchOnly: 0,
    });
    const record = await adapter.fetchPermitDetail(references[0]);
    expect(calls).toEqual([
      "POST /Parcels/ParcelHome/ParcelSelected",
      `GET /Parcels/ParcelDetail/Index/${PARCEL_ID}`,
      "POST /ApplicationPublic/ApplicationSearchAdvanced/SearchPage",
      `GET /PermittingPublic/PermitLandingPagePublic/Index/${CASE_ID}`,
    ]);
    expect(record).toMatchObject({
      parcel_identifier: "22401194A",
      permit_number: "2500833",
      improvement_type: "Type 3 Grading (Utility, Stockpile, Misc)",
      improvement_status: "Permit Issued",
      permit_issue_date: "2026-11-25",
      application_received_date: "2025-04-21",
      opened_date: "2025-04-21",
      expiration_date: "2027-05-24",
      workAddress: "300 W NARANJA DR, TUCSON, AZ 85737",
      sourceRecordId: CASE_ID,
      contractors: [
        expect.objectContaining({
          businessName: "Leiber Excavation and Construction LLC",
          sourceRole: "primary contractor",
        }),
      ],
    });
    expect(record.description).toMatch(/gabion wall/);
    expect(record.sourcePayload).toMatchObject({
      referenceNumber: "REFERENCE-25-0829",
      dates: { approved: "2025-05-30" },
      searchRow: { statusDate: "2026-11-25" },
    });
    expect(record.sourcePayload.sections.map((section) => section.id)).toEqual([
      "projectsection-section",
      "contacts-section",
    ]);
  });

  it("keeps a permit the requested parcel's page lists under another parcel", async () => {
    const { fetchImpl } = portal();
    const adapter = createSmartGovHttpAdapter(jurisdiction, { fetchImpl, pacer: idlePacer });
    const [reference] = await adapter.searchParcel("224-01-194A");
    const elsewhere = { ...reference, requestedParcelIdentifier: "224011950" };
    const record = await adapter.fetchPermitDetail(elsewhere);
    expect(record.parcel_identifier).toBe("224011950");
    expect(record.sourcePayload.sourceParcelIdentifiers).toEqual(["22401194A"]);
    await expect(
      adapter.fetchPermitDetail({ ...elsewhere, parcelEntry: null }),
    ).rejects.toMatchObject({ code: "smartgov_parcel_mismatch" });
  });

  it("skips the search for a known parcel without applications", async () => {
    const { calls, fetchImpl } = portal({
      "/Parcels/ParcelDetail/Index/7a0eaa88-5ed7-4f92-aedd-d676d1dc0f10": () =>
        response(200, fixture("parcel-21916016A-empty.html")),
    });
    const adapter = createSmartGovHttpAdapter(jurisdiction, { fetchImpl, pacer: idlePacer });
    const references = await adapter.searchParcel("21916016A");
    expect(references).toHaveLength(0);
    expect(references.reconciliation).toMatchObject({ parcelFound: true, reported: 0, listed: 0 });
    expect(calls).toHaveLength(2);
  });

  it("treats the AWS WAF CAPTCHA as a block and pauses the host", async () => {
    let pausedFor = null;
    const pacer = { ...idlePacer, limited: (seconds) => (pausedFor = seconds) };
    const { fetchImpl } = portal({
      "/ApplicationPublic/ApplicationSearchAdvanced/SearchPage": () =>
        response(405, fixture("waf-captcha.html"), { "x-amzn-waf-action": "captcha" }),
    });
    const adapter = createSmartGovHttpAdapter(jurisdiction, { fetchImpl, pacer });
    await expect(adapter.searchParcel("22401194A")).rejects.toMatchObject({
      classification: "blocked",
      code: "smartgov_waf_challenge",
    });
    expect(pausedFor).toBe(900);
    expect(adapter.stats.challenged).toHaveLength(1);
  });
});
