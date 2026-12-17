# San Bernardino County, CA: County group findings

- Source: `https://services.arcgis.com/aA3snZwJfFkVyDuP/arcgis/rest/services/Internal_SB_County_Parcels_ForPublicView/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `027336215`, `027325126`, `027325303`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
- Heartbeat: County, `https://services.arcgis.com/aA3snZwJfFkVyDuP/arcgis/rest/services/Internal_SB_County_Parcels_ForPublicView/FeatureServer/0/query?fips=06071`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `SITUS_NBR` |
| `situs_predir` | `SITUS_PREDIR` |
| `situs_street` | `SITUS_NAME` |
| `situs_suffix` | `SITUS_TYPE` |
| `situs_city` | `SITUS_CITY` |
| `situs_zip` | `SITUS_ZIP` |
| `use_code` | `TYPEUSE` |
| `land_value` | `LAND_VALUE` |
| `building_value` | `IMPR_VALUE` |
| `exemption_value` | `EXEM_VALUE` |
| `acres` | `ACREAGE` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PERS_VALUE`, `HOX_FLAG`, `BASE_YEAR`, `TAX_STATUS`, `TRA`, `SITUS_ADDRESS`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
