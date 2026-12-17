# Williamson County, TN: County group findings

- Source: `https://services8.arcgis.com/hkhKI6Qq7rjvBjZU/arcgis/rest/services/Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `196091`, `228451`, `215645`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services8.arcgis.com/hkhKI6Qq7rjvBjZU/arcgis/rest/services/Parcels/FeatureServer/0/query?fips=47187`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `living_area` | `SQFT_ASSES` |
| `acres` | `Calculated` |
| `land_value` | `LAND_MARKE` |
| `building_value` | `IMP_VAL` |
| `market_value` | `TOTAL_MARK` |
| `assessed_value` | `TOTAL_ASSE` |
| `sale_price` | `CONSIDER_L` |
| `deed_book` | `DEED_BK_LT` |
| `deed_page` | `DEED_PG_LT` |
| `owner` | `OWNER_1`, `OWNER_2` |
| `mail_street` | `OWN_STREET` |
| `mail_city` | `OWN_CITY` |
| `mail_state` | `OWN_STATE` |
| `mail_zip` | `OWN_ZIP` |
| `situs` | `ADDRESS` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `FID`, `PIN`, `PARCEL_TYP`, `PARCEL_ID`, `COUNTY`, `CITY`, `NEIGHBORHD`, `PROP_TYP`, `DEED_BK_LS`, `DEED_PG_LS`, `CONSIDER_1`, `IMP_ASSES`, `LAND_ASSES`, `AC`, `ACC`, `GISLINK`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
