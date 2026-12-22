# new-hanover-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## new-hanover-nc-county-coast-energov

- Source: New Hanover County COAST (Tyler EnerGov) (energov), endpoint `https://newhanovercountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 new-hanover-nc/permit/new-hanover-nc-county-coast-energov.js`
- Prepare: prepared, 3/3 saved, 17 requests; last list window 2026-12-09 to 2026-12-09: 83 rows
- Result: passed: 3/3 permits validated (final 2026-12-17, see #955; P2 run below was 2/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - LNDP-26-00228: linked to parcel 3129-00-0696.000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - LNDP-26-00233: linked to parcel 3124-42-7170.000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - LNDP-26-00236: unlinked: source parcel R07000-008-209-000 is not in the county format /^[0-9.-]{13,19}$/ (address 5346 SEACLUSION LOOP, WM, NC 28412: address matches no parcel); source parcel R07000-008-209-000 is not in the county format /^[0-9.-]{13,19}$/
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='New Hanover'); layer and id from county-scripts new-hanover-nc/county.js (NC OneMap parcels, idField parno, cntyname='New Hanover')
- Parcel id format: linked ids match county.js parno /^[0-9.-]{13,19}$/ (port/county-rest-1)
- Fixture: `fixtures/new-hanover-nc-county-coast-energov/`

## new-hanover-nc-county-gis-permits

- Source: New Hanover County Building Permits map service (arcgis), endpoint `https://gisport.nhcgov.com/server/rest/services/Thematic/BuildingPermits/MapServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 new-hanover-nc/permit/new-hanover-nc-county-gis-permits.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 83 rows
- Result: passed: 3/3 permits validated (final 2026-12-17, see #955; P2 run below was 2/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-00509: linked to parcel 3137-87-9635.000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - 26-007495: linked to parcel 3139-05-7391.000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - 26-016387: unlinked: source parcel R05517-008-009-000 is not in the county format /^[0-9.-]{13,19}$/ (address 3500 OLEANDER DR UNIT E22, NC 28403: address matches no parcel); source parcel R05517-008-009-000 is not in the county format /^[0-9.-]{13,19}$/
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='New Hanover'); layer and id from county-scripts new-hanover-nc/county.js (NC OneMap parcels, idField parno, cntyname='New Hanover')
- Parcel id format: linked ids match county.js parno /^[0-9.-]{13,19}$/ (port/county-rest-1)
- Fixture: `fixtures/new-hanover-nc-county-gis-permits/`
