# Lake County, IL: County group findings

- Source: `https://services3.arcgis.com/HESxeTbDliKKvec2/arcgis/rest/services/OpenData_ParcelPolygons/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `0101300009`, `0830113022`, `0832215024`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services3.arcgis.com/HESxeTbDliKKvec2/arcgis/rest/services/OpenData_ParcelPolygons/FeatureServer/0/query?fips=17097`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `situs_addr_line_1_First` |
| `situs_zip` | `situs_addr_zip_legdat_First` |
| `owner` | `taxpayer_name` |
| `mail_street` | `taxpayer_addr_line_1`, `taxpayer_addr_line_2` |
| `mail_city` | `taxpayer_addr_line_3` |
| `legal` | `legdesc1`, `legdesc2`, `legdesc3` |
| `latitude` | `INSIDE_Y` |
| `longitude` | `INSIDE_X` |
| `situs_city` | `situs_addr_city_First` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `situs_addr_line_2_First`, `situs_addr_line_3_First`, `situs_addr_state_legdat_First`, `taxpayer_addr_city`, `taxpayer_addr_country`, `taxpayer_addr_line_care_of`, `taxpayer_addr_state`, `taxpayer_addr_zip`, `OBJECTID`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
