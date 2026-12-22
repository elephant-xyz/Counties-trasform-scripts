# pitt-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## pitt-nc-county-energov

- Source: Pitt County Permitting Portal (Tyler EnerGov) (energov), endpoint `https://pittcountync-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 pitt-nc/permit/pitt-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 26 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELER2026-003524: linked to parcel 4793668338 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - PWS2026-200135: linked to parcel 3699088525 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - WLS2026-201319: linked to parcel 5617501749 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='Pitt'); layer and id from county-scripts pitt-nc/county.js (NC OneMap parcels, idField parno, cntyname='Pitt')
- Parcel id format: linked ids match county.js parno /^[0-9]{10,12}$/ (port/county-lane-3-2)
- Fixture: `fixtures/pitt-nc-county-energov/`

## pitt-nc-greenville-energov

- Source: City of Greenville Citizen Self Service (Tyler EnerGov) (energov), endpoint `https://cityofgreenvillenc-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 pitt-nc/permit/pitt-nc-greenville-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 27 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELSP-2026-2334: unlinked: the permit names no parcel number (address 3401 ELLSWORTH DR UNIT A, GREENVILLE, NC 27834: address matches no parcel)
  - ELSP-2026-2335: unlinked: source parcel 039836 is not in the county format /^[0-9]{10,12}$/ (address 3198 WILLIAMS RD, GREENVILLE, NC 27834: address matches no parcel); source parcel 039836 is not in the county format /^[0-9]{10,12}$/
  - SIGN-2026-0149: unlinked: source parcel 017488 is not in the county format /^[0-9]{10,12}$/ (address 920 WELLNESS DR, GREENVILLE, NC 27834: address matches no parcel); source parcel 017488 is not in the county format /^[0-9]{10,12}$/
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='Pitt'); layer and id from county-scripts pitt-nc/county.js (NC OneMap parcels, idField parno, cntyname='Pitt')
- Fixture: `fixtures/pitt-nc-greenville-energov/`
