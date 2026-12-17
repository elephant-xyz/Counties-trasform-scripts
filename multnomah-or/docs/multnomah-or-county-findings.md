# Multnomah County, OR: County group findings

- Source: `https://www3.multco.us/gisagspublic/rest/services/DART/Taxlots_Orion_Public/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `R262892`, `R262891`, `R262890`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://www3.multco.us/gisagspublic/rest/services/DART/Taxlots_Orion_Public/MapServer/0/query?fips=41051`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `LEGAL`, `ADDLEGAL` |
| `zoning` | `ZONING` |
| `use_code` | `PROPCLASS` |
| `use_desc` | `PROPERTY_TYPE` |
| `year_built` | `ACTYEARBUILT` |
| `units` | `UNITS` |
| `acres` | `SIZEACRES` |
| `lot_sqft` | `SIZESQFT` |
| `tax_year` | `ROLLYEAR` |
| `land_value` | `ROLLLAND` |
| `building_value` | `ROLLIMP` |
| `assessed_value` | `ROLLM50` |
| `sale_date` | `SALE_DATE` |
| `sale_price` | `SALE_PRICE` |
| `instrument` | `INST_NUM` |
| `owner` | `NAME`, `NAME2` |
| `mail_street` | `ADDR1`, `ADDR2` |
| `mail_city` | `CITY` |
| `mail_state` | `STATE` |
| `mail_zip` | `ZIP` |
| `situs` | `SITUSADDR` |
| `situs_city` | `SITUSCITY` |
| `situs_zip` | `SITUSZIP` |
| `latitude` | `yCentroid` |
| `longitude` | `xCentroid` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `ETLRecordUpdateDtTm`, `MAPTAXLOT`, `ALTACCTNUM`, `SITUSNUM`, `SITUSDIR`, `SITUSNAME`, `SITUSSUFFIX`, `SITUSSUFFIX2`, `SITUSUNITTYPE`, `SITUSUNITNUM`, `SITUSSTATE`, `MAPID`, `TRACTLOT`, `BLOCK`, `LOC_CODE`, `ACCOUNT_STATUS`, `LEVYCODE`, `NBOCODE`, `IMP_COUNT`, `PROP_CODE`, `DEED_TYPE`, `DEED_DATE`, `EXEMPTION`, `IMPTYPE`, `MAINAREA`, `MAIN_SQFT`, `Shape_Length`, `Shape_Area`, `APPRAISER`, `ROLLMAV`, `OBJECTID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
