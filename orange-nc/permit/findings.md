# orange-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## orange-nc-carrboro-piper-energov

- Source: Town of Carrboro PIPER permit portal (energov), endpoint `https://piper.carrboronc.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#148 orange-nc/permit/orange-nc-carrboro-piper-energov.js` (branch `scripts/r1-energov-tenantid-l3`: the search now sends the portal's TenantID from api/tenants/gettenantslist; with tenantId 1 it answered HTTP 500)
- Prepare (R1 retry 2026-12-17): prepared, 3/3 saved, 9 requests; last list window 2026-12-09 to 2026-12-09: 4 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated)
  - COMM-013044-2026: linked to parcel 9778185680 (source parcel number)
  - MRES-013580-2026: linked to parcel 9778407746 (source parcel number)
  - RESI-013607-2026: linked to parcel 9860813304 (source parcel number)
- Parcel id format: config parcelPattern = county.js PARCEL_ID /^[0-9.]{10,16}$/ (port/county-lane-3-1)
- Fixture: `fixtures/orange-nc-carrboro-piper-energov/`

## orange-nc-chapel-hill-permits-2013-2016

- Source: Chapel Hill Permits Issued 2013 to 2016 (ArcGIS) (arcgis), endpoint `https://services2.arcgis.com/7KRXAKALbBGlCW77/arcgis/rest/services/Permits_Issued_2013_to_2016/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 orange-nc/permit/orange-nc-chapel-hill-permits-2013-2016.js`
- Prepare: no_rows, 0/3 saved, 7 requests; last list window 2016-01-01 to 2016-12-31: 0 rows
- Result: recorded. Static 2013-2016 dataset: no rows in the year to 2026-12-09 nor in 2016 (windows up to 366 days ending 2016-12-31). Not tested further.

## orange-nc-county-energov

- Source: Orange County Permitting Information Portal (PIP) (energov), endpoint `https://centralpermits.orangecountync.gov/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 orange-nc/permit/orange-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 19 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - W26-0323: linked to parcel 9871024135 (source parcel number)
  - W26-0338: linked to parcel 9767913771 (source parcel number)
  - XS26-0343: linked to parcel 9885120255 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9.]{10,16}$/ (port/county-lane-3-1)
- Fixture: `fixtures/orange-nc-county-energov/`
