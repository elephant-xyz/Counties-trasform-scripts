# lake-il permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## lake-il-county-energov

- Source: Lake County IL Civic Access (EnerGov) (energov), endpoint `https://lakecountyil-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 lake-il/permit/lake-il-county-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-09 to 2026-12-09: 21 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - LIND-111129-2026: linked to parcel 0234303077 (source parcel number)
  - LZ-111128-2026: linked to parcel 1419402021 (source parcel number)
  - RL-111130-2026: linked to parcel 1005104009 (source parcel number)
- Parcel id format: linked ids match county.js PIN /^[0-9]{10,12}$/ (port/county-lane-3-1)
- Fixture: `fixtures/lake-il-county-energov/`

## lake-il-highland-park-energov

- Source: City of Highland Park EnerGov self service (energov), endpoint `https://selfservice.cityhpil.com/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 lake-il/permit/lake-il-highland-park-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 21 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ROW-2026-00537: linked to parcel 1610318001 (unique exact address in https://services3.arcgis.com/HESxeTbDliKKvec2/arcgis/rest/services/OpenData_ParcelPolygons/FeatureServer/0/query)
  - TREE-2026-03118: linked to parcel 1610317016 (unique exact address in https://services3.arcgis.com/HESxeTbDliKKvec2/arcgis/rest/services/OpenData_ParcelPolygons/FeatureServer/0/query)
  - TREE-2026-03121: linked to parcel 1626301002 (unique exact address in https://services3.arcgis.com/HESxeTbDliKKvec2/arcgis/rest/services/OpenData_ParcelPolygons/FeatureServer/0/query)
- Address link: `parcelLookup` https://services3.arcgis.com/HESxeTbDliKKvec2/arcgis/rest/services/OpenData_ParcelPolygons/FeatureServer/0/query (PIN by exact situs_addr_line_1_First); layer and id from county-scripts lake-il/county.js (Lake County OpenData_ParcelPolygons layer 0, idField PIN)
- Parcel id format: linked ids match county.js PIN /^[0-9]{10,12}$/ (port/county-lane-3-1)
- Fixture: `fixtures/lake-il-highland-park-energov/`
