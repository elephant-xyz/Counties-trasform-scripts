# santa-fe-nm permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## santa-fe-nm-santa-fe-energov

- Source: City of Santa Fe Citizen Self Service (EnerGov) (energov), endpoint `https://santafenm-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 santa-fe-nm/permit/santa-fe-nm-santa-fe-energov.js`
- Prepare: prepared, 3/3 permits saved, 9 requests; last list window 2026-12-17 to 2026-12-17: 15 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2026-54381-CERT: linked to parcel 99308671 (source parcel number)
  - 2026-54730-TRDC: linked to parcel 910014244 (source parcel number)
  - 2026-54747-TRDR: linked to parcel 18101043 (source parcel number)
- Fixture: `fixtures/santa-fe-nm-santa-fe-energov/`
