# Lake County, OH: County group findings

- Source: `https://gis.lakecountyohio.gov/arcgis/rest/services/Sharing/LCGIS_SHARE_2023/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `27-B-057-A-00-020-0`, `27-B-057-A-00-022-0`, `27-B-057-A-00-023-0`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.lakecountyohio.gov/arcgis/rest/services/Sharing/LCGIS_SHARE_2023/FeatureServer/0/query?fips=39085`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `G_FULLADDRESS` |
| `situs_zip` | `A_ZIPCODE` |
| `owner` | `A_OWNER_NAME` |
| `mail_street` | `G_O_FLADDRESS` |
| `mail_city` | `G_O_FLCITY` |
| `legal` | `A_LEGAL_DESC` |
| `subdivision` | `A_SUB_NAME` |
| `use_code` | `A_PROP_CLASS` |
| `year_built` | `A_YEAR_BUILT` |
| `acres` | `A_ACRES` |
| `land_value` | `A_VAL_LAND` |
| `building_value` | `A_VAL_BLDG` |
| `market_value` | `A_VAL_TOTAL` |
| `sale_date` | `A_SALE_DATE` |
| `sale_price` | `A_SALE_AMOUNT` |
| `latitude` | `G_Y_COORD_DD` |
| `longitude` | `G_X_COORD_DD` |
| `situs_city` | `A_USPS_CITY` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PIN_NODASH`, `A_HOUSENO`, `A_UNITNUM`, `A_ST_PREFIX`, `A_ST_NAME`, `A_ST_TYPE`, `A_ST_SUFFIX`, `A_STATE`, `G_FULLCITY`, `G_COMM`, `G_COMM_CODE`, `D_COMM`, `G_CO_CODE`, `G_CO_NAME`, `G_STATE_CODE`, `A_TAX_DIST`, `A_SCHL_DIST`, `A_SUBLOT`, `A_LOT`, `A_TRACT`, `A_O_HOUSENO`, `A_O_UNITNUM`, `A_O_ST_PREFIX`, `A_O_ST_NAME`, `A_O_ST_TYPE`, `A_O_ST_SUFFIX`, `A_O_CITY`, `A_O_STATE`, `A_O_ZIPCODE`, `A_O_COUNTRY`, `A_TAXP_NAME`, `A_T_HOUSENO`, `A_T_UNITNUM`, `A_T_ST_PREFIX`, `A_T_ST_NAME`, `A_T_ST_TYPE`, `A_T_ST_SUFFIX`, `A_T_CITY`, `A_T_STATE`, `A_T_ZIPCODE`, `A_T_COUNTRY`, `G_T_FLADDRESS`, `G_T_FLCITY`, `T_ACRES`, `A_VAL_CAUV`, `A_NHBR_CODE`, `G_AUDITOR_LNK`, `G_TAXMAP_LNK`, `G_SURVEY_LNK`, `G_PLAT_LNK`, `G_SITEPLN_LNK`, `G_Y_COORD_SP`, `G_X_COORD_SP`, `T_INADEQUATE`, `T_INADEQ_RSN`, `T_NOTES`, `A_SELLER`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
