# randolph-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## randolph-nc-county-esuite

- Source: Randolph County eSuite Permits (esuite), endpoint `https://esuite.randolphcountync.gov/eSuite.Permits`
- Script: `elephant-xyz/county-scripts#104 randolph-nc/permit/randolph-nc-county-esuite.js`
- Prepare: prepared, 3/3 saved, 128 requests; last list window 2026-12-16 to 2026-12-16: 4627 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 0003821: linked to parcel 7720712471 (source parcel number)
  - 0200624: linked to parcel 6795460421 (source parcel number)
  - 0202810: linked to parcel 7717039269 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9]{10,12}$/ (port/county-lane-3-1)
- Fixture: `fixtures/randolph-nc-county-esuite/`
