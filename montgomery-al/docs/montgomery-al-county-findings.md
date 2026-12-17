# Montgomery County, AL: County group findings

- Source: `https://mgmgis.montgomeryal.gov/arcgis/rest/services/Parcels/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0404172000002000`, `0306240000001005`, `0307350000003001`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://mgmgis.montgomeryal.gov/arcgis/rest/services/Parcels/MapServer/0/query?fips=01101`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SubDiv1`, `SubDiv2` |
| `use_code` | `LANDUSECODE` |
| `acres` | `Calc_Acre` |
| `tax_year` | `RecordYear` |
| `land_value` | `TotalLandValue` |
| `building_value` | `TotalImpValue` |
| `market_value` | `TotalValue` |
| `sale_date` | `InstDate` |
| `instrument` | `InstNbr` |
| `owner` | `OwnerName`, `OwnerName2` |
| `mail_street` | `MailAddress1`, `MailAddress2` |
| `mail_city` | `MailCity` |
| `mail_state` | `MailState` |
| `mail_zip` | `MailZip` |
| `situs` | `PropertyAddr1` |
| `situs_city` | `PropertyCity` |
| `situs_zip` | `PropertyZip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `ParcelNo`, `Neighborhood`, `AssessmentClass`, `Book1`, `Book2`, `Page1`, `Page2`, `Lot1`, `Lot2`, `Block1`, `Block2`, `MunicipalityCode`, `PropertyState`, `ForestAcreage`, `FireDist`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
