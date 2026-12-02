import { validatePermitProfile } from "../permit-profile.mjs";

/**
 * Cobb County, GA permit profile. Mirrors `docs/cobb-sources.yaml`
 * `permits.jurisdictions`; the Roswell river sliver (no Cobb parcels) is
 * cataloged there as excluded and has no runtime route.
 *
 * Routing evidence is the seed's tax district (`tax_dist`), mapped to a
 * routing token by `cobbPermitRoutingToken` in `permit-inputs.mjs`.
 */

function blockedSource({ key, url, blockerType, boundary }) {
  return {
    key,
    url,
    role: "historical-search",
    access: "blocked",
    historicalBoundary: boundary,
    contractorDetailCapability: "unknown",
    adapterKey: null,
    adapterRouteKey: null,
    implementationStatus: "blocked",
    enumerationStatus: "blocked",
    anonymousAccess: false,
    blockerType,
  };
}

const COMDEV = "https://gis.cobbcounty.gov/gisserver/rest/services/comdev";

function custodianSource({ key, url, boundary }) {
  return {
    key,
    url,
    role: "records-information",
    access: "unavailable",
    historicalBoundary: boundary,
    adapterKey: null,
    adapterRouteKey: null,
    enumerationStatus: "blocked",
    anonymousAccess: false,
    blockerType: "custodian-only",
  };
}

export const cobbPermitProfile = validatePermitProfile({
  countyKey: "cobb",
  countyName: "Cobb",
  stateCode: "GA",
  countyFips: "13067",
  parcelIdentifierPattern: "^\\d{11}$",
  parcelIdentifierFormat: "digits-11",
  defaultRoutingPolicy: "explicit-only",
  jurisdictions: [
    {
      key: "cobb-unincorporated",
      name: "Unincorporated Cobb County",
      routingCities: ["UNINCORPORATED COBB"],
      defaultForUnmatchedCity: true,
      // Accela ACA COBBCO: Building, Site Plan Review (Permits), Fire,
      // Licenses, DOT and Sign modules redirect anonymous users to
      // Login.aspx for search AND record detail (verified 2026-11-25). Only
      // Code Enforcement is anonymous. Blocked until the operator decides on
      // a registered account or a records export.
      status: "blocked",
      historicalRecords: true,
      adapterKey: "accela",
      adapterConfig: {
        sourceSystem: "cobb_county_accela_permits",
        baseUrl:
          "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx?module=Building&TabName=Building",
        agencyCode: "COBBCO",
        module: "Building",
        contentFrameName: null,
        countyKey: "cobb",
        countyName: "Cobb",
        parcelIdentifierFormat: "digits-11",
        maximumSearchPages: 10,
        maximumDetailRecords: 100,
        timeoutMs: 30000,
        detailFingerprintVersion: "accela-cobb-v1",
      },
      adapterRoutes: [
        {
          // Supplemental: the county GIS publishes an Accela permit dashboard
          // extract (2025-2026 only, no contractors). The county GIS host
          // answers only through the operator-approved Mullvad Atlanta egress,
          // so the extract is downloaded out of band and this route only reads it.
          key: "county-gis-extract",
          adapterKey: "accela-gis-extract",
          adapterConfig: {
            sourceSystem: "cobb_county_gis_accela_extract_permits",
            baseUrl: `${COMDEV}/Accela_PermitsDashboard/FeatureServer`,
            extractDir: "downloads/cobb/gis/permits-20261125",
            extractLayers: [
              { key: "residential-permits-2026", url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer/4`, kind: "permits" },
              { key: "commercial-permits-2026", url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer/1`, kind: "permits" },
              { key: "multiunit-permits-2026", url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer/3`, kind: "permits" },
              { key: "rescom-inspections-2026", url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer/5`, kind: "permit-inspections" },
              { key: "code-inspections-2026", url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer/0`, kind: "code-cases" },
              { key: "erosion-inspections-2026", url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer/2`, kind: "erosion-cases" },
              { key: "prevyear-2025", url: `${COMDEV}/Accela_Permits_PrevYr/FeatureServer/0`, kind: "prior-year-mixed" },
            ],
            countyKey: "cobb",
            countyName: "Cobb",
            parcelIdentifierFormat: "digits-11",
            historyBoundary: "2025-01 to 2026-11 (dashboard and previous-year layers only)",
            detailFingerprintVersion: "accela-gis-extract-v1",
          },
        },
      ],
      parcelSearchFormat: "digits-only",
      sources: [
        {
          key: "cobb-gis-accela-extract",
          url: `${COMDEV}/Accela_PermitsDashboard/FeatureServer`,
          role: "daily-bulk-export",
          access: "public",
          historicalBoundary:
            "2026 permit/inspection/code layers plus a 2025 previous-year layer (address only); inspection rows reference permits back to 2007",
          contractorDetailCapability: "not-exposed",
          adapterKey: "accela-gis-extract",
          adapterRouteKey: "county-gis-extract",
          implementationStatus: "adapter-implemented",
          historyStartDate: "2025-01-01",
          enumerationStatus: "bounded-only",
          anonymousAccess: true,
        },
        {
          key: "cobbco-aca-building",
          url: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx?module=Building&TabName=Building",
          role: "historical-search",
          access: "blocked",
          historicalBoundary:
            "Accela ACA (agency COBBCO); history depth unverified because search requires login",
          contractorDetailCapability: "unknown",
          adapterKey: "accela",
          adapterRouteKey: "primary",
          implementationStatus: "adapter-implemented-login-gated",
          enumerationStatus: "blocked",
          anonymousAccess: false,
          blockerType: "login",
        },
      ],
      recordsRequest: {
        recipientOffice:
          "Cobb County Community Development (via County Attorney Open Records Center)",
        systemScope:
          "Complete issued building-permit and inspection history with PIN/PARID, contractor and license as printed, valuation and dates, including Mableton-area permits 2023 to 2025-06",
        route: "api-first",
        requestUrl: "https://cobbcountyga.govqa.us/WEBAPP/_rs/SupportHome.aspx",
      },
    },
    {
      key: "mableton",
      name: "City of Mableton",
      routingCities: ["MABLETON"],
      status: "supported",
      historicalRecords: true,
      adapterKey: "cloudpermit",
      adapterConfig: {
        sourceSystem: "mableton_cloudpermit_permits",
        baseUrl: "https://us.cloudpermit.com/",
        brand: "mableton",
        domainGroupId: "US-GA067",
        permitTypes: ["permit-type/P", "permit-type/B"],
        normalizedPermitTypes: ["permit-type/B"],
        bulkPageSize: 500,
        maximumResultRecords: 10000,
        countyKey: "cobb",
        countyName: "Cobb",
        parcelIdentifierFormat: "digits-11",
        historyBoundary: "Cloudpermit go-live 2025-06-13 onward",
        detailFingerprintVersion: "cloudpermit-list-v1",
      },
      parcelSearchFormat: "digits-only",
      sources: [
        {
          key: "mableton-cloudpermit",
          url: "https://us.cloudpermit.com/mableton/public-records",
          role: "historical-search",
          access: "public",
          historicalBoundary: "2025-06-13 onward; earlier Mableton permits are presumed in Cobb Accela",
          contractorDetailCapability: "not-exposed",
          adapterKey: "cloudpermit",
          adapterRouteKey: "primary",
          implementationStatus: "adapter-implemented",
          historyStartDate: "2025-06-13",
          predecessorBoundary:
            "Cobb County Accela COBBCO (2023 incorporation to 2025-06), login-gated",
          enumerationStatus: "certified",
          anonymousAccess: true,
        },
      ],
      recordsRequest: {
        recipientOffice: "City of Mableton Building Department",
        systemScope:
          "Building permits with contractor, license and valuation fields not exposed by the public search",
        route: "api-first",
        requestUrl: "https://us.cloudpermit.com/mableton/public-records",
      },
    },
    {
      key: "powder-springs",
      name: "City of Powder Springs",
      routingCities: ["POWDER SPRINGS"],
      status: "supported",
      historicalRecords: true,
      adapterKey: "civicplus-xlsx-reports",
      adapterConfig: {
        sourceSystem: "powder_springs_monthly_report_permits",
        baseUrl: "https://www.powderspringsga.gov/884/Monthly-Permitting-Reports",
        documentUrlPrefix: "https://www.powderspringsga.gov/DocumentCenter/View/",
        countyKey: "cobb",
        countyName: "Cobb",
        parcelIdentifierFormat: "digits-11",
        historyBoundary: "Monthly reports 2023-01 onward",
        maximumResultRecords: 500,
        detailFingerprintVersion: "civicplus-xlsx-v1",
      },
      parcelSearchFormat: "digits-only",
      sources: [
        {
          key: "powder-springs-monthly-reports",
          url: "https://www.powderspringsga.gov/884/Monthly-Permitting-Reports",
          role: "daily-bulk-export",
          access: "public",
          historicalBoundary: "Permits Issued and Certificate Report xlsx, 2023-01 onward",
          contractorDetailCapability: "not-exposed",
          adapterKey: "civicplus-xlsx-reports",
          adapterRouteKey: "primary",
          implementationStatus: "adapter-implemented",
          historyStartDate: "2023-01-01",
          enumerationStatus: "certified",
          anonymousAccess: true,
        },
      ],
      recordsRequest: {
        recipientOffice: "City of Powder Springs City Clerk",
        systemScope: "Building permits issued before 2023-01 with parcel ID",
        route: "records-first",
        requestUrl: "https://www.powderspringsga.gov/704/Open-Records-Request",
      },
    },
    {
      key: "marietta",
      name: "City of Marietta",
      routingCities: ["MARIETTA"],
      status: "blocked",
      historicalRecords: true,
      adapterKey: null,
      adapterConfig: null,
      parcelSearchFormat: "source-specific",
      sources: [
        blockedSource({
          key: "marietta-sagesgov",
          url: "https://www.sagesgov.com/marietta-ga/portal/search.aspx",
          blockerType: "captcha",
          boundary: "SagesGov, about 2020 onward; reCAPTCHA on search (not attempted)",
        }),
      ],
      recordsRequest: {
        recipientOffice: "City of Marietta City Clerk",
        systemScope:
          "Complete issued building-permit and inspection export with parcel ID, contractor, valuation and dates",
        route: "records-first",
        requestUrl: "https://mariettaga.gov/569/City-Clerk",
      },
    },
    {
      key: "smyrna",
      name: "City of Smyrna",
      routingCities: ["SMYRNA"],
      status: "custodian-only",
      historicalRecords: false,
      adapterKey: null,
      adapterConfig: null,
      parcelSearchFormat: "source-specific",
      sources: [
        custodianSource({
          key: "smyrna-opengov-intake",
          url: "https://smyrnaga.portal.opengov.com",
          boundary: "OpenGov application intake only; record search disabled",
        }),
      ],
      recordsRequest: {
        recipientOffice: "City of Smyrna Office of the City Clerk",
        systemScope:
          "Complete issued building-permit and inspection history with parcel ID",
        route: "records-first",
        requestUrl: "https://smyrnaga.gov/departments/office-of-the-city-clerk",
      },
    },
    {
      key: "austell",
      name: "City of Austell",
      routingCities: ["AUSTELL"],
      status: "blocked",
      historicalRecords: true,
      adapterKey: null,
      adapterConfig: null,
      parcelSearchFormat: "source-specific",
      sources: [
        blockedSource({
          key: "austell-opengov",
          url: "https://austellga.portal.opengov.com/search",
          blockerType: "captcha",
          boundary: "OpenGov search behind Cloudflare Turnstile (not attempted)",
        }),
      ],
      recordsRequest: {
        recipientOffice: "City of Austell City Clerk / Permits",
        systemScope: "Complete issued building-permit history with parcel ID",
        route: "records-first",
        requestUrl: "https://www.austellga.gov/OpenRecordsRequestGeneral.aspx",
      },
    },
    {
      key: "kennesaw",
      name: "City of Kennesaw",
      routingCities: ["KENNESAW"],
      status: "blocked",
      historicalRecords: true,
      adapterKey: null,
      adapterConfig: null,
      parcelSearchFormat: "source-specific",
      sources: [
        blockedSource({
          key: "kennesaw-iworq",
          url: "https://kennesaw.portal.iworq.net/KENNESAW/permits/600",
          blockerType: "network-refused",
          boundary: "iWorQ returns 403 from probe egress (not attempted further)",
        }),
      ],
      recordsRequest: {
        recipientOffice: "City of Kennesaw Building Services",
        systemScope:
          "Complete issued building-permit and inspection export with parcel ID, contractor and valuation",
        route: "records-first",
        requestUrl: "https://kennesawga.justfoia.com/publicportal/home/newrequest",
      },
    },
    {
      key: "acworth",
      name: "City of Acworth",
      routingCities: ["ACWORTH"],
      status: "custodian-only",
      historicalRecords: false,
      adapterKey: null,
      adapterConfig: null,
      parcelSearchFormat: "source-specific",
      sources: [
        custodianSource({
          key: "acworth-building",
          url: "https://www.acworth-ga.gov/",
          boundary: "No public permit search (PDF forms by email/counter)",
        }),
      ],
      recordsRequest: {
        recipientOffice: "City of Acworth Building Department",
        systemScope: "Complete issued building-permit and inspection ledger with parcel ID",
        route: "records-first",
        requestUrl: "https://acworthga.justfoia.com/publicportal/home/track",
      },
    },
  ],
  publication: {
    bucket: "elephant-oracle-query-table",
    propertyQueryTableIpnsLabel: "oracle-query-table-cobb",
    permitTableIpnsLabel: "oracle-permit-table-cobb",
    coverageIpnsLabel: "oracle-dataset-coverage-cobb",
  },
});
