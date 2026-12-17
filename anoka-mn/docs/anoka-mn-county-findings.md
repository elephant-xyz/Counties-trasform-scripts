# Anoka County, MN: County group findings

- Source: `https://enterprise.gisdata.mn.gov/aghost/rest/services/us_mn_state_mngeo/plan_parcels_open/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `333324210009`, `353024210054`, `203123230010`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://enterprise.gisdata.mn.gov/aghost/rest/services/us_mn_state_mngeo/plan_parcels_open/FeatureServer/0/query?fips=27003`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `anumber` |
| `situs_predir` | `st_pre_dir` |
| `situs_street` | `st_name` |
| `situs_suffix` | `st_pos_typ` |
| `situs_postdir` | `st_pos_dir` |
| `situs_unit` | `sub_id1` |
| `situs_zip` | `zip` |
| `owner` | `owner_name`, `owner_more` |
| `mail_street` | `own_add_l1` |
| `mail_city` | `own_add_l2` |
| `mail_state` | `own_add_l3` |
| `mail_zip` | `own_add_l4` |
| `land_value` | `emv_land` |
| `building_value` | `emv_bldg` |
| `market_value` | `emv_total` |
| `tax_amount` | `total_tax` |
| `tax_year` | `tax_year` |
| `sale_date` | `sale_date` |
| `sale_price` | `sale_value` |
| `year_built` | `year_built` |
| `living_area` | `fin_sq_ft` |
| `units` | `num_units` |
| `acres` | `acres_deed`, `acres_poly` |
| `legal` | `abb_legal` |
| `subdivision` | `plat_name` |
| `use_desc` | `useclass1` |
| `situs_city` | `postcomm` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `objectid`, `state_pin`, `anumberpre`, `anumbersuf`, `st_pre_mod`, `st_pre_typ`, `st_pre_sep`, `st_pos_mod`, `sub_type1`, `sub_type2`, `sub_id2`, `zip4`, `ctu_name`, `ctu_id_txt`, `co_code`, `co_name`, `state_code`, `lot`, `block`, `tax_name`, `tax_add_l1`, `tax_add_l2`, `tax_add_l3`, `tax_add_l4`, `landmark`, `homestead`, `mkt_year`, `tax_capac`, `spec_asses`, `useclass2`, `useclass3`, `useclass4`, `multi_uses`, `tax_exempt`, `xuseclass1`, `xuseclass2`, `xuseclass3`, `xuseclass4`, `dwell_type`, `home_style`, `garage`, `garagesqft`, `basement`, `heating`, `cooling`, `green_acre`, `open_space`, `ag_preserv`, `agpre_enrd`, `agpre_expd`, `edit_date`, `exp_date`, `polyptrel`, `n_standard`, `ownership`, `school_dst`, `wshd_dst`, `section`, `township`, `range`, `range_dir`, `prin_mer`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
