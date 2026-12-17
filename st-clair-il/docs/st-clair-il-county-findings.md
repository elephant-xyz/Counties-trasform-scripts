# St. Clair County, IL: County group findings

- Source: `https://arcgispublicmap.co.st-clair.il.us/server/rest/services/SCC_parcel_map_data/MapServer/29/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `20330300008`, `10010100004`, `06020212005`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://arcgispublicmap.co.st-clair.il.us/server/rest/services/SCC_parcel_map_data/MapServer/29/query?fips=17163`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legal1`, `legal2`, `legal3`, `legal4`, `legaltmp` |
| `subdivision` | `subdiv` |
| `use_code` | `class` |
| `acres` | `acreage` |
| `land_value` | `landval` |
| `building_value` | `bldgval` |
| `instrument` | `document_number1` |
| `owner` | `owner` |
| `situs` | `address` |
| `situs_number` | `sitenum` |
| `situs_street` | `sitename` |
| `situs_suffix` | `sitetype` |
| `situs_unit` | `siteunit` |
| `situs_city` | `sitecity` |
| `situs_zip` | `sitezip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `st_area(shape)`, `st_length(shape)`, `objectid`, `hectares`, `parcelid`, `sitepref`, `sitesuff`, `sitest`, `siteadr1`, `siteadr2`, `subdivnum`, `address2`, `cityst`, `zipcode`, `lendcd`, `trust_number`, `twp`, `twpname`, `tcacode`, `landuse`, `totacre`, `farmhome`, `farmland`, `farmdwel`, `farmbldg`, `totamt`, `status`, `alt_name`, `alt_address`, `alt_address2`, `alt_cityst`, `alt_zipcode`, `alt_lendcd`, `alt_relationship`, `neighborhood_code`, `neighborhood_description`, `paryear`, `c_id`, `c_name`, `dd_id`, `dd_name`, `ec_id`, `ec_name`, `ee_id`, `ee_name`, `eh_id`, `eh_name`, `eu_id`, `eu_name`, `fd_id`, `fd_name`, `lt_id`, `lt_name`, `lv_id`, `lv_name`, `ly_id`, `ly_name`, `ma_id`, `ma_name`, `md_id`, `md_name`, `pk_id`, `pk_name`, `sd_id`, `sd_name`, `ss_id`, `ss_name`, `tf_id`, `tf_name`, `tt_id`, `tt_name`, `ttr_id`, `ttr_name`, `vc_id`, `vc_name`, `wa_id`, `wa_name`, `ez_id`, `ez_name`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
