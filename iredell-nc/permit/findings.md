# iredell-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## iredell-nc-county-energov

- Source: Iredell County EnerGov Citizen Self Service (energov), endpoint `https://selfservice.iredellcountync.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 iredell-nc/permit/iredell-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 28 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-2026-18654: linked to parcel 4754450796.000 (source parcel number)
  - OSWP-2026-18353: linked to parcel 4811618637.000 (source parcel number)
  - POOL-2026-18333: linked to parcel 4730568804.000 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9.]{14,16}$/ (port/county-lane-3-1)
- Fixture: `fixtures/iredell-nc-county-energov/`
