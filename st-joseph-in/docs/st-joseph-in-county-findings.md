# St. Joseph County, IN: County group findings

- Source: `https://gisdata.in.gov/server/rest/services/Hosted/Parcel_Boundaries_of_Indiana_2025/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `71-03-08-251-001.000-008`, `71-04-18-200-046.000-003`, `71-01-34-453-016.000-018`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gisdata.in.gov/server/rest/services/Hosted/Parcel_Boundaries_of_Indiana_2025/FeatureServer/0/query?fips=18141`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `prop_add` |
| `situs_city` | `prop_city` |
| `situs_zip` | `prop_zip` |
| `use_code` | `dlgf_prop_class_code` |
| `latitude` | `latitude` |
| `longitude` | `longitude` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `objectid`, `state_parcel_id`, `nguid`, `prop_state`, `local_id`, `dlgf_prop_address`, `dlgf_prop_address_city`, `dlgf_prop_address_state`, `dlgf_prop_address_zip`, `county_fips`, `county_id`, `esri_zip`, `esri_poname`, `valid_tax_code`, `cnty_tax_dist_cd`, `tax_county`, `tax_township`, `tax_city`, `tax_school`, `tax_library`, `tax_special`, `source_featureid`, `source_originator`, `loaddate`, `SHAPE__Length`, `SHAPE__Area`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
