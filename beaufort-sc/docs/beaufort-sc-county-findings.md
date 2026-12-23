# Beaufort County, SC: County group findings

- Source: `https://gis.beaufortcountysc.gov/server/rest/services/EnerGov/MapServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `R300 030 000 0033 0000`, `R700 036 000 0098 0000`, `M100 016 000 0136 0001`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: live manifest before 23:11 AKST). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.beaufortcountysc.gov/server/rest/services/EnerGov/MapServer/1/query?fips=45013`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `GisFile_LegalDescr` |
| `use_code` | `GisFile_ClassCd` |
| `use_desc` | `GisFile_ClassCode` |
| `year_built` | `GisFile_MinYrBuilt` |
| `acres` | `GisFile_Acres` |
| `land_value` | `GisFile_Land` |
| `building_value` | `GisFile_Improvemen` |
| `market_value` | `GisFile_Appraised` |
| `assessed_value` | `GisFile_Assessed` |
| `taxable_value` | `GisFile_Taxable` |
| `exemption_value` | `GisFile_Exemption` |
| `sale_date` | `GisFile_SaleDate` |
| `sale_price` | `GisFile_SalePrice` |
| `deed_book` | `GisFile_Book` |
| `deed_page` | `GisFile_Page` |
| `owner` | `GisFile_Owner1`, `GisFile_Owner2` |
| `mail_street` | `GisFile_MailingAdd` |
| `mail_city` | `GisFile_City` |
| `mail_state` | `GisFile_State` |
| `mail_zip` | `GisFile_ZIP` |
| `situs` | `GisFile_SitusAddre` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `GisFile_AIN`, `GisFile_Status`, `GisFile_TAG`, `GisFile_LEGRES`, `GisFile_AreaCode`, `GisFile_AreaName`, `GisFile_RecordDate`, `GisFile_SaleQualCo`, `GisFile_SaleQualif`, `GisFile_EventType`, `GisFile_EventTypeD`, `GisFile_EventDate`, `GisFile_ResSquareF`, `GisFile_ComSquareF`, `GisFile_Bldgs`, `GisFile_MaxYrBuilt`, `GisFile_Capped`, `ParcelPIN`, `SHAPE.STArea()`, `SHAPE.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
