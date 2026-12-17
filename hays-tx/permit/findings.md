# hays-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## hays-tx-kyle-energov

- Source: City of Kyle Citizen Self Service (energov), endpoint `https://kyletx-energovpub.tylerhost.net/Apps/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 hays-tx/permit/hays-tx-kyle-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 12 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLR2026-13168: unlinked: source parcel 1816-R108047 is not in the county format /^[0-9]{1,12}$/ (address 125 DROPPER, KYLE, TX 78640); source parcel 1816-R108047 is not in the county format /^[0-9]{1,12}$/
  - IRRS2026-9023: unlinked: source parcel PN551079 is not in the county format /^[0-9]{1,12}$/ (address 734 BILLOWING WAY, UNINCORPORATED, TX 78640); source parcel PN551079 is not in the county format /^[0-9]{1,12}$/
  - IRRS2026-9027: unlinked: source parcel PN564201 is not in the county format /^[0-9]{1,12}$/ (address 280 PALE HORSE BND, KYLE, TX 78610); source parcel PN564201 is not in the county format /^[0-9]{1,12}$/
- Link: The Hays CAD layer county.js reads has no single site-address field, so no exact-address lookup.
- Fixture: `fixtures/hays-tx-kyle-energov/`

## hays-tx-san-marcos-arcgis

- Source: City of San Marcos building permits layer (arcgis), endpoint `https://smgis.sanmarcostx.gov/arcgis/rest/services/Planning/CoSM_BuildingPermits/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 hays-tx/permit/hays-tx-san-marcos-arcgis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 17 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 14193434: unlinked: the permit names no parcel number (address South of Central Park Loop, TX)
  - 18663595: unlinked: the permit names no parcel number (address 233 CATKIN DR, TX)
  - 18668251: unlinked: the permit names no parcel number (address 935 HWY 80, TX)
- Link: The county parcel layer county-scripts hays-tx/county.js reads (HaysCADWebService1, idField prop_id) has no single site-address field (situs_num, situs_street, situs_street_sufix are separate), so the exact-address lookup cannot run; permits without a parcel number stay unlinked.
- Fixture: `fixtures/hays-tx-san-marcos-arcgis/`
