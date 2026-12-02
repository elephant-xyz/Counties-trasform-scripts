import AdmZip from "adm-zip";
import { describe, expect, it } from "vitest";

import {
  isAccelaEdgeDenied,
  isAccelaLoginGate,
  normalizeAccelaPermitDetail,
  parseAccelaSearchPage,
} from "../src/permits/adapters/accela.mjs";
import {
  buildSourceRecords,
  classifyReportLabel,
  excelDate,
  normalizeReportPermit,
  parseReportListing,
  parseReportWorkbook,
  splitTradeContractors,
} from "../src/permits/adapters/civicplus-xlsx-reports.mjs";
import {
  cloudpermitSearchBody,
  localDate,
  normalizeCloudpermitRecord,
} from "../src/permits/adapters/cloudpermit.mjs";
import {
  cobbPermitRoutingToken,
  cobbSeedRowToPermitInput,
} from "../src/counties/cobb/permit-inputs.mjs";
import { requirePermitProfile } from "../src/counties/permit-profiles.mjs";
import { evaluatePermitProfileReadiness } from "../src/permits/readiness.mjs";
import {
  normalizeParcelIdentifierForFormat,
  routePermitJurisdiction,
  tryNormalizeParcelIdentifier,
} from "../src/permits/normalization.mjs";

// All fixtures are synthetic: captured county pages carry real names and
// addresses and are never committed.

const profile = requirePermitProfile("cobb");
const jurisdiction = (key) =>
  profile.jurisdictions.find((candidate) => candidate.key === key);

describe("Cobb permit profile and routing", () => {
  it("registers 8 runtime jurisdictions with 2 supported bulk sources", () => {
    const readiness = evaluatePermitProfileReadiness(profile);
    expect(readiness.ready).toBe(true);
    expect(readiness.statusCounts).toMatchObject({
      supported: 2,
      blocked: 4,
      "custodian-only": 2,
    });
    expect(jurisdiction("cobb-unincorporated")).toMatchObject({
      status: "blocked",
      adapterKey: "accela",
      sources: expect.arrayContaining([
        expect.objectContaining({ key: "cobbco-aca-building", blockerType: "login" }),
        expect.objectContaining({
          key: "cobb-gis-accela-extract",
          access: "public",
          adapterRouteKey: "county-gis-extract",
        }),
      ]),
    });
    expect(readiness.harvestableSourceCount).toBe(3);
  });

  it("keeps the 11-digit PARID as text and strips display dashes only", () => {
    expect(normalizeParcelIdentifierForFormat("digits-11", "01014402280")).toBe(
      "01014402280",
    );
    expect(
      normalizeParcelIdentifierForFormat("digits-11", "19-0925-0-001-0"),
    ).toBe("19092500010");
    expect(tryNormalizeParcelIdentifier("digits-11", "000")).toBeNull();
    expect(tryNormalizeParcelIdentifier("digits-11", "1909530860")).toBeNull();
    expect(() => normalizeParcelIdentifierForFormat("digits-11", "P030931")).toThrow(
      /11-digit/,
    );
  });

  it("routes by tax district and never falls back to the county portal", () => {
    expect(cobbPermitRoutingToken("9 -N")).toBe("UNINCORPORATED COBB");
    expect(cobbPermitRoutingToken("7Y")).toBe("UNINCORPORATED COBB");
    expect(cobbPermitRoutingToken("M -N")).toBe("MABLETON");
    expect(cobbPermitRoutingToken("6   A")).toBe("SMYRNA");
    expect(cobbPermitRoutingToken("ZZ")).toBeNull();
    const input = cobbSeedRowToPermitInput({
      parcel_id: "19072500210",
      tax_dist: "5",
      class: "C3",
    });
    expect(routePermitJurisdiction(profile, input.address_city).key).toBe(
      "powder-springs",
    );
    expect(routePermitJurisdiction(profile, null)).toBeNull();
  });
});

describe("Accela (COBBCO) template adaptations", () => {
  it("treats a Login.aspx redirect or the registration notice as a gate", () => {
    expect(
      isAccelaLoginGate(
        "https://aca-prod.accela.com/COBBCO/Login.aspx?ReturnUrl=%2fCOBBCO%2fCap%2fCapHome.aspx",
        "",
      ),
    ).toBe(true);
    expect(
      isAccelaLoginGate(
        "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx",
        "<p>Notice: This feature requires registration and/or login, please login to continue.</p>",
      ),
    ).toBe(true);
    expect(
      isAccelaLoginGate("https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx", "<p>Search</p>"),
    ).toBe(false);
  });

  it("recognises the Cloudflare edge denial as a stop signal", () => {
    expect(
      isAccelaEdgeDenied(
        "<html><head><title>Access denied | aca-prod.accela.com used Cloudflare to restrict access</title></head></html>",
      ),
    ).toBe(true);
    expect(isAccelaEdgeDenied("<title>Accela Citizen Access</title>")).toBe(false);
  });

  it("reads Cobb's 'Showing x-y of N' total and result links", () => {
    const html = `<body><span class="ACA_SmLabel">Showing 1-2 of 2</span>
      <table><tr><td>01/02/2026</td>
      <td><a href="/COBBCO/Cap/CapDetail.aspx?Module=Building&capID1=26BLD&capID2=00000&capID3=00001">BLD-0001</a></td>
      <td>1 MAIN ST</td><td>Reroof</td><td>Issued</td><td>Residential</td></tr>
      <tr><td>01/03/2026</td>
      <td><a href="/COBBCO/Cap/CapDetail.aspx?Module=Building&capID1=26BLD&capID2=00000&capID3=00002">BLD-0002</a></td>
      <td>1 MAIN ST</td><td>Fence</td><td>Finaled</td><td>Residential</td></tr></table></body>`;
    const parsed = parseAccelaSearchPage(html, {
      pageUrl: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx?module=Building",
    });
    expect(parsed.reportedTotal).toBe(2);
    expect(parsed.references.map((reference) => reference.recordNumber)).toEqual([
      "BLD-0001",
      "BLD-0002",
    ]);
  });

  it("reads a zero-result page as a genuine zero", () => {
    const parsed = parseAccelaSearchPage(
      "<body><span>Your search returned no results. Please modify your search criteria and try again.</span></body>",
      { pageUrl: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx" },
    );
    expect(parsed.noRecords).toBe(true);
    expect(parsed.references).toEqual([]);
  });

  it("takes record identity from ACA label ids and binds the requested parcel", () => {
    const config = {
      ...jurisdiction("cobb-unincorporated").adapterConfig,
      module: "Building",
      detailFingerprintVersion: "accela-cobb-v1",
    };
    const html = `<body><style>.font12px{}</style>
      <span id="ctl00_PlaceHolderMain_lblPermitNumber">BLD-2026-00001</span>
      <span id="ctl00_PlaceHolderMain_lblPermitType">Residential Reroof</span>
      <span id="ctl00_PlaceHolderMain_lblRecordStatus">Issued</span>
      <div>Work Location 1 MAIN ST * Record Details Parcel Number 01014402280</div></body>`;
    const record = normalizeAccelaPermitDetail(
      html,
      {
        recordNumber: null,
        sourceRecordId: "x",
        detailUrl: "https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?Module=Building",
      },
      {
        countyKey: "cobb",
        countyName: "Cobb",
        jurisdiction: jurisdiction("cobb-unincorporated"),
        config,
        requestedParcelIdentifier: "01014402280",
      },
    );
    expect(record).toMatchObject({
      permit_number: "BLD-2026-00001",
      improvement_type: "Residential Reroof",
      improvement_status: "Issued",
      parcel_identifier: "01014402280",
      isRoofPermit: true,
    });
    expect(() =>
      normalizeAccelaPermitDetail(
        html.replace("01014402280", "01014402290"),
        { sourceRecordId: "x", detailUrl: "https://aca-prod.accela.com/x" },
        {
          countyKey: "cobb",
          jurisdiction: jurisdiction("cobb-unincorporated"),
          config,
          requestedParcelIdentifier: "01014402280",
        },
      ),
    ).toThrow(/differs from requested parcel/);
  });
});

describe("Cloudpermit (Mableton)", () => {
  const config = {
    ...jurisdiction("mableton").adapterConfig,
    countyKey: "cobb",
    countyName: "Cobb",
  };
  const item = {
    "address/full-address": "1  TEST   RD",
    "municipality/number": "GA067",
    created: "2026-01-02T03:30:00Z",
    "workspace/permit-type": "permit-type/B",
    "domain/state": "execution.state/permit-issued",
    id: "US-GA067-B-2026-0001",
    "property/id": "18-0087-0-019-0",
  };

  it("sends the transit-JSON search the public UI sends", () => {
    const body = JSON.parse(cloudpermitSearchBody(config, { skip: 500, limit: 500 }));
    expect(body).toEqual([
      "^ ",
      "~:domain-group-id",
      "US-GA067",
      "~:permit-types",
      ["~#set", ["~:permit-type/P", "~:permit-type/B"]],
      "~:skip",
      500,
      "~:limit",
      500,
      "~:sort-condition",
      ["~:submitted", "~:asc"],
    ]);
  });

  it("dates 'Submitted' in the agency time zone, not UTC", () => {
    expect(localDate("2026-01-02T03:30:00Z")).toBe("2026-01-01");
  });

  it("links only to the exactly printed parcel and keeps list fields", () => {
    const record = normalizeCloudpermitRecord(item, {
      config,
      jurisdiction: jurisdiction("mableton"),
      requestedParcelIdentifier: "18008700190",
    });
    expect(record).toMatchObject({
      permit_number: "US-GA067-B-2026-0001",
      improvement_type: "Building Permit",
      improvement_status: "permit-issued",
      application_received_date: "2026-01-01",
      permit_issue_date: null,
      workAddress: "1 TEST RD",
      contractors: [],
    });
    expect(() =>
      normalizeCloudpermitRecord(item, {
        config,
        jurisdiction: jurisdiction("mableton"),
        requestedParcelIdentifier: "18008700200",
      }),
    ).toThrow(/differs from the requested parcel/);
  });
});

function sheetXml(rows) {
  const columns = "ABCDEFGHIJKLMNOP";
  const body = rows
    .map(
      (row, rowIndex) =>
        `<row r="${rowIndex + 1}">${row
          .map((value, columnIndex) =>
            value === null
              ? ""
              : typeof value === "number"
                ? `<c r="${columns[columnIndex]}${rowIndex + 1}"><v>${value}</v></c>`
                : `<c r="${columns[columnIndex]}${rowIndex + 1}" t="inlineStr"><is><t>${value}</t></is></c>`,
          )
          .join("")}</row>`,
    )
    .join("");
  return `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function workbook(rows) {
  const zip = new AdmZip();
  zip.addFile("xl/worksheets/sheet1.xml", Buffer.from(sheetXml(rows)));
  return zip.toBuffer();
}

describe("CivicPlus monthly xlsx reports (Powder Springs)", () => {
  const config = {
    ...jurisdiction("powder-springs").adapterConfig,
    countyKey: "cobb",
    countyName: "Cobb",
  };

  it("lists xlsx documents and classifies label and period", () => {
    const html = `<a href="/DocumentCenter/View/9551/Permits-Issued---August-2026" class="fileType xls"
        aria-label="Permits Issued - August 2026 (Excel spreadsheet) xlsx file">x</a>
      <a href="/DocumentCenter/View/7988/Certificate-Report---Jan-2023" class="fileType xls"
        aria-label="Certificate Report - Jan. 2023 (Excel spreadsheet) xlsx file">y</a>
      <a href="/DocumentCenter/View/8882/Policy" aria-label="Policy (PDF) - Home">z</a>`;
    const documents = parseReportListing(html, {
      pageUrl: "https://www.powderspringsga.gov/884/Monthly-Permitting-Reports",
      documentUrlPrefix: "https://www.powderspringsga.gov/DocumentCenter/View/",
    });
    expect(documents.map((document) => [document.documentId, document.kind, document.period])).toEqual([
      ["7988", "certificate-report", "2023-01"],
      ["9551", "permits-issued", "2026-08"],
    ]);
    expect(classifyReportLabel("Permits Issued-Includes Contractors - Sept. 2023").period).toBe(
      "2023-09",
    );
  });

  it("decides the family from printed headers and keeps contacts as printed", () => {
    const permits = parseReportWorkbook(
      workbook([
        ["PERMTS ISSUED: CITY (August 2026)"],
        ["Permit Number", "Issued Date", "Valuation", "Address", "Parcel ID", "Subdivision", "Permit Type", "Owner Name", "Primary Contractor Company Name", "Trade Contractors", "Total Square Footage "],
        ["26PDR-00001", 46241, 10000, "1 TEST RD", "19086600130", "Sub", "Reroof", "Owner LLC", "Roof Co LLC", "Acme Plumbing, Inc., Best Air", 100],
      ]),
    );
    const certificates = parseReportWorkbook(
      workbook([
        ["CERTIFICATES OF OCCUPANCY (AUGUST 2026)"],
        ["Permit Number", "Certificate", "Certificate Date", "Property Address (Powder Springs 30127", "Parcel"],
        ["26PDR-00001", "C/C", 46250, "1 TEST RD", "19086600130"],
        ["Total", null, null, null, null],
      ]),
    );
    expect(permits.kind).toBe("permits-issued");
    expect(certificates.kind).toBe("certificate-report");
    expect(permits.unknownHeaders).toEqual([]);
    expect(certificates.unknownHeaders).toEqual([]);
    const [record] = buildSourceRecords(
      [
        { ...permits, documentId: "1", url: "https://www.powderspringsga.gov/DocumentCenter/View/1", label: "Permits Issued - August 2026", period: "2026-08", sha256: "a" },
        { ...certificates, documentId: "2", url: "https://www.powderspringsga.gov/DocumentCenter/View/2", label: "Certificate Report - August 2026", period: "2026-08", sha256: "b" },
      ],
      config,
    );
    const normalized = normalizeReportPermit(record, {
      config,
      jurisdiction: jurisdiction("powder-springs"),
      requestedParcelIdentifier: "19086600130",
    });
    expect(normalized).toMatchObject({
      permit_number: "26PDR-00001",
      permit_issue_date: "2026-08-07",
      completion_date: "2026-08-16",
      estimated_job_value: 10000,
      isRoofPermit: true,
    });
    expect(normalized.contractors.map((contact) => [contact.businessName, contact.sourceRole, contact.licenseNumber])).toEqual([
      ["Roof Co LLC", "Primary Contractor", null],
      ["Acme Plumbing, Inc.", "Trade Contractor", null],
      ["Best Air", "Trade Contractor", null],
    ]);
  });

  it("refuses to link conflicting or multi-parcel permits", () => {
    const parsed = (parcel, kind) => ({
      kind,
      documentId: kind,
      url: "https://www.powderspringsga.gov/DocumentCenter/View/1",
      label: kind,
      period: "2023-08",
      sha256: "c",
      records: [{ sheet: "s", rowNumber: 3, skipped: null, printed: {}, fields: { permitNumber: "23PDR-00001", parcelId: parcel } }],
    });
    const [conflict] = buildSourceRecords(
      [parsed("19095300030", "permits-issued"), parsed("19095300180", "certificate-report")],
      config,
    );
    expect(conflict).toMatchObject({ sourceParcelNormalized: null, linkBlocker: "conflicting-printed-parcels" });
    const [multi] = buildSourceRecords([parsed("19067800110 & 19067800120", "permits-issued")], config);
    expect(multi.linkBlocker).toBe("multiple-printed-parcels");
  });

  it("parses Excel serial dates and splits trade contractors conservatively", () => {
    expect(excelDate("44931")).toBe("2023-01-05");
    expect(excelDate("1/5/2023")).toBe("2023-01-05");
    expect(excelDate("12")).toBeNull();
    expect(splitTradeContractors("IES Residential Inc., Northwest Plumbing, Reliance Heating & Air")).toEqual([
      "IES Residential Inc.",
      "Northwest Plumbing",
      "Reliance Heating & Air",
    ]);
    expect(splitTradeContractors("Smith Electric, LLC, Jones Air")).toEqual([
      "Smith Electric, LLC",
      "Jones Air",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Follow-up: conflict resolution, situs matching, county GIS Accela extract.

import {
  resolveConflictingParcels,
} from "../src/permits/adapters/civicplus-xlsx-reports.mjs";
import {
  buildPermitSourceRecords,
  buildPriorYearPermitRecords,
  layerQueryUrl,
  normalizeExtractPermit,
  resolveExtractLink,
  utcDate,
  zonedDate,
} from "../src/permits/adapters/accela-gis-extract.mjs";
import { buildSeedContext } from "../src/permits/seed-link.mjs";
import { parseSitus, situsKey } from "../src/permits/situs-match.mjs";

const SEED_CSV = [
  "parcel_id,source_identifier,situs_address,pin,unit_num,class,tax_dist",
  "19095300180,19095300180,4019 HILLMONT LN,19095300180,,R3,5",
  "19095300030,19095300030,4000 HILLMONT LN,19095300030,,R3,5",
  "20000100010,20000100010,100 OAK ST NW,20000100010,,R3,9",
  "20000100020,20000100020,100 OAK ST SW,20000100020,,R3,9",
  "20000200011,20000200011,7 ELM DR UNIT 1,20000200010,1,R3,9",
  "20000200012,20000200012,7 ELM DR UNIT 2,20000200010,2,R3,9",
  "20000300011,20000300011,9 PINE CT,20000300010,,R3,9",
  "20000400010,20000400010,55 MAPLE LANE,20000400010,,R3,9",
].join("\n");
const seed = buildSeedContext(profile, SEED_CSV);

describe("situs matching", () => {
  it("matches house number, street name and canonical type; ignores directional", () => {
    expect(situsKey(parseSitus("3420 SWEETBRIAR LANE SW"))).toBe("3420|SWEETBRIAR|LN");
    expect(situsKey(parseSitus("2042 LINDA DR- LOT 3"))).toBe("2042|LINDA|DR");
    expect(situsKey(parseSitus("4995 HILL RD UNIT 505"))).toBe("4995|HILL|RD");
    expect(parseSitus("0 MCCLURE RD")).toBeNull();
    expect(parseSitus("ROBINSON RD NW")).toBeNull();
  });
});

describe("Powder Springs conflicting parcels (operator rule)", () => {
  const config = { ...jurisdiction("powder-springs").adapterConfig };
  const row = (parcel, address) => ({ fields: { parcelId: parcel, address } });
  const record = (permitParcel, certParcel, address = "4019 Hillmont Ln", certAddress = "4019 HILLMONT LN") => ({
    permitRows: [row(permitParcel, address)],
    certificateRows: [row(certParcel, certAddress)],
    linkBlocker: "conflicting-printed-parcels",
  });

  it("links to the certificate's new-lot parcel and keeps the parent tract", () => {
    expect(resolveConflictingParcels(record("19095300030", "19095300180"), seed, config)).toMatchObject({
      parcel: "19095300180",
      linkResolution: {
        rule: "certificate-new-lot-parcel",
        certificateParcel: "19095300180",
        parentTractParcel: "19095300030",
      },
    });
  });

  it("stays unlinked when an address differs, the lot is not in the seed, or rows disagree", () => {
    expect(
      resolveConflictingParcels(record("19095300030", "19095300180", "4019 WESTMONT DR"), seed, config).reason,
    ).toBe("certificate-parcel-address-mismatch");
    expect(resolveConflictingParcels(record("19095300030", "19095399999"), seed, config).reason).toBe(
      "certificate-parcel-not-in-seed",
    );
    const twoPermitParcels = {
      permitRows: [row("19095300030", "4019 Hillmont Ln"), row("19095300040", "4019 Hillmont Ln")],
      certificateRows: [row("19095300180", "4019 HILLMONT LN")],
    };
    expect(resolveConflictingParcels(twoPermitParcels, seed, config).reason).toBe(
      "conflicting-parcels-within-permit-rows",
    );
  });
});

describe("County GIS Accela extract", () => {
  const route = jurisdiction("cobb-unincorporated").adapterRoutes.find(
    (candidate) => candidate.key === "county-gis-extract",
  );
  const config = { ...route.adapterConfig };
  const url = (n) => `https://gis.cobbcounty.gov/gisserver/rest/services/comdev/Accela_PermitsDashboard/FeatureServer/${n}`;
  const layers = [
    {
      key: "residential-permits-2026",
      url: url(4),
      kind: "permits",
      rows: [
        { OBJECTID: 1, PermitNo: "2026-000001", PermitType: "New Home", DateIssued: 1768262400000, ParcelNo: "20000300010", StreetNo: 9, StreetName: "PINE", StreetType: "CT", PermitStatus: "Issued", JobValueCalc: 100 },
        { OBJECTID: 2, PermitNo: "2026-000002", PermitType: "New Home", DateIssued: 1768262400000, ParcelNo: "20000200010", StreetNo: 7, StreetName: "ELM", StreetType: "DR", PermitStatus: "Issued" },
      ],
    },
    {
      key: "rescom-inspections-2026",
      url: url(5),
      kind: "permit-inspections",
      rows: [
        { OBJECTID: 3, PermitNo: "2026-000001", ParcelNo: "20000300010", InspType: "Electrical Final", STATUS: "PASS", InspDate: 1770000000000, StreetNo: 9, StreetName: "PINE CT" },
        { OBJECTID: 4, PermitNo: "2026-000001", ParcelNo: "20000300010", InspType: "Building Final", STATUS: "PASS", InspDate: 1771000000000, StreetNo: 9, StreetName: "PINE CT" },
        { OBJECTID: 5, PermitNo: "2007-000009", ParcelNo: "20000400010", InspType: "Building Final", STATUS: "FAIL0", InspDate: 1771000000000, Type: "Residential", SubType: "Pool", StreetNo: 55, StreetName: "MAPLE", StreetType: "LANE" },
      ],
    },
  ];

  it("dates date-only fields in UTC and timestamps in the agency zone", () => {
    expect(utcDate(1768262400000)).toBe("2026-01-13");
    expect(zonedDate(1768262400000)).toBe("2026-01-12");
    expect(layerQueryUrl(url(4), "PermitNo='2026-000001'")).toBe(
      `${url(4)}/query?where=PermitNo%3D%272026-000001%27&outFields=*&f=json`,
    );
  });

  it("keys by permit number and links exact PARID, then a single-account land PIN", () => {
    const records = buildPermitSourceRecords(layers, config);
    expect(records.map((record) => record.permitNumber).sort()).toEqual([
      "2007-000009",
      "2026-000001",
      "2026-000002",
    ]);
    const byNumber = Object.fromEntries(records.map((record) => [record.permitNumber, record]));
    expect(resolveExtractLink(byNumber["2026-000001"], seed)).toMatchObject({
      parcel: "20000300011",
      linkResolution: { rule: "land-pin-single-account", printedParcel: "20000300010" },
    });
    expect(resolveExtractLink(byNumber["2026-000002"], seed)).toMatchObject({
      parcel: null,
      reason: "land-pin-multiple-accounts",
      pinAccountCount: 2,
    });
    expect(resolveExtractLink(byNumber["2007-000009"], seed).parcel).toBe("20000400010");
  });

  it("takes the final-inspection date only from a passed Building Final", () => {
    const records = buildPermitSourceRecords(layers, config);
    const permit = records.find((record) => record.permitNumber === "2026-000001");
    const normalized = normalizeExtractPermit(permit, {
      config: { ...config, countyKey: "cobb", countyName: "Cobb" },
      jurisdiction: jurisdiction("cobb-unincorporated"),
      requestedParcelIdentifier: "20000300011",
    });
    expect(normalized).toMatchObject({
      permit_number: "2026-000001",
      permit_issue_date: "2026-01-13",
      final_inspection_date: zonedDate(1771000000000),
      completion_date: null,
      estimated_job_value: 100,
      contractors: [],
    });
    expect(normalized.inspections).toHaveLength(2);
    const inspectionOnly = records.find((record) => record.permitNumber === "2007-000009");
    expect(
      normalizeExtractPermit(inspectionOnly, {
        config,
        jurisdiction: jurisdiction("cobb-unincorporated"),
        requestedParcelIdentifier: "20000400010",
      }),
    ).toMatchObject({ final_inspection_date: null, permit_issue_date: null, improvement_type: "Residential: Pool" });
  });

  it("links prior-year permit rows only on an exact unique situs", () => {
    const priorYear = buildPriorYearPermitRecords({
      key: "prevyear-2025",
      url: "https://gis.cobbcounty.gov/gisserver/rest/services/comdev/Accela_Permits_PrevYr/FeatureServer/0",
      kind: "prior-year-mixed",
      rows: [
        { OBJECTID: 10, InpDataSrc: "Res_Permits", DateIssued: 1756857600000, StreetNo: 55, StreetName: "MAPLE", StreetType: "LN" },
        { OBJECTID: 11, InpDataSrc: "Comm_Permits", DateIssued: 1756857600000, StreetNo: 100, StreetName: "OAK", StreetType: "ST" },
        { OBJECTID: 12, InpDataSrc: "ResCom_Inspections", StreetNo: 55, StreetName: "MAPLE", StreetType: "LN" },
      ],
    });
    expect(priorYear.map((record) => record.sourceRecordId)).toEqual([
      "prevyear-2025:OBJECTID=10",
      "prevyear-2025:OBJECTID=11",
    ]);
    expect(resolveExtractLink(priorYear[0], seed).parcel).toBe("20000400010");
    expect(resolveExtractLink(priorYear[1], seed)).toMatchObject({
      parcel: null,
      reason: "situs-ambiguous",
      situsAccountCount: 2,
    });
  });
});
