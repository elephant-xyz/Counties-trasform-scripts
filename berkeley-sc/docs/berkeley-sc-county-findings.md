# Berkeley County, SC: County group findings

- Source: `https://gis.berkeleycountysc.gov/arcgis/rest/services/desktop/internet_map/MapServer/4/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `012-00-00-062`, `013-00-01-029`, `012-00-00-010`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.berkeleycountysc.gov/arcgis/rest/services/desktop/internet_map/MapServer/4/query?fips=45015`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `acres` | `TotalAcres` |
| `sale_date` | `SaleDate` |
| `sale_price` | `SalePrice` |
| `deed_book` | `DeedBook` |
| `deed_page` | `DeedPage` |
| `owner` | `OwnerName` |
| `mail_street` | `StreetAddress1`, `StreetAddress2` |
| `mail_city` | `City` |
| `mail_state` | `StateProvince` |
| `mail_zip` | `Zip` |
| `situs` | `GIS_Address` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `O_TMS`, `Plat`, `TotalLots`, `TotalTaxValue`, `DevAgreement`, `WindDebrisArea`, `Shape.STArea()`, `Shape.STLength()`, `OBJECTID_1`, `Section_`, `O_TMS_NODASH`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
