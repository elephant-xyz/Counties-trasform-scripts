# richmond-city-va permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## richmond-city-va-city-energov

- Source: City of Richmond EnerGov Self-Service (energov), endpoint `https://energov.richmondgov.com/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 richmond-city-va/permit/richmond-city-va-city-energov.js`
- Prepare: prepared, 3/3 permits saved, 16 requests; last list window 2026-12-11 to 2026-12-17: 286 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - GASR-174245-2026: linked to parcel 0034538_W0000527024 (source parcel number)
  - WISP-172102-2026: linked to parcel 0108235_E0000236001 (source parcel number)
  - WISP-174146-2026: linked to parcel 2010138_C0090257034 (source parcel number)
- Fixture: `fixtures/richmond-city-va-city-energov/`
