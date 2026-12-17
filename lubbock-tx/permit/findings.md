# lubbock-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## lubbock-tx-lubbock-energov

- Source: City of Lubbock EnerGov Citizen Self Service (energov), endpoint `https://egovaccess.ci.lubbock.tx.us/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 lubbock-tx/permit/lubbock-tx-lubbock-energov.js`
- Prepare: prepared, 3/3 saved, 17 requests; last list window 2026-12-09 to 2026-12-09: 59 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - MECH-224522-2026: unlinked: source parcel 111419 is not in the county format /^[0-9A-Z]{7,9}$/ (address 4513 MILWAUKEE AVE UNIT BLDG 20, LUBBOCK, TX 79407: address matches no parcel); source parcel 111419 is not in the county format /^[0-9A-Z]{7,9}$/
  - PLUMB-240136-2026: unlinked: source parcel 120078 is not in the county format /^[0-9A-Z]{7,9}$/ (address 6952 8TH ST, LUBBOCK, TX 79416: address matches no parcel); source parcel 120078 is not in the county format /^[0-9A-Z]{7,9}$/
  - PLUMB-240405-2026: unlinked: source parcel 120109 is not in the county format /^[0-9A-Z]{7,9}$/ (address 711 QUINCY AVE, LUBBOCK, TX 79416: address matches no parcel); source parcel 120109 is not in the county format /^[0-9A-Z]{7,9}$/
- Address link: `parcelLookup` https://gis.lubbockcad.org/arcgis/rest/services/LubbockCADWebService/MapServer/129/query (PROP_ID by exact Situs); layer and id from county-scripts lubbock-tx/county.js (LubbockCADWebService layer 129, idField PROP_ID)
- Fixture: `fixtures/lubbock-tx-lubbock-energov/`
