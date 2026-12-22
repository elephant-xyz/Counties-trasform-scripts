# Livingston County, LA: County group findings

- Source: `https://services6.arcgis.com/mSEzdNclc2tW7uJE/arcgis/rest/services/Livingston_Parish_Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0054841`, `0249110`, `0465849`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services6.arcgis.com/mSEzdNclc2tW7uJE/arcgis/rest/services/Livingston_Parish_Parcels/FeatureServer/0/query?fips=22063`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `Legal_Desc` |
| `subdivision` | `Subdivisio` |
| `assessed_value` | `Assessed_V` |
| `exemption_value` | `HomesteadV` |
| `sale_date` | `SaleDate` |
| `sale_price` | `SalesPrice` |
| `deed_book` | `Book` |
| `deed_page` | `Page` |
| `instrument` | `DeedNumber` |
| `owner` | `Owner_Name` |
| `mail_street` | `Owner_Addr` |
| `mail_city` | `Owner_City` |
| `situs_number` | `Address_Nu` |
| `situs_street` | `Street_Nam` |
| `latitude` | `SV_LAT` |
| `longitude` | `SV_LON` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `GlobalID`, `Lot_Number`, `OBJECTID_1`, `ParcelNu_1`, `Lot`, `Block`, `Section`, `Township`, `Range`, `Township_D`, `Range_D`, `Qualified`, `Ward`, `LTCStatus`, `Shape_Length`, `Shape_Area`, `BEARING`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
