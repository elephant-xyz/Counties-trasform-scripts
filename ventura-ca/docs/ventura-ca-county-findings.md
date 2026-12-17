# Ventura County, CA: County group findings

- Source: `https://maps.ventura.org/arcgis/rest/services/SDs/Parcels/MapServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `001005009`, `001006005`, `001011005`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://maps.ventura.org/arcgis/rest/services/SDs/Parcels/MapServer/0/query?fips=06111`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `SITUS` |
| `zoning` | `ZONE` |
| `acres` | `ACREAGE` |
| `land_value` | `L_V` |
| `building_value` | `I_V` |
| `sale_date` | `DT_V_TRF_Y` |
| `sale_price` | `SP` |
| `instrument` | `DOC_NR` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `APN_SUFFIX`, `APN_STATUS`, `DOC_DT`, `DOC_TYPE`, `SITUS_NR`, `SITUS_DIR`, `SITUS_STRE`, `SITUS_TYP`, `TRACT`, `MAP_NR`, `APN10`, `BOOK`, `PAGE`, `BLOCK`, `PARCEL`, `NON_TX_CD`, `SHAPE.AREA`, `SHAPE.LEN`, `OBJECTID`, `TRA`, `APL_CD`, `CL`, `DIST`, `NGH`, `NUIS`, `QC`, `SQ_FT_I`, `STRUC_FAIL`, `TRAFFIC`, `VIEW_`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
