# Atascosa County, TX: County group findings

- Source: `https://services8.arcgis.com/q1dyPay4QViMab9g/arcgis/rest/services/AtascosaCADWebService/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `31866`, `29147`, `34838`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services8.arcgis.com/q1dyPay4QViMab9g/arcgis/rest/services/AtascosaCADWebService/FeatureServer/0/query?fips=48013`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legal_desc`, `legal_desc2`, `legal_desc3` |
| `acres` | `legal_acreage` |
| `tax_year` | `owner_tax_yr` |
| `land_value` | `land_val` |
| `building_value` | `imprv_val` |
| `market_value` | `market` |
| `sale_date` | `Deed_Date` |
| `deed_book` | `Volume` |
| `deed_page` | `Page` |
| `instrument` | `Number` |
| `owner` | `file_as_name` |
| `mail_street` | `addr_line2`, `addr_line3` |
| `mail_city` | `addr_city` |
| `mail_state` | `addr_state` |
| `mail_zip` | `zip` |
| `situs_number` | `situs_num` |
| `situs_predir` | `situs_street_prefx` |
| `situs_street` | `situs_street` |
| `situs_suffix` | `situs_street_sufix` |
| `situs_city` | `situs_city` |
| `situs_zip` | `situs_zip` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `prop_id_text`, `created_date`, `last_edited_date`, `hood_cd`, `school`, `city`, `county`, `next_appraisal_dt`, `tract_or_lot`, `abs_subdv_cd`, `Block`, `map_id`, `geo_id`, `situs_state`, `addr_line1`, `Deed_Seq`, `ObjectID_1`, `CreationDate`, `Creator`, `EditDate`, `Editor`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
