# shelby-al permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## shelby-al-pelham-energov

- Source: City of Pelham EnerGov Citizen Access (energov), endpoint `https://cityofpelhamal-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 shelby-al/permit/shelby-al-pelham-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 21 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - FOOD-000242-2026: linked to parcel 14 3 06 2 001 001.005 (source parcel number)
  - NEWB1226-00666: linked to parcel 10 9 31 3 001 016.009 (source parcel number)
  - PLMC1226-00620: linked to parcel 14 9 30 0 000 001.022 (source parcel number)
- Fixture: `fixtures/shelby-al-pelham-energov/`
