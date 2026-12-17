# orange-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## orange-ca-anaheim-arcgis

- Source: City of Anaheim Accela Building Permits feature layer (arcgis), endpoint `https://gis.anaheim.net/server/rest/services/GIS/Accela_BuildingPermits/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#102 orange-ca/permit/orange-ca-anaheim-arcgis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 26 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLD2025-05115: linked to parcel 26803116 (source parcel number)
  - BLD2026-03520: linked to parcel 26716112 (source parcel number)
  - BLD2026-05356: linked to parcel 35834130 (source parcel number)
- Parcel id format: linked ids match county.js ASSESSMENT_NO /^[0-9-]{3,11}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/orange-ca-anaheim-arcgis/`
