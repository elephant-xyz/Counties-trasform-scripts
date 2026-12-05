import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  createMaranaCityViewAdapter,
  parseCityViewPropertyPage,
  parseCityViewStatusPage,
} from "../src/permits/adapters/marana-cityview.mjs";

const fixture = (name) =>
  readFileSync(new URL(`./fixtures/marana-cityview/${name}`, import.meta.url), "utf8");
const BASE = "https://cityview.maranaaz.gov";
const SECTIONS = ["Permit Applications", "Engineering Permit Applications", "Development Permit Applications"];

function adapterWith(pages) {
  const requested = [];
  const adapter = createMaranaCityViewAdapter(
    { key: "marana", adapterConfig: { sourceSystem: "pima_marana_cityview_permits", baseUrl: BASE } },
    {
      pacer: { wait: async () => {}, ok() {}, limited() {} },
      fetchImpl: async (url) => {
        requested.push(url);
        const key = Object.keys(pages).find((fragment) => url.includes(fragment));
        return new Response(pages[key] ?? "", { status: key ? 200 : 404 });
      },
    },
  );
  return { adapter, requested };
}

describe("Marana CityView parsers", () => {
  it("lists every application on the parcel by module", () => {
    const parsed = parseCityViewPropertyPage(fixture("property-21737060A.html"), {
      baseUrl: BASE,
      sections: SECTIONS,
    });
    expect(parsed.found).toBe(true);
    expect(parsed.parcel).toBe("21737060A");
    expect(parsed.counts).toMatchObject({
      "Permit Applications": 30,
      "Engineering Permit Applications": 6,
      "Development Permit Applications": 3,
    });
    expect(parsed.references).toHaveLength(39);
    expect(parsed.references[0]).toMatchObject({
      recordNumber: "B2609-165",
      detailUrl: `${BASE}/Permit/StatusReference?referenceNumber=B2609-165`,
      applicationType: "Legacy Miscellaneous",
      status: "Returned for Correction",
      permits: "Legacy Miscellaneous",
      description: "ADD OUTLET FOR PRINTER (PANEL NLA2E-2 CIRCUT32)",
    });
  });

  it("reads a missing property as not found", () => {
    expect(
      parseCityViewPropertyPage(fixture("property-not-found.html"), { baseUrl: BASE, sections: SECTIONS }).found,
    ).toBe(false);
  });

  it("keeps summary, locations, sub-permits and submittals", () => {
    const page = parseCityViewStatusPage(fixture("status-PRBA202623312.html"));
    expect(page.summary).toMatchObject({
      "Application Number": "PRBA202623312",
      "Application Type": "Blasting Activity",
      "Category of Work": "New",
      "Application Date": "10/26/2026",
      "Expiration Date": "04/26/2027",
    });
    expect(page.permits).toEqual([
      {
        permitNumber: "PRBA202623312-GR1",
        "Permit Type": "Major Grading T2",
        "Permit Status": "Issued",
        "Date Issued": "10/26/2026",
        "Expiration Date": "04/26/2027",
      },
    ]);
    expect(page.submittals).toHaveLength(2);
    expect(page.sectionText.Submittals).toContain("Submittal Accepted");
  });

  it("separates location labels from values", () => {
    const page = parseCityViewStatusPage(fixture("status-F2602-007.html"));
    expect(page.locations.properties).toEqual([{ value: "21737060A", label: "Property" }]);
    expect(page.locations.addresses).toEqual([
      { value: "11555 W CIVIC CENTER DR BLDG D", label: "* Address" },
    ]);
  });
});

describe("Marana CityView adapter", () => {
  it("mines a parcel with one listing request plus one request per permit", async () => {
    const { adapter, requested } = adapterWith({
      "searchValue=21737060A": fixture("property-21737060A.html"),
      "referenceNumber=F2602-007": fixture("status-F2602-007.html"),
    });
    const references = await adapter.searchParcel("217-37-060A", { requestedPropertyId: null });
    expect(references.reconciliation).toMatchObject({ reported: 39, extracted: 39 });
    const record = await adapter.fetchPermitDetail(
      references.find((reference) => reference.recordNumber === "F2602-007"),
    );
    expect(record).toMatchObject({
      parcel_identifier: "21737060A",
      permit_number: "F2602-007",
      improvement_type: "Fire",
      improvement_status: "Closed",
      application_received_date: "2026-02-23",
      permit_issue_date: "2026-04-07",
      final_inspection_date: "2026-05-07",
      workAddress: "11555 W CIVIC CENTER DR BLDG D",
      description: "INSTALL STARLINK DIALER TO EXISTING FIRE ALARM",
    });
    expect(requested).toHaveLength(2);
  });

  it("keeps a permit filed on a parent parcel under the requested parcel", async () => {
    const { adapter } = adapterWith({ "referenceNumber=F2602-007": fixture("status-F2602-007.html") });
    const record = await adapter.fetchPermitDetail({
      recordNumber: "F2602-007",
      detailUrl: `${BASE}/Permit/StatusReference?referenceNumber=F2602-007`,
      requestedParcelIdentifier: "218313600",
      requestedPropertyId: null,
    });
    expect(record.parcel_identifier).toBe("218313600");
    expect(record.sourcePayload.locations.properties[0].value).not.toBe("218313600");
  });
});
