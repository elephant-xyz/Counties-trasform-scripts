# onslow-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## onslow-nc-county-energov

- Source: Onslow County Civic Access (Tyler EnerGov) (energov), endpoint `https://onslowcountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 onslow-nc/permit/onslow-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 18 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - EHCA-2026-00312: linked to parcel 1316-21 (source parcel number)
  - EHIP-2026-00146: linked to parcel 53C-6 (source parcel number)
  - EHIP-2026-00147: linked to parcel 53C-5 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9A-Za-z.-]{3,13}$/ (port/county-lane-3-2)
- Fixture: `fixtures/onslow-nc-county-energov/`
