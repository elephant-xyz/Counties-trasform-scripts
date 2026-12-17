# cuyahoga-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## cuyahoga-oh-cleveland-arcgis

- Source: City of Cleveland Building Permits (ArcGIS) (arcgis), endpoint `https://services3.arcgis.com/dty2kHktVXHrqO8i/arcgis/rest/services/Building_Permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 cuyahoga-oh/permit/cuyahoga-oh-cleveland-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 34 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B26053161: linked to parcel 00815024 (source parcel number)
  - BCB26-049666: linked to parcel 00416153 (source parcel number)
  - BRP26-053134: linked to parcel 13911068 (source parcel number)
- Fixture: `fixtures/cuyahoga-oh-cleveland-arcgis/`
