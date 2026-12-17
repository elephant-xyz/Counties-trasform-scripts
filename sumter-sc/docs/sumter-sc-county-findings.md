# Sumter County, SC: County group findings

- Source: `https://gis.sumter-sc.com/server/rest/services/BaseMaps/Sumter_City_County/FeatureServer/7/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `206-13-01-014`, `185-12-03-026`, `144-00-02-011`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://gis.sumter-sc.com/server/rest/services/BaseMaps/Sumter_City_County/FeatureServer/7/query?fips=45085`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legal_description` |
| `acres` | `deedacre`, `Calculated_ACREAGE` |
| `land_value` | `market_value_land` |
| `building_value` | `market_value_building` |
| `market_value` | `market_value_total` |
| `deed_book` | `deed_book` |
| `deed_page` | `deed_page` |
| `owner` | `owner_name` |
| `mail_street` | `owner_address_one`, `owner_address_two` |
| `mail_city` | `owner_city` |
| `mail_state` | `owner_state` |
| `mail_zip` | `owner_zip` |
| `situs` | `parcel_address_one` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `parid`, `JURISDICTION`, `lot_no`, `assessed_value_land`, `assessed_value_building`, `WebURL`, `ExtractDate`, `market_value_sfyi`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
