# st-lucie-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## st-lucie-fl-fort-pierce-energov

- Source: City of Fort Pierce EnerGov Citizen Self Service (energov), endpoint `https://fortpiercefl-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 st-lucie-fl/permit/st-lucie-fl-fort-pierce-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 24 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - FTC-2026-01252: linked to parcel 240370500060009 (source parcel number)
  - FTC-2026-01340: linked to parcel 241834100020001 (source parcel number)
  - ROW-2026-00168: linked to parcel 241071300180003 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/st-lucie-fl-fort-pierce-energov/`
