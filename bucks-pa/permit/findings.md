# bucks-pa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## bucks-pa-bristol-township-energov

- Source: Bristol Township License and Permitting Self-Service (Tyler EnerGov) (energov), endpoint `https://bristoltownshippa-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 bucks-pa/permit/bucks-pa-bristol-township-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 5 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELER-2026-010236: linked to parcel 05-032-271 (source parcel number)
  - ELER-2026-010282: linked to parcel 05-050-096 (source parcel number)
  - ELER-2026-010310: linked to parcel 05-012-337 (source parcel number)
- Fixture: `fixtures/bucks-pa-bristol-township-energov/`
