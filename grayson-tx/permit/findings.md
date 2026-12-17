# grayson-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## grayson-tx-sherman-energov

- Source: City of Sherman EnerGov Self Service (energov), endpoint `https://cityofshermantx-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 grayson-tx/permit/grayson-tx-sherman-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-03 to 2026-12-09: 16 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 009465-2026-BLDG: linked to parcel 455285 (source parcel number)
  - 009500-2026-BLDG: linked to parcel 455287 (source parcel number)
  - 009510-2026-BLDG: linked to parcel 455289 (source parcel number)
- Parcel id format: linked ids match county.js PropertyId /^[0-9]{1,15}$/ (port/county-lane-3-2)
- Fixture: `fixtures/grayson-tx-sherman-energov/`
