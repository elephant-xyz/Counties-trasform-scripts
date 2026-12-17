# st-louis-city-mo permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## st-louis-city-mo-sldc-arcgis-building-permits

- Source: City of St. Louis SLDC Building Permits (arcgis), endpoint `https://maps8.stlouis-mo.gov/arcgis/rest/services/SLDC/Building_Permits/FeatureServer/1/query`
- Script: `elephant-xyz/county-scripts#97 st-louis-city-mo/permit/st-louis-city-mo-sldc-arcgis-building-permits.js`
- Prepare: fetch_failed, 0/3 permits saved, 8 requests; last list window 2025-03-05 to 2025-03-05: 39 rows
- Result: recorded, not transformed. Rows listed for 2025-03-05 (static snapshot), but every record request answered HTTP 400: the script quotes the numeric OBJECTID key (where=OBJECTID='103'). Script defect in county-scripts; not edited here.
