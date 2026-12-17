# Northampton County, PA: County group findings

- Source: `https://gis.northamptoncounty.org/arcgisweb/rest/services/Assessment_Services/Land_Records_LGM/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `R7     12 10A`, `Q7SW3D 3  10`, `R7     1  1-3467`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.northamptoncounty.org/arcgisweb/rest/services/Assessment_Services/Land_Records_LGM/MapServer/0/query?fips=42095`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `LUC` |
| `year_built` | `YEAR_BUILT`, `RES_YEAR_BUILT` |
| `living_area` | `SQFT_LIVING_AREA` |
| `acres` | `ASMT_ACREAGE`, `GIS_ACREAGE` |
| `land_value` | `LAND_VALUE` |
| `building_value` | `BLDG_VALUE` |
| `market_value` | `TOTAL_VALUE` |
| `assessed_value` | `TOTAL_ASSESSED_VALUE` |
| `sale_date` | `SALE_DATE` |
| `sale_price` | `SALE_PRICE` |
| `instrument` | `DEED` |
| `owner` | `OWNERS_NAME_1`, `OWNERS_NAME_2` |
| `mail_street` | `MAIL_ADDRESS_1`, `MAIL_ADDRESS_2` |
| `mail_city` | `MAIL_ADDRESS_3` |
| `situs` | `LOCATION` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `CAMA_ID`, `MAP`, `BLOCK`, `LOT`, `SCHDIST`, `MUNI`, `FLAG`, `NBHD`, `BUILDING_ASSESSMENT`, `LAND_ASSESSMENT`, `SALE_VALIDITY_CODE`, `SALE_TYPE`, `NOTE_3_GIS_CODE`, `FLAG_1_319_515`, `FLAG_2_LERTA`, `FLAG_3_HMSTD`, `FLAG_4_FMSTD`, `FLAG_5_ACT_43`, `FLAG_6_ACT_66`, `FLAG_7_ACT_149`, `FLAG_9_BILL`, `FLAG_10_KOZ`, `NUMBER_OF_CARDS`, `NUMBER_OF_STORIES`, `EXTERIOR`, `BASEMENT`, `BUILDING_STYLE`, `NUMBER_OF_BEDROOMS`, `NUMBER_OF_BATHS`, `NUMBER_HALF_BATHS`, `TOTAL_ROOMS`, `SWIMMING_POOL`, `COMM_CARDS`, `COMMERCIAL_STRUCTURE_TYPE`, `IMPROVEMENT_NAME`, `COM_YEAR_BUILT`, `OWNERS_HIDENAME`, `NOTECD1`, `Shape.STArea()`, `Shape.STLength()`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
