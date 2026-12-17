# williamson-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## williamson-tx-leander-energov

- Source: City of Leander Development Hub (EnerGov) (energov), endpoint `https://leandertx-energovpub.tylerhost.net/Apps/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 williamson-tx/permit/williamson-tx-leander-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-09 to 2026-12-09: 16 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - DU-26-0475: linked to parcel R575836 (source parcel number)
  - DU-26-0520: linked to parcel R600635 (source parcel number)
  - DU-26-0521: linked to parcel R678578 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/williamson-tx-leander-energov/`
