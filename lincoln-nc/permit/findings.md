# lincoln-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## lincoln-nc-county-permitdata-gis

- Source: Lincoln County Permit Data snapshot (ArcGIS) (arcgis), endpoint `https://services8.arcgis.com/TaX0xkzgvxdv4n56/arcgis/rest/services/PermitData_May15th2026/FeatureServer/1/query/query`
- Script: `elephant-xyz/county-scripts#104 lincoln-nc/permit/lincoln-nc-county-permitdata-gis.js`
- Prepare: prepared, 3/3 saved, 8 requests; last list window 2025-12-10 to 2026-12-09: 50 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - RSNW25-06651: unlinked: parcel 107545 but no site address for the Seed
  - RSNW25-06678: unlinked: parcel 84182 but no site address for the Seed
  - RSNW25-06767: unlinked: parcel 108362 but no site address for the Seed
- Fixture: `fixtures/lincoln-nc-county-permitdata-gis/`
