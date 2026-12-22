# Madison County, AL: County group findings

- Source: `https://maps.madisonal.gov/server/rest/services/Development_Dashboard_Base_MIL1/MapServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `14-05-22-1-003-024.000`, `14-05-22-1-003-026.000`, `14-06-23-2-003-065.000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.madisonal.gov/server/rest/services/Development_Dashboard_Base_MIL1/MapServer/1/query?fips=01089`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `Subdivision` |
| `acres` | `Acres` |
| `tax_year` | `TaxYear` |
| `land_value` | `TotalLandValue` |
| `building_value` | `TotalBuildingValue` |
| `market_value` | `TotalAppraisedValue` |
| `assessed_value` | `TotalAssessedValue` |
| `sale_date` | `DeedDate` |
| `deed_book` | `DeedBook` |
| `deed_page` | `DeedPage` |
| `owner` | `PropertyOwner` |
| `mail_street` | `MailingAddress` |
| `situs` | `PropertyAddress` |
| `legal` | `PropertyDescription` |
| `ag_value` | `TotalUseValue` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PIN`, `PreviousOwners`, `AccountOwner`, `TaxDistrict`, `Abstract`, `ExemptCode`, `NeighborhoodName`, `SubdivisionCode`, `SubLot`, `SubBlock`, `DeedType`, `OBJECTID_1`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
