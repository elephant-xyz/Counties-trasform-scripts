# St. Clair County, AL: County group findings

- Source: `https://map.stclairco.com/arcgis/rest/services/PublicParcelViewerStPln/MapServer/57/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `2605161002085000`, `2605161002091000`, `2605161002090000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://map.stclairco.com/arcgis/rest/services/PublicParcelViewerStPln/MapServer/57/query?fips=01115`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SUBDIVIS_1` |
| `year_built` | `IMP_YEAR_B` |
| `acres` | `DEEDED_ACR`, `CALCULAT_1` |
| `land_value` | `TOTAL_LAND` |
| `building_value` | `TOTAL_IMPR` |
| `market_value` | `TOTAL_VALU` |
| `assessed_value` | `TOTAL_ASSD` |
| `sale_date` | `SALE_DATE` |
| `sale_price` | `SALE_PRICE` |
| `owner` | `NAME_1` |
| `mail_street` | `ADDRESS_1`, `ADDRESS_2` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIPCODE` |
| `situs` | `STREET_ADD` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PPIN`, `ADDRESS_3`, `PPINS`, `Misc`, `Shape.STArea()`, `Shape.STLength()`, `PARCEL_SI`, `SUBDIVISIO`, `SUBDIVIS_2`, `SUBDIVIS_3`, `LAST_DEED_`, `LAST_DEED1`, `PREVIOUS_O`, `NEIGHBORHO`, `TAX_DISTRI`, `EXEMPTION_`, `EXEMPTION1`, `EXEMPTIO_1`, `SALE_RATIO`, `GOOD_SALE`, `CURRENT_US`, `LAND_CODE`, `IMP_CLASS`, `IMP_OVERRI`, `Confirm_Co`, `TBD1`, `TBD2`, `LandCalcTy`, `ImportUseC`, `FactorPct1`, `LandLocati`, `LandClass`, `LandInflue`, `Comment`, `ActualPric`, `SaleType`, `Orig_OP_GI`, `RecordType`, `Orig_OID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
