# barrow-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## barrow-ga-county-energov

- Source: Barrow County EnerGov Citizen Self Service (energov), endpoint `https://barrowcountyga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 barrow-ga/permit/barrow-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 51 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PLB1226-01165: linked to parcel XX053T 399 (source parcel number)
  - PLB1226-01166: linked to parcel XX053T 400 (source parcel number)
  - PLB1226-01168: linked to parcel XX053T 401 (source parcel number)
- Fixture: `fixtures/barrow-ga-county-energov/`
