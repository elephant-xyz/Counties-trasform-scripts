# York County, PA: County group findings

- Source: `https://arcweb1.ycpc.org/server/rest/services/OPEN_DATA/Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `58000020219F0`, `0100201002200`, `0100201002500`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://arcweb1.ycpc.org/server/rest/services/OPEN_DATA/Parcels/FeatureServer/0/query?fips=42133`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `LUC` |
| `year_built` | `YRBLT` |
| `living_area` | `RES_LIVING_AREA` |
| `acres` | `ACRES` |
| `land_value` | `APRLAND` |
| `building_value` | `APRBLDG` |
| `assessed_value` | `APRTOTAL` |
| `sale_date` | `SALEDT` |
| `sale_price` | `PRICE` |
| `deed_book` | `DEED_BK` |
| `deed_page` | `DEED_PG` |
| `owner` | `OWN_NAME1` |
| `mail_street` | `MAIL_ADDR1`, `MAIL_ADDR2` |
| `mail_city` | `MAIL_ADDR3` |
| `situs` | `PROPADR` |
| `situs_number` | `SITE_ST_NO` |
| `situs_predir` | `SITE_ST_DIR` |
| `situs_street` | `SITE_ST_NAME` |
| `situs_suffix` | `SITE_ST_SUF` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `DISTRICT`, `BLOCK`, `MAP`, `PARCEL`, `PARCEL_MAJOR`, `PARCEL_MINOR`, `LEASEHD`, `OWNER_FULL`, `OWN_NAME2`, `MAIL_ADDR_FULL`, `PREV_OWNER`, `CLASS`, `STYLE`, `NUM_STORIE`, `CLEAN_GREEN`, `HEATSYS`, `FUEL`, `UTILITY`, `PREV_PRICE`, `SCHOOL_DIS`, `COMM_STRUC`, `COMM_YEAR_BUILT`, `COMM_BUILDING_SQ_FT`, `GRADE`, `CDU`, `GlobalID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
