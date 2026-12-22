# arapahoe-co permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## arapahoe-co-aurora-open-data

- Source: City of Aurora Building Permits (OpenData MapServer) (arcgis), endpoint `https://ags.auroragov.org/aurora/rest/services/OpenData/MapServer/44/query`
- Script: `elephant-xyz/county-scripts#107 arapahoe-co/permit/arapahoe-co-aurora-open-data.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 238 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-2661202-000-00: linked to parcel 1975-30-2-30-001 (unique exact address in https://gis.colorado.gov/public/rest/services/Address_and_Parcel/Colorado_Public_Parcels/FeatureServer/0/query)
  - 26-2665420-000-00: linked to parcel 2073-36-4-04-008 (unique exact address in https://gis.colorado.gov/public/rest/services/Address_and_Parcel/Colorado_Public_Parcels/FeatureServer/0/query)
  - 26-2667933-000-00: unlinked: the permit names no parcel number (address 3800 N TOWER RD, CO); county parcel layer lookup: address matches no parcel
- Fixture: `fixtures/arapahoe-co-aurora-open-data/`

## arapahoe-co-centennial-energov

- Source: City of Centennial EnerGov Self Service (energov), endpoint `https://cityofcentennialco-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 arapahoe-co/permit/arapahoe-co-centennial-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 94 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - RONE-26-04807: linked to parcel 2073-15-1-03-026 (source parcel number)
  - RONE-26-04811: linked to parcel 2077-26-4-12-057 (source parcel number)
  - RONE-26-04814: linked to parcel 2073-14-4-05-013 (source parcel number)
- Fixture: `fixtures/arapahoe-co-centennial-energov/`
