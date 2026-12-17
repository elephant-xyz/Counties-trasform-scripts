# fort-bend-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## fort-bend-tx-sugar-land-energov

- Source: City of Sugar Land Citizen Self Service (energov), endpoint `https://energovweb.sugarlandtx.gov/EnerGov_prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 fort-bend-tx/permit/fort-bend-tx-sugar-land-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-09 to 2026-12-09: 27 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-2026-01556: unlinked: source parcel 0016-00-000-0112-907 is not in the county format /^[0-9A-Z]{6,9}$/ (address 4907 SAND HILL DR UNIT B, SUGAR LAND, TX 77479: address matches no parcel); source parcel 0016-00-000-0112-907 is not in the county format /^[0-9A-Z]{6,9}$/
  - PFEP-003743-2026: unlinked: source parcel 0032-00-000-0282-907 is not in the county format /^[0-9A-Z]{6,9}$/ (address 13590 UNIVERSITY BLVD UNIT 300, SUGAR LAND, TX 77479: address matches no parcel); source parcel 0032-00-000-0282-907 is not in the county format /^[0-9A-Z]{6,9}$/
  - PLMB-2026-01762: unlinked: source parcel 0015-00-000-1633-907 is not in the county format /^[0-9A-Z]{6,9}$/ (address 810 INDUSTRIAL BLVD, SUGAR LAND, TX 77478: address matches no parcel); source parcel 0015-00-000-1633-907 is not in the county format /^[0-9A-Z]{6,9}$/
- Address link: `parcelLookup` https://services2.arcgis.com/D4saGHECICkCeoJm/arcgis/rest/services/FBCAD_Public_Data/FeatureServer/0/query (QUICKREFID by exact SITUS); layer and id from county-scripts fort-bend-tx/county.js (FBCAD_Public_Data layer 0, idField QUICKREFID)
- Fixture: `fixtures/fort-bend-tx-sugar-land-energov/`
