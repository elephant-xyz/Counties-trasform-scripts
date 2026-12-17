# Hinds County, MS: County group findings

- Source: `https://services3.arcgis.com/vv3YkTdKe8qzmf0Z/arcgis/rest/services/Hinds_Service/FeatureServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `304-137`, `4963-156-3`, `4963-939-14`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services3.arcgis.com/vv3YkTdKe8qzmf0Z/arcgis/rest/services/Hinds_Service/FeatureServer/1/query?fips=28049`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `use_code` | `lv_use_code1` |
| `year_built` | `bm_year` |
| `living_area` | `bm_adj_area` |
| `acres` | `acres_gis` |
| `land_value` | `tv_land` |
| `building_value` | `tv_imp` |
| `sale_date` | `sales_date` |
| `sale_price` | `sales_amt` |
| `owner` | `name1`, `name2` |
| `situs_number` | `loc_num` |
| `situs_predir` | `loc_ns` |
| `situs_street` | `loc_alpha` |
| `situs_unit` | `loc_apt` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID_1`, `DPIN`, `OBJECTID`, `mapref`, `map1`, `map2`, `map3`, `parcel`, `parcel_f_1`, `chsub1`, `chsub2`, `chsub_str`, `tax_dist`, `he_1`, `he_2`, `he_3`, `ass_land`, `ass_imp`, `acres_c`, `acres_uc`, `lv_line_no1`, `lv_land_type1`, `lv_land_desc1`, `lv_line_no2`, `lv_use_code2`, `lv_land_type2`, `lv_land_desc2`, `lv_line_no3`, `lv_use_code3`, `lv_land_type3`, `lv_land_desc3`, `lv_line_no4`, `lv_use_code4`, `lv_land_type4`, `lv_land_desc4`, `lv_line_no5`, `lv_use_code5`, `lv_land_type5`, `lv_land_desc5`, `lv_line_no6`, `lv_use_code6`, `lv_land_type6`, `lv_land_desc6`, `lv_line_no7`, `lv_use_code7`, `lv_land_type7`, `lv_land_desc7`, `lv_line_no8`, `lv_use_code8`, `lv_land_type8`, `lv_land_desc8`, `bm_bld_type`, `bm_bld_class`, `bm_base_area`, `bm_cond`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
