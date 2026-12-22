# Madison County, IL: County group findings

- Source: `https://services.arcgis.com/Z0kKj2K728ngqqrp/arcgis/rest/services/County_Parcels/FeatureServer/12/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `07-1-11-04-00-000-001.002`, `09-2-22-16-11-203-002`, `07-1-11-03-00-000-005.001`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: cached manifest (ELEPHANT_OFFLINE=1)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/Z0kKj2K728ngqqrp/arcgis/rest/services/County_Parcels/FeatureServer/12/query?fips=17119`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `NUM` |
| `situs_street` | `ST_NAME` |
| `situs_suffix` | `ST_TYPE` |
| `situs_zip` | `ZIP` |
| `acres` | `ACRES` |
| `situs_city` | `CITY` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `CO_PIN`, `NUM_SUFF`, `ST_PRE`, `ST_POST`, `STATE`, `COMM`, `OWN_ADD`, `OWN_ADD_2`, `OWN_CITY`, `OWN_STATE`, `OWN_ZIP`, `OWN_FIRST`, `OWN_MID_IN`, `OWN_LAST`, `OWN_SUFF`, `SQFT`, `OWN_FULL`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
