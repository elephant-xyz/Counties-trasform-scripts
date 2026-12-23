# marion-or permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## marion-or-salem-structure-permits-arcgis

- Source: Salem Structure Permits (rolling) (arcgis), endpoint `https://services.arcgis.com/kIA6yS9KDGqZL7U3/arcgis/rest/services/Structure_Permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 marion-or/permit/marion-or-salem-structure-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 34 rows
- Result: unlinked: 0 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-115926-BP: unlinked: the permit names no parcel number (address 4245 KALE ST NE, OR); county parcel layer lookup: address matches no parcel
  - 26-119239-BP: unlinked: the permit names no parcel number (address 3222 TRIANGLE DR SE STE 100, OR); county parcel layer lookup: address matches no parcel
  - 26-119242-BP: unlinked: the permit names no parcel number (address 3222 TRIANGLE DR SE STE 105, OR); county parcel layer lookup: address matches no parcel
- Fixture: `fixtures/marion-or-salem-structure-permits-arcgis/`
