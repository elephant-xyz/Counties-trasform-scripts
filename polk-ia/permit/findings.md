# polk-ia permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## polk-ia-des-moines-energov

- Source: City of Des Moines EnerGov Self-Service (energov), endpoint `https://css.dmgov.org/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#101 polk-ia/permit/polk-ia-des-moines-energov.js`
- Prepare: prepared, 3/3 permits saved, 15 requests; last list window 2026-12-11 to 2026-12-17: 224 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELER-2026-001556: linked to parcel 782422276016 (source parcel number)
  - PLMC-2026-000505: linked to parcel 782404455005 (source parcel number)
  - PLMC-2026-000507: linked to parcel 782409226002 (source parcel number)
- Fixture: `fixtures/polk-ia-des-moines-energov/`
