# Bergen County, NJ: County group findings

- Source: `https://services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/Parcels_Composite_NJ_WM/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0201_1101_3`, `0251_2905_12`, `0219_6752_6_C2341`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/Parcels_Composite_NJ_WM/FeatureServer/0/query?fips=34003`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `PROP_CLASS` |
| `year_built` | `YR_CONSTR` |
| `units` | `DWELL` |
| `acres` | `CALC_ACRE` |
| `land_value` | `LAND_VAL` |
| `building_value` | `IMPRVT_VAL` |
| `taxable_value` | `NET_VALUE` |
| `tax_amount` | `LAST_YR_TX` |
| `sale_date` | `DEED_DATE` |
| `sale_price` | `SALE_PRICE` |
| `deed_book` | `DEED_BOOK` |
| `deed_page` | `DEED_PAGE` |
| `owner` | `OWNER_NAME` |
| `mail_street` | `ST_ADDRESS` |
| `mail_city` | `CITY_STATE` |
| `mail_zip` | `ZIP_CODE` |
| `situs` | `PROP_LOC` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `PCL_MUN`, `PCLBLOCK`, `PCLLOT`, `PCLQCODE`, `PCLLASTUPD`, `PIN_NODUP`, `GIS_PIN`, `CD_CODE`, `COUNTY`, `MUN_NAME`, `BLDG_DESC`, `LAND_DESC`, `ADD_LOTS1`, `ADD_LOTS2`, `FAC_NAME`, `PROP_USE`, `BLDG_CLASS`, `SALES_CODE`, `COMM_DWELL`, `OLD_PROPID`, `ZIP5`, `ZIP_PLUS4`, `PCL_PBDATE`, `PCL_GUID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
