# Washington County, UT: County group findings

- Source: `https://services1.arcgis.com/99lidPhWCzftIe9K/ArcGIS/rest/services/Parcels_Washington_LIR/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `H-3-1-34-3309`, `I-6-2-8-311`, `I-CCL-21A-2`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/99lidPhWCzftIe9K/ArcGIS/rest/services/Parcels_Washington_LIR/FeatureServer/0/query?fips=49053`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `subdivision` | `SUBDIV_NAME` |
| `use_code` | `PROP_CLASS` |
| `year_built` | `BUILT_YR` |
| `living_area` | `BLDG_SQFT` |
| `units` | `HOUSE_CNT` |
| `acres` | `PARCEL_ACRES` |
| `land_value` | `LAND_MKT_VALUE` |
| `market_value` | `TOTAL_MKT_VALUE` |
| `situs` | `PARCEL_ADD` |
| `situs_city` | `PARCEL_CITY` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `COUNTY_NAME`, `COUNTY_ID`, `ASSESSOR_SRC`, `BOUNDARY_SRC`, `DISCLAIMER`, `CURRENT_ASOF`, `SERIAL_NUM`, `TAXEXEMPT_TYPE`, `TAX_DISTRICT`, `PRIMARY_RES`, `BLDG_SQFT_INFO`, `FLOORS_CNT`, `FLOORS_INFO`, `EFFBUILT_YR`, `CONST_MATERIAL`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
