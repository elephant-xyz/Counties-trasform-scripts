# ramsey-mn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## ramsey-mn-saint-paul-energov

- Source: City of Saint Paul EnerGov Self-Service (PAULIE) (energov), endpoint `https://cityofstpaulmn-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#101 ramsey-mn/permit/ramsey-mn-saint-paul-energov.js`
- Prepare: prepared, 3/3 permits saved, 9 requests; last list window 2026-12-17 to 2026-12-17: 15 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - DSIBLDRC-072218-2026: linked to parcel 232923210032 (source parcel number)
  - DSIBLDRC-072760-2026: linked to parcel 042823140065 (source parcel number)
  - DSIWAVRHO-072838-2026: linked to parcel 322923230135 (source parcel number)
- Fixture: `fixtures/ramsey-mn-saint-paul-energov/`

## ramsey-mn-saint-paul-opendata

- Source: City of Saint Paul Building Permits (ArcGIS) (arcgis), endpoint `https://services1.arcgis.com/9meaaHE3uiba0zr8/arcgis/rest/services/Building_Permits_/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#101 ramsey-mn/permit/ramsey-mn-saint-paul-opendata.js`
- Prepare: prepared, 3/3 permits saved, 5 requests; last list window 2025-06-30 to 2025-06-30: 33 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 25-037445: linked to parcel 352923140249 (source parcel number)
  - 25-042226: linked to parcel 252923220034 (source parcel number)
  - 25-043046: linked to parcel 252923410264 (source parcel number)
- Fixture: `fixtures/ramsey-mn-saint-paul-opendata/`
