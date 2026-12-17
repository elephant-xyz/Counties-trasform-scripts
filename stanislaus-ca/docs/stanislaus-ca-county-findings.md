# Stanislaus County, CA: County group findings

- Source: `https://services.arcgis.com/EeYBJFxLdUojipYa/arcgis/rest/services/Public_Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `049054071`, `050008007`, `049054034`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.arcgis.com/EeYBJFxLdUojipYa/arcgis/rest/services/Public_Parcels/FeatureServer/0/query?fips=06099`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `situs` | `Situs_Address` |
| `situs_zip` | `Situs_Zip` |
| `lot_sqft` | `StatedArea` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `OBJECTID`, `ASMT`, `Situs_City`, `Situs_Number`, `Situs_Street`, `Situs_Suffix`, `Situs_Dir`, `Assembly`, `Jurisdiction`, `Congressional`, `Elementary_School`, `General_Plan`, `HighSchool`, `MAC`, `Senatorial`, `Sphere_Influence`, `Supervisor`, `YCCD`, `Zoning`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
