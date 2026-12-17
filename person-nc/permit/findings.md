# person-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## person-nc-county-energov

- Source: Person County Citizen Self Service (Tyler EnerGov) (energov), endpoint `https://personcountync-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 person-nc/permit/person-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 4 rows
- Result: passed: 3/3 permits validated (final 2026-12-17, see #955; P2 run below was 2/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-000476-2026: linked to parcel 0905-10-36-2914.000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - BLDR-000490-2026: linked to parcel 0910-11-66-5596.000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - OSWP-000894-2026: unlinked: source parcel A71 297 is not in the county format /^[0-9.-]{15,22}$/ (address 80 Theresia Ln, ROXBORO, NC 27574: address matches no parcel); source parcel A71 297 is not in the county format /^[0-9.-]{15,22}$/
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='Person'); layer and id from county-scripts person-nc/county.js (NC OneMap parcels, idField parno, cntyname='Person')
- Parcel id format: linked ids match county.js parno /^[0-9.-]{15,22}$/ (port/county-lane-3-2)
- Fixture: `fixtures/person-nc-county-energov/`
