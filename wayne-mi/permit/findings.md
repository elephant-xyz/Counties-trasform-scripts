# wayne-mi permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## wayne-mi-detroit-open-data

- Source: City of Detroit BSEED Building Permits (arcgis), endpoint `https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/bseed_building_permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#97 wayne-mi/permit/wayne-mi-detroit-open-data.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 81 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLD2026-01479: linked to parcel 21000570. (source parcel number)
  - RES2026-02588: linked to parcel 09011877. (source parcel number)
  - RES2026-04443: linked to parcel 21069883. (source parcel number)
- Fixture: `fixtures/wayne-mi-detroit-open-data/`
