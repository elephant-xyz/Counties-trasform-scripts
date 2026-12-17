# Fairfield County, OH: County group findings

- Source: `https://gis.co.fairfield.oh.us/arcgis/rest/services/OpenData/ParcelBoundaries/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0670266500`, `0670266400`, `0670000600`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.co.fairfield.oh.us/arcgis/rest/services/OpenData/ParcelBoundaries/MapServer/0/query?fips=39045`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `PADDR1` |
| `owner` | `OWN1`, `OWN2` |
| `mail_street` | `MADDR1`, `MADDR2` |
| `mail_city` | `MCITYNAME` |
| `mail_state` | `MSTATECODE` |
| `mail_zip` | `MZIP1` |
| `legal` | `LEGAL1`, `LEGAL2`, `LEGAL3` |
| `use_code` | `LUC` |
| `year_built` | `YRBLT` |
| `living_area` | `SFLA` |
| `acres` | `ACRES` |
| `land_value` | `APRLAND` |
| `building_value` | `APRBLDG` |
| `market_value` | `APPRVAL` |
| `sale_date` | `SALEDT` |
| `sale_price` | `PRICE` |
| `deed_book` | `BOOK` |
| `deed_page` | `PAGE` |
| `instrument` | `INSTRUNO` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `LASTNAME`, `ADRNO`, `ADRDIR`, `ADRSTR`, `ADRSUF`, `ADRSUF2`, `MADDR3`, `MAPNUM`, `ROUTENUM`, `PARTIAL_`, `NBHD`, `STORIES`, `EXTWALL`, `STYLE`, `YRREMOD`, `RMTOT`, `RMBED`, `RMFAM`, `FIXBATH`, `FIXHALF`, `FIXTOT`, `BSMT`, `HEAT`, `FUEL`, `ATTIC`, `WBFP_O`, `WBFP_S`, `WBFP_PF`, `BSMTCAR`, `FINBSMTARE`, `RECROMAREA`, `MASTRIMARE`, `TRANSDT`, `SALETYPE`, `FARMLAND`, `AGAPPL`, `SALEYEAR`, `SALESRATIO`, `GRDFACT`, `CDU`, `DEPR`, `Shape_Length`, `Shape_Area`, `Shape_Leng`, `PARID`, `RECORDDT`, `SALEVAL`, `CLASS`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
