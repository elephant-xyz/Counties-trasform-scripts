# st-louis-city-mo permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## st-louis-city-mo-sldc-arcgis-building-permits

- Source: City of St. Louis SLDC Building Permits (arcgis), endpoint `https://maps8.stlouis-mo.gov/arcgis/rest/services/SLDC/Building_Permits/FeatureServer/1/query`
- Script: `elephant-xyz/county-scripts#97 st-louis-city-mo/permit/st-louis-city-mo-sldc-arcgis-building-permits.js`
- Prepare: prepared, 3/3 permits saved, 5 requests; last list window 2025-03-05 to 2025-03-05: 39 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 103: linked to parcel 10492000010 (source parcel number)
  - 1553: linked to parcel 16464000020 (source parcel number)
  - 2217: linked to parcel 15701000070 (source parcel number)
- Fixture: `fixtures/st-louis-city-mo-sldc-arcgis-building-permits/`
