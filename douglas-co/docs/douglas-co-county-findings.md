# Douglas County, CO: County group findings

- Source: `https://apps.douglas.co.us/gisod/rest/services/DerivedData/MapServer/9/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `234903406001`, `277334300001`, `222930310016`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://apps.douglas.co.us/gisod/rest/services/DerivedData/MapServer/9/query?fips=08035`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `CAMA_LEGAL_DESC` |
| `use_desc` | `ACCOUNT_TYPE_CODE` |
| `acres` | `TOTAL_NET_ACRES` |
| `market_value` | `TOTAL_ACTUAL_VALUE` |
| `assessed_value` | `TOTAL_ASSESSED_VALUE` |
| `owner` | `OWNER_NAME` |
| `mail_street` | `MAILING_ADDRESS_LINE_1`, `MAILING_ADDRESS_LINE_2`, `MAILING_ADDRESS_LINE_3` |
| `mail_city` | `MAILING_CITY_NAME` |
| `mail_state` | `MAILING_STATE` |
| `mail_zip` | `MAILING_ZIP_CODE` |
| `situs` | `LOCATION_ADDRESS` |
| `situs_city` | `CITY_NAME` |
| `situs_zip` | `LOCATION_ZIP_CODE` |
| `latitude` | `LATITUDE` |
| `longitude` | `LONGITUDE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `FID`, `PARCELS_EID`, `ACCOUNT_NO`, `SUBDIVISION_FILING_EID`, `SUB_FILING_RECORDING_NO`, `DEDICATED_SUB_FILING_NAME`, `FILING_NO`, `FILING_DESCR`, `SUBDIVISION_NO`, `PARCEL_NAME`, `MISC_ANNO`, `DEEDED_AREA`, `CALC_AREA`, `BLOCK_NO`, `GIS_LEGAL_DESC`, `PARCEL_TYPE_CODE`, `PARCEL_TYPE`, `ACCOUNT_SUBTYPE_CODE`, `TAX_DISTRICT_NO`, `LAND_ECONOMIC_AREA_CODE`, `MAILING_COUNTRY`, `UNIT_NO`, `UNIT_DESIGNATOR`, `ADDRESS_NUMBER`, `ADDRESS_NUMBER_SUFFIX`, `PRE_DIRECTION_CODE`, `STREET_NAME`, `STREET_TYPE_CODE`, `POST_DIRECTION_CODE`, `STREET_NAME_FULL_UNIT`, `FEDERAL_ID_NO`, `LOCATION_STATE_CODE`, `REDUCED_MILL_LEVY`, `REDUCED_TAX_RATE`, `TRACT`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
