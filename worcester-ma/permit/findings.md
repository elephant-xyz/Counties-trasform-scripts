# worcester-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## worcester-ma-worcester-arcgis

- Source: City of Worcester Building Permits layer (arcgis), endpoint `https://services1.arcgis.com/j8dqo2DJE7mVUBU1/arcgis/rest/services/Building_Permits/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 worcester-ma/permit/worcester-ma-worcester-arcgis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B-26-4261: linked to parcel 09-027-018-1 (source parcel number)
  - B-26-4313: linked to parcel 02-034-00025 (source parcel number)
  - B-26-4397: linked to parcel 41-48C-00050 (source parcel number)
- Fixture: `fixtures/worcester-ma-worcester-arcgis/`
