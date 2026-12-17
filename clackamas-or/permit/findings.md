# clackamas-or permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## clackamas-or-oregon-city-energov

- Source: Oregon City Citizen Self Service (EnerGov) (energov), endpoint `https://cityoforegoncityor-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 clackamas-or/permit/clackamas-or-oregon-city-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 33 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PST-26-00102: linked to parcel 2-2E-31AB-02900 (source parcel number)
  - SIGN-20-00001: linked to parcel 3-2E-08AD-01800 (source parcel number)
  - TREE-20-00072: linked to parcel 2-2E-32DC-00232 (source parcel number)
- Fixture: `fixtures/clackamas-or-oregon-city-energov/`
