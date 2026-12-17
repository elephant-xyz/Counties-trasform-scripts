# pulaski-ar permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## pulaski-ar-little-rock-gis

- Source: City of Little Rock Permits (ArcGIS) (arcgis), endpoint `https://maps.littlerock.gov/server/rest/services/Permits/MapServer/0/query`
- Script: `elephant-xyz/county-scripts#107 pulaski-ar/permit/pulaski-ar-little-rock-gis.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-11-17 to 2026-12-17: 336 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 202619027: unlinked: the permit names no parcel number (address 2506 RIVERFRONT DR, LITTLE ROCK, AR 72202); county parcel layer lookup: address matches no parcel
  - 202619360: linked to parcel 53L-026.01-640.61 (unique exact address in https://gis.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Planning_Cadastre/FeatureServer/6/query)
  - 202619409: unlinked: the permit names no parcel number (address 3801 E 10TH ST, LITTLE ROCK, AR 72202); county parcel layer lookup: address matches no parcel
- Fixture: `fixtures/pulaski-ar-little-rock-gis/`

## pulaski-ar-north-little-rock-permit-data

- Source: City of North Little Rock Permit Data (files), endpoint `https://nlr.ar.gov/wp-admin/admin-ajax.php`
- Script: `elephant-xyz/county-scripts#107 pulaski-ar/permit/pulaski-ar-north-little-rock-permit-data.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-09-17 to 2026-12-17: 3 rows
- Result: recorded, not transformed. The source publishes one CSV per month laid out as a printed report (grouped columns, no per-permit request). The 3 newest were saved; no handler was built.
