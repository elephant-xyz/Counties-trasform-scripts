# Canadian County, OK: County group findings

- Source: `https://services2.arcgis.com/0NjdXxmJp53hZWPd/arcgis/rest/services/ParcelDataService_2_view/FeatureServer/3/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `060557-001043-000000`, `060557-004006-000000`, `060557-005006-000000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services2.arcgis.com/0NjdXxmJp53hZWPd/arcgis/rest/services/ParcelDataService_2_view/FeatureServer/3/query?fips=40017`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legal` |
| `subdivision` | `subdiv_name` |
| `use_code` | `prop_class` |
| `land_value` | `land_val` |
| `building_value` | `bldg_val` |
| `market_value` | `total_val` |
| `assessed_value` | `total_assess` |
| `taxable_value` | `taxable_val` |
| `owner` | `owners_name` |
| `mail_street` | `mail_address` |
| `mail_city` | `mail_city` |
| `mail_state` | `mail_state` |
| `mail_zip` | `mail_zip` |
| `situs` | `situs` |
| `situs_city` | `situs_city` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `account`, `a_number`, `parcel_size`, `parcel_size_units`, `mail_info`, `mail_info2`, `tax_area`, `tax_area_desc`, `subdiv_code`, `subdiv_block`, `subdiv_lot`, `township`, `range`, `section`, `quarter_sec`, `situs_zip`, `outbldg_val`, `mh_val`, `cap_val`, `hs_ex_amount`, `other_ex_amount`, `frozen_value`, `frozen_year`, `frozen_year_remove`, `tax_rate`, `GlobalID`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
