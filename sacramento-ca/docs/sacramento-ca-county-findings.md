# Sacramento County, CA: County group findings

- Source: `https://services1.arcgis.com/5NARefyPVtAeuJPU/arcgis/rest/services/Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `00100110010000`, `00100110030000`, `00100120010000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services1.arcgis.com/5NARefyPVtAeuJPU/arcgis/rest/services/Parcels/FeatureServer/0/query?fips=06067`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs_number` | `STREET_NBR` |
| `situs_street` | `STREET_NAM` |
| `situs_city` | `CITY` |
| `situs_zip` | `ZIP` |
| `lot_sqft` | `LOT_SIZE` |
| `use_code` | `LANDUSE` |
| `use_desc` | `LU_SPECIF`, `LU_DETAIL` |
| `subdivision` | `SUBDIVISIO` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `NEIBRHC`, `JURISDICTION`, `TRA`, `LOT`, `LU_GENERAL`, `LU_USE`, `LU_SEC_USE`, `PRCL_KEY`, `PRCL_TYPE`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
