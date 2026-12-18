# platte-mo permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## platte-mo-parkville-civicgov

- Source: City of Parkville Public Records Search (civicgov), endpoint `https://www.civicgov4.com/mo_parkville/portal/index.php`
- Script: `elephant-xyz/county-scripts#97 platte-mo/permit/platte-mo-parkville-civicgov.js`
- Prepare: prepared, 3/3 permits saved, 5 requests; last list window seed-driven: 3 seed rows
- Result: passed: 3 permit groups validated from 3 seeds (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - zL-2022-8: linked to parcel 20-5.0-21-100-006-001.000 (seed: https://services.arcgis.com/KP64F8Xif9MkUwD4/arcgis/rest/services/Parkville_Parcels_2024/FeatureServer/0)
  - zL-2022-17: linked to parcel 20-5.0-21-100-007-003.000 (seed: https://services.arcgis.com/KP64F8Xif9MkUwD4/arcgis/rest/services/Parkville_Parcels_2024/FeatureServer/0)
  - zL-2022-18: linked to parcel 20-5.0-21-100-007-004.000 (seed: https://services.arcgis.com/KP64F8Xif9MkUwD4/arcgis/rest/services/Parkville_Parcels_2024/FeatureServer/0)
- Seeds (not committed): built 2026-12-16 from the City of Parkville open parcel layer https://services.arcgis.com/KP64F8Xif9MkUwD4/arcgis/rest/services/Parkville_Parcels_2024/FeatureServer/0 (the Platte County parcel layer is not open): query `SubdivDesc LIKE 'THE NATIONAL 1%' AND HOUSENUM <> ' '` (newer plats), parcel = PARCELNUM, site address = HOUSENUM + ADDRESS + ", PARKVILLE, MO". 9 parcels were tried; 3 have permits in the portal (20-5.0-21-100-007-003.000, -007-004.000, -006-001.000); the others answered 404 or no permits.
