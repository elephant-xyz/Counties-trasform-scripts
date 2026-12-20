import { validatePermitProfile } from "../permit-profile.mjs";

// Sources and evidence: runtime/docs/pima-sources.yaml (permits) and
// reference/permit-source-discovery.md. Routing uses the Pima County GIS parcel
// centroid jurisdiction (JURIS_OL), written into each property row's city.

const TUCSON = "https://mapdata.tucsonaz.gov/arcgis/rest/services/PublicMaps";
const TUCSON_ENERGOV_FIELDS = {
  permitNumber: "NUMBER",
  permitType: "TYPE",
  status: "STATUS",
  description: "DESCRIPTION",
  address: "ADDRESS",
  parcelIdentifier: "PARCEL",
  issuedAt: "ISSUEDATE",
  appliedAt: "APPLYDATE",
  completedAt: "COMPLETEDATE",
  estimatedValue: "VALUE",
};

function arcgis(sourceSystem, layerUrl, parcelField, fieldMap, version) {
  return {
    sourceSystem,
    baseUrl: layerUrl,
    layerUrl,
    objectIdField: "OBJECTID",
    parcelField,
    fieldMap,
    bulkPageSize: 1_000,
    bulkConcurrency: 2,
    maximumResultRecords: 2_000,
    minimumDelayMs: 500,
    detailFingerprintVersion: version,
  };
}

function accela(sourceSystem, agencyCode) {
  return {
    sourceSystem,
    baseUrl: `https://aca-prod.accela.com/${agencyCode}/Cap/CapHome.aspx?module=Building`,
    agencyCode,
    module: "Building",
    contentFrameName: null,
    minimumDelayMs: 1_500,
    transport: "http",
    maximumSearchPages: 200,
    maximumDetailRecords: 2_000,
    detailFingerprintVersion: `accela-pima-v2`,
    parcelIdentifierFormat: "pima-parcel",
  };
}

function closed(key, name, cities, status, source, recordsRequest) {
  return {
    key,
    name,
    routingCities: cities,
    status,
    historicalRecords: source.role === "historical-search",
    adapterKey: null,
    adapterConfig: null,
    parcelSearchFormat: "source-specific",
    sources: [source],
    recordsRequest,
  };
}

export const pimaPermitProfile = validatePermitProfile({
  countyKey: "pima",
  countyName: "Pima",
  stateCode: "AZ",
  countyFips: "04019",
  parcelIdentifierPattern: "^\\d{8}[0-9A-Z]$",
  parcelIdentifierFormat: "pima-parcel",
  defaultRoutingPolicy: "explicit-only",
  jurisdictions: [
    {
      key: "tucson",
      name: "City of Tucson",
      routingCities: ["TUCSON"],
      status: "supported",
      historicalRecords: true,
      adapterKey: "arcgis-feature-service",
      adapterConfig: arcgis(
        "pima_tucson_pdsd_all_permits",
        `${TUCSON}/OpenData_PropertyPlanning/MapServer/2`,
        null,
        {
          permitNumber: "PERMIT_NUMBER",
          permitType: "TYPE",
          status: "STATUS",
          description: "DESCRIPTION",
          address: "ADDRESSFULL",
          issuedAt: "DATEISSUED",
          appliedAt: "ENTERED_DATE",
          estimatedValue: "Valuation",
        },
        "tucson-permits-all-arcgis-v1",
      ),
      adapterRoutes: [
        {
          key: "energov-residential",
          adapterKey: "arcgis-feature-service",
          adapterConfig: arcgis(
            "pima_tucson_energov_residential_permits",
            `${TUCSON}/PermitsCode/MapServer/85`,
            "PARCEL",
            TUCSON_ENERGOV_FIELDS,
            "tucson-energov-residential-arcgis-v1",
          ),
        },
        {
          key: "energov-commercial",
          adapterKey: "arcgis-feature-service",
          adapterConfig: arcgis(
            "pima_tucson_energov_commercial_permits",
            `${TUCSON}/PermitsCode/MapServer/81`,
            "PARCEL",
            TUCSON_ENERGOV_FIELDS,
            "tucson-energov-commercial-arcgis-v1",
          ),
        },
      ],
      parcelSearchFormat: "source-specific",
      sources: [
        {
          key: "pdsd-permits-all",
          url: `${TUCSON}/OpenData_PropertyPlanning/MapServer/2`,
          role: "daily-bulk-export",
          access: "public",
          historicalBoundary:
            "Legacy permit system, issue dates 1992-10-29 to about 2022-10; address and point only, no parcel field.",
          contractorDetailCapability: "not-exposed",
          adapterKey: "arcgis-feature-service",
          enumerationStatus: "certified",
          reportedCount: 657_156,
          historyStartDate: "1992-10-29",
          anonymousAccess: true,
        },
        {
          key: "energov-residential",
          url: `${TUCSON}/PermitsCode/MapServer/85`,
          role: "daily-bulk-export",
          access: "public",
          historicalBoundary:
            "EnerGov residential building permits with parcel, issue dates from 1997-08, refreshed nightly.",
          contractorDetailCapability: "not-exposed",
          adapterKey: "arcgis-feature-service",
          adapterRouteKey: "energov-residential",
          enumerationStatus: "certified",
          reportedCount: 20_424,
          anonymousAccess: true,
        },
        {
          key: "energov-commercial",
          url: `${TUCSON}/PermitsCode/MapServer/81`,
          role: "daily-bulk-export",
          access: "public",
          historicalBoundary:
            "EnerGov commercial building permits with parcel, issue dates from 1998.",
          contractorDetailCapability: "not-exposed",
          adapterKey: "arcgis-feature-service",
          adapterRouteKey: "energov-commercial",
          enumerationStatus: "certified",
          reportedCount: 5_014,
          anonymousAccess: true,
        },
        {
          key: "pro-parcel",
          url: "https://pro.tucsonaz.gov/parcel_search/",
          role: "historical-search",
          access: "manual-only",
          historicalBoundary:
            "Property Research Online by parcel; permits and documents mostly 2006 onward.",
          blockerType: "adapter-unavailable",
          enumerationStatus: "unknown",
          anonymousAccess: true,
        },
      ],
      recordsRequest: {
        recipientOffice: "City of Tucson Planning and Development Services, Records",
        systemScope:
          "Building permits and plans not on PRO, including microfiche from the mid-1950s",
        route: "api-first",
        requestUrl: "https://tdc-online.tucsonaz.gov/",
      },
    },
    {
      key: "unincorporated-pima",
      name: "Unincorporated Pima County",
      routingCities: ["UNINCORPORATED PIMA COUNTY"],
      defaultForUnmatchedCity: true,
      status: "supported",
      historicalRecords: true,
      adapterKey: "accela",
      adapterConfig: accela("pima_county_accela_permits", "PIMA"),
      parcelSearchFormat: "source-specific",
      sources: [
        {
          key: "accela",
          url: "https://aca-prod.accela.com/PIMA/Cap/CapHome.aspx?module=Building",
          role: "historical-search",
          access: "public",
          historicalBoundary:
            "Anonymous Accela parcel search; legacy rows from 1995 (PMSHIST); permit cards before about 1998 are address-keyed scans.",
          contractorDetailCapability: "public-detail",
          adapterKey: "accela",
          enumerationStatus: "bounded-only",
          anonymousAccess: true,
        },
      ],
      recordsRequest: {
        recipientOffice: "Pima County Development Services, Building and Site Development",
        systemScope:
          "Building permit history and permit cards before Accela, by parcel or address",
        route: "records-first",
        requestUrl: "https://www.pima.gov/records-search",
      },
    },
    closed(
      "sahuarita",
      "Town of Sahuarita",
      ["SAHUARITA"],
      "manual-only",
      {
        key: "accela",
        url: "https://aca-prod.accela.com/TOS/Cap/CapHome.aspx?module=Building",
        role: "historical-search",
        access: "manual-only",
        historicalBoundary:
          "Accela tenant TOS loads anonymously but every search (parcel, address, project name, permit number, 1986 to today) returns no results, in a browser and over HTTP (2026-11-28).",
        blockerType: "source-unavailable",
        enumerationStatus: "unknown",
        anonymousAccess: true,
      },
      {
        recipientOffice: "Town of Sahuarita Planning and Building Department",
        systemScope: "Building-permit history by parcel (buildapps@sahuaritaaz.gov)",
        route: "records-first",
        requestUrl: "https://sahuaritaaz.gov/797/Permit-Search",
      },
    ),
    {
      key: "marana",
      name: "Town of Marana",
      routingCities: ["MARANA"],
      status: "supported",
      historicalRecords: true,
      adapterKey: "cityview",
      adapterConfig: {
        sourceSystem: "pima_marana_cityview_permits",
        baseUrl: "https://cityview.maranaaz.gov",
        minimumDelayMs: 1_500,
        applicationSections: [
          "Permit Applications",
          "Engineering Permit Applications",
          "Development Permit Applications",
        ],
        detailFingerprintVersion: "marana-cityview-v1",
        parcelIdentifierFormat: "pima-parcel",
      },
      parcelSearchFormat: "source-specific",
      sources: [
        {
          key: "cityview",
          url: "https://cityview.maranaaz.gov/Property/PropertyReview",
          role: "historical-search",
          access: "public",
          historicalBoundary:
            "Anonymous CityView parcel page from 2021-10-01 (B2110-001); fees, inspections, contacts and valuation are shown only to signed-in applicants.",
          contractorDetailCapability: "not-exposed",
          adapterKey: "cityview",
          enumerationStatus: "bounded-only",
          anonymousAccess: true,
        },
        {
          key: "etrakit",
          url: "https://www.maranaegov.com/eTRAKiT/Search/permit.aspx",
          role: "historical-search",
          access: "blocked",
          historicalBoundary:
            "eTRAKiT holds 2002 to September 2021; its search postback returns a Cloudflare managed challenge.",
          blockerType: "captcha",
          enumerationStatus: "unknown",
          anonymousAccess: true,
        },
      ],
      recordsRequest: {
        recipientOffice: "Town of Marana Development Services",
        systemScope: "Building-permit history by parcel from eTRAKiT, 2002 to September 2021",
        route: "records-first",
        requestUrl: "https://www.maranaaz.gov/Departments/Development-Services",
      },
    },
    {
      key: "oro-valley",
      name: "Town of Oro Valley",
      routingCities: ["ORO VALLEY"],
      status: "supported",
      historicalRecords: true,
      adapterKey: "smartgov-http",
      adapterConfig: {
        sourceSystem: "pima_oro_valley_smartgov_permits",
        baseUrl: "https://twn-orovalley-az.smartgovcommunity.com/Parcels/ParcelHome",
        module: "Permitting",
        minimumDelayMs: 3_500,
        transport: "http",
        maximumSearchPages: 200,
        maximumDetailRecords: 2_000,
        detailFingerprintVersion: "smartgov-http-v1",
        parcelIdentifierFormat: "pima-parcel",
      },
      parcelSearchFormat: "source-specific",
      sources: [
        {
          key: "smartgov",
          url: "https://twn-orovalley-az.smartgovcommunity.com/Parcels/ParcelHome",
          role: "historical-search",
          access: "public",
          historicalBoundary:
            "Anonymous SmartGov parcel page; migrated records from 1990. Inspections, valuation and fee totals are not public. AWS WAF shows a CAPTCHA above about 1 request per 2 s.",
          contractorDetailCapability: "not-exposed",
          adapterKey: "smartgov-http",
          enumerationStatus: "bounded-only",
          anonymousAccess: true,
        },
      ],
      recordsRequest: {
        recipientOffice: "Town of Oro Valley Community and Economic Development",
        systemScope: "Building-permit history by parcel, including records before SmartGov",
        route: "records-first",
        requestUrl:
          "https://www.orovalleyaz.gov/Government/Departments/Community-and-Economic-Development",
      },
    },
    closed(
      "south-tucson",
      "City of South Tucson",
      ["SOUTH TUCSON"],
      "blocked",
      {
        key: "iworq",
        url: "https://southtucson_permit.portal.iworq.net/SOUTHTUCSON/permits/600",
        role: "historical-search",
        access: "blocked",
        historicalBoundary: "iWorQ since 2026-03-02; search rejected by reCAPTCHA v3.",
        blockerType: "captcha",
        enumerationStatus: "blocked",
        anonymousAccess: false,
      },
      {
        recipientOffice: "City of South Tucson Planning, Zoning and Development Services",
        systemScope: "All building permits, paper records before 2026-03-02 and iWorQ since",
        route: "records-first",
        requestUrl: "https://www.southtucsonaz.gov/devservices",
      },
    ),
    closed(
      "tohono-oodham",
      "Tohono O'odham Nation",
      ["TOHONO O'ODHAM NATION"],
      "custodian-only",
      {
        key: "building-inspection",
        url: "https://www.tonation-nsn.gov/planning-economic-development/building-inspection/",
        role: "records-information",
        access: "unavailable",
        blockerType: "custodian-only",
        enumerationStatus: "blocked",
      },
      {
        recipientOffice:
          "Tohono O'odham Nation Planning and Economic Development Department, Building Inspection",
        systemScope: "Building permits and inspections on Nation lands in Pima County",
        route: "records-first",
        requestUrl: "https://www.tonation-nsn.gov/planning-economic-development/building-inspection/",
      },
    ),
    closed(
      "pascua-yaqui",
      "Pascua Yaqui Tribe",
      ["PASCUA YAQUI TRIBE"],
      "custodian-only",
      {
        key: "facilities-inspections",
        url: "https://www.pascuayaqui-nsn.gov/",
        role: "records-information",
        access: "unavailable",
        blockerType: "custodian-only",
        enumerationStatus: "blocked",
      },
      {
        recipientOffice: "Pascua Yaqui Tribe Facilities Management Department, Inspections",
        systemScope: "Building permits on the New Pascua reservation",
        route: "records-first",
        requestUrl: "https://www.pascuayaqui-nsn.gov/",
      },
    ),
  ],
  publication: {
    bucket: "elephant-oracle-query-table",
    propertyQueryTableIpnsLabel: "oracle-query-table-pima",
    permitTableIpnsLabel: "oracle-permit-table-pima",
    coverageIpnsLabel: "oracle-dataset-coverage-pima",
  },
});
