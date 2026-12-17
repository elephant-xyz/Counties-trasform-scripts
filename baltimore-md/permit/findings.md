# baltimore-md permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## baltimore-md-county-cityworks-arcgis

- Source: Baltimore County Cityworks Permits (ArcGIS) (arcgis), endpoint `https://bcgisdata.baltimorecountymd.gov/arcgis/rest/services/DevelopmentManagement/ActiveDevelopment/MapServer/4/query`
- Script: `elephant-xyz/county-scripts#100 baltimore-md/permit/baltimore-md-county-cityworks-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 254 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - C26-00988: linked to parcel 0419086320 (source parcel number)
  - C26-01515: linked to parcel 1508000013 (source parcel number)
  - C26-01627: linked to parcel 0903002740 (source parcel number)
- Fixture: `fixtures/baltimore-md-county-cityworks-arcgis/`
