# Norfolk city County, VA: County group findings

- Source: `https://data.norfolk.gov/resource/qva7-tzrf.json` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `04008701`, `00001405`, `00002306`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://data.norfolk.gov/resource/qva7-tzrf.json?fips=51710`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `property_street_number` |
| `situs_street` | `property_street_name` |
| `situs_suffix` | `property_street_type` |
| `situs_city` | `property_city` |
| `situs_zip` | `property_zip` |
| `owner` | `owner` |
| `legal` | `legal_description` |
| `acres` | `acreage` |
| `lot_sqft` | `land_square_footage` |
| `use_desc` | `property_class_description`, `property_use` |
| `year_built` | `improvement_year_built` |
| `land_value` | `current_land_value` |
| `building_value` | `current_improvement_value` |
| `assessed_value` | `current_total_value` |
| `sale_date` | `transfer_date` |
| `sale_price` | `consideration` |
| `living_area` | `residential_finished_living` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `lrsn`, `extension`, `gpin`, `effective_year`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
