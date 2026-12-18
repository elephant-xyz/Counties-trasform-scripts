# chatham-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## chatham-ga-county-energov

- Source: Chatham County EnerGov Citizen Self Service (energov), endpoint `https://chathamcountyga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 chatham-ga/permit/chatham-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 31 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-1226-2681: linked to parcel 10257 01010 (source parcel number)
  - BLDR-1226-2682: linked to parcel 10266 11003 (source parcel number)
  - FIRE-1226-0043: linked to parcel 10077 02005 (source parcel number)
- Fixture: `fixtures/chatham-ga-county-energov/`

## chatham-ga-savannah-arcgis

- Source: City of Savannah Commercial Building Permits (ArcGIS) (arcgis), endpoint `https://pub.sagis.org/arcgis/rest/services/Savannah/BuildingPermit_FC/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#100 chatham-ga/permit/chatham-ga-savannah-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 18 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 25-12057-BC: linked to parcel 20115 06001 (source parcel number)
  - 26-09956-BC: linked to parcel 20492 01052 (source parcel number)
  - 26-10382-BC: linked to parcel 20053 36001 (source parcel number)
- Fixture: `fixtures/chatham-ga-savannah-arcgis/`
