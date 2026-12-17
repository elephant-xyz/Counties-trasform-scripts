# guadalupe-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## guadalupe-tx-seguin-energov

- Source: City of Seguin Development Services Portal (energov), endpoint `https://eportal.seguintexas.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 guadalupe-tx/permit/guadalupe-tx-seguin-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 13 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BRES1226-17839: linked to parcel 221205 (source parcel number)
  - BRES1226-17852: linked to parcel 156841 (source parcel number)
  - TF122026-1309: linked to parcel 203994 (source parcel number)
- Parcel id format: linked ids match county.js prop_id /^[0-9]{1,12}$/ (port/county-lane-3-1)
- Fixture: `fixtures/guadalupe-tx-seguin-energov/`
