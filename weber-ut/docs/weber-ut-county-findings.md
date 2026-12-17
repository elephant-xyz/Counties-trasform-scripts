# Weber County, UT: County group findings

- Source: `https://services1.arcgis.com/99lidPhWCzftIe9K/ArcGIS/rest/services/Parcels_Weber_LIR/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `153040007`, `093260004`, `140840011`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services1.arcgis.com/99lidPhWCzftIe9K/ArcGIS/rest/services/Parcels_Weber_LIR/FeatureServer/0/query?fips=49057`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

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
