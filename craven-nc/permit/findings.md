# craven-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## craven-nc-county-energov

- Source: Craven County EnerGov Citizen Self Service (energov), endpoint `https://selfservice.cravencountync.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 craven-nc/permit/craven-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - MECC-2026-1723: linked to parcel 7-054-9 -103 (source parcel number)
  - MECC-2026-1726: linked to parcel 6-220-A -SCT2-068 (source parcel number)
  - MECC-2026-1748: linked to parcel 1-037 -008 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9A-Z -]{10,19}$/ (port/county-lane-3-2)
- Fixture: `fixtures/craven-nc-county-energov/`

## craven-nc-new-bern-2025-residential-permits

- Source: New Bern 2025 Residential Permits (ArcGIS) (arcgis), endpoint `https://services.arcgis.com/dgTfTbo7vv4DUTMz/arcgis/rest/services/2025_Residential_Permits/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 craven-nc/permit/craven-nc-new-bern-2025-residential-permits.js`
- Prepare: prepared, 3/3 saved, 8 requests; last list window 2025-12-10 to 2026-12-09: 11 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 040441-2025: linked to parcel 8-216 -7004 (source parcel number)
  - 040442-2025: linked to parcel 8-216 -7004 (source parcel number)
  - 040443-2025: linked to parcel 8-216 -7004 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9A-Z -]{10,19}$/ (port/county-lane-3-2)
- Fixture: `fixtures/craven-nc-new-bern-2025-residential-permits/`
