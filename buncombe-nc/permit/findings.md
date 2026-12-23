# buncombe-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## buncombe-nc-asheville-accela-permits-gis

- Source: City of Asheville Accela Permits View (ArcGIS) (arcgis), endpoint `https://gis.ashevillenc.gov/server/rest/services/Permits/AccelaPermitsView/MapServer/2/query/query`
- Script: `elephant-xyz/county-scripts#104 buncombe-nc/permit/buncombe-nc-asheville-accela-permits-gis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 13 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-08802: unlinked: source parcel 235878 is not in the county format /^[0-9]{12,18}$/ (address 60 S LEXINGTON AVE, ASHEVILLE, NC 28801: too many candidates); source parcel 235878 is not in the county format /^[0-9]{12,18}$/
  - 26-08803: linked to parcel 965516639600000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - 26-08804: unlinked: source parcel 400139 is not in the county format /^[0-9]{12,18}$/ (address 3 FREEPORT LN, ASHEVILLE, NC 28806: too many candidates); source parcel 400139 is not in the county format /^[0-9]{12,18}$/
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='Buncombe'); layer and id from county-scripts buncombe-nc/county.js (NC OneMap parcels, idField parno, cntyname='Buncombe')
- Parcel id format: linked ids match county.js parno /^[0-9]{12,18}$/ (port/county-rest-1)
- Fixture: `fixtures/buncombe-nc-asheville-accela-permits-gis/`

## buncombe-nc-asheville-accela

- Source: City of Asheville Accela Citizen Access (accela), endpoint `https://services.ashevillenc.gov/CitizenAccess/Cap/CapDetail.aspx`
- Script: `elephant-xyz/county-scripts#104 buncombe-nc/permit/buncombe-nc-asheville-accela.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 40 rows
- Result: passed_partial: 2/3 permits validated (final 2026-12-17, see #955; P2 run below was 1/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-08838: unlinked: the permit names no parcel number (address 2300 KENSINGTON PL, NC)
  - 26-08839: unlinked: the permit names no parcel number (address 15 OREGON AVE, NC)
  - 26-08840: linked to parcel 964520910400000 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='Buncombe'); layer and id from county-scripts buncombe-nc/county.js (NC OneMap parcels, idField parno, cntyname='Buncombe')
- Parcel id format: linked ids match county.js parno /^[0-9]{12,18}$/ (port/county-rest-1)
- Fixture: `fixtures/buncombe-nc-asheville-accela/`
