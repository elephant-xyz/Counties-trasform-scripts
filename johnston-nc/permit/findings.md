# johnston-nc permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## johnston-nc-county-inspections

- Source: Johnston County Building Inspections permit search (custom), portal `https://johnstonnc.gov/insp/Worktypelookup.cfm`
- Script: `elephant-xyz/county-scripts#136 johnston-nc/permit/johnston-nc-county-inspections.js` (county-scripts branch scripts/p3a-permit-1)
- Prepare: prepared, 3/3 saved, 5 requests; list window 2026-12-09 to 2026-12-09: 10 rows
- Result: passed: 3/3 permits validated (Property Improvement group + Seed; hash and CAR validated when > 0)
  - 236324: linked to parcel 163500-40-6722 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - 236327: linked to parcel 166500-70-1661 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
  - 236328: linked to parcel 260413-12-4638 (unique exact address in https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query)
- Address link: `parcelLookup` https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query (parno by exact siteadd, where cntyname='Johnston'); county-scripts johnston-nc/county.js (NC OneMap parcels, idField parno, cntyname='Johnston')
- Fixture: `fixtures/johnston-nc-county-inspections/` (permit 236324)
