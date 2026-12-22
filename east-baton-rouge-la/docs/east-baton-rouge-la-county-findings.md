# East Baton Rouge County, LA: County group findings

- Source: `https://data.brla.gov/resource/ei2c-krsr.json` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `308-7124-4`, `308-7130-0`, `308-7132-2`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://data.brla.gov/resource/ei2c-krsr.json?fips=22033`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `physical_address` |
| `owner` | `owner` |
| `mail_street` | `owner_address` |
| `mail_city` | `owner_city_state_zip` |
| `subdivision` | `subdivision` |
| `legal` | `legal_description` |
| `land_value` | `sum_land_value` |
| `assessed_value` | `sum_assessed_value` |
| `exemption_value` | `sum_homestead_exemption` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `id`, `assessment_num`, `ward_section`, `lot`, `flood_zone`, `sale_year`, `status`, `sum_lot_value`, `sum_fair_market_value`, `the_geom`, `prono`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
