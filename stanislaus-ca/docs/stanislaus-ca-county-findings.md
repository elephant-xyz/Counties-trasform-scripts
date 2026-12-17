# Stanislaus County, CA: County group findings

- Source: `https://services.arcgis.com/EeYBJFxLdUojipYa/arcgis/rest/services/Public_Parcels/FeatureServer/0/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `049054071`, `050008007`, `049054034`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`; lexicon manifest `https://lexicon.elephant.xyz/api/manifest` (live manifest; the live endpoint answered HTTP 502 intermittently on 2026-12-16 night, so some runs used the manifest the CLI cached at 22:54 AKST).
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
