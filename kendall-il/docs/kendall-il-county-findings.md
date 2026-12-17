# Kendall County, IL: County group findings

- Source: `https://maps.co.kendall.il.us/server/rest/services/Hosted/Current_Cadastral_Features/FeatureServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `03-07-276-005`, `02-11-251-007`, `05-08-476-002`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: live manifest before 23:11 AKST). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.co.kendall.il.us/server/rest/services/Hosted/Current_Cadastral_Features/FeatureServer/1/query?fips=17093`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `site_address` |
| `owner` | `owner_name` |
| `mail_street` | `owner_addr1`, `owner_addr2` |
| `mail_city` | `owner_csz` |
| `legal` | `legal` |
| `zoning` | `zoning` |
| `use_code` | `class` |
| `acres` | `gross_acres`, `gis_acres` |
| `assessed_value` | `total_assessed` |
| `tax_amount` | `tax_billed` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `objectid`, `pin_dashless`, `parcel_type`, `created_doc`, `created_date`, `alt_pin`, `tax_code`, `tax_status`, `township`, `municipality`, `homesite_ac`, `farm_ac`, `lot_dim`, `farm_building`, `farm_land`, `non_farm_building`, `non_farm_land`, `site_csz`, `effective_created_date`, `drainage_district`, `ssa`, `partial_building`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
