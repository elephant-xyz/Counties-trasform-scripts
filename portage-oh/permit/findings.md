# portage-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## portage-oh-kent-energov

- Source: City of Kent EnerGov Self-Service (energov), endpoint `https://cityofkentoh-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 portage-oh/permit/portage-oh-kent-energov.js`
- Prepare: prepared, 3/3 permits saved, 17 requests; last list window 2025-12-17 to 2026-12-17: 4 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDC2026-00324: linked to parcel 17-006-00-00-001-000 (source parcel number)
  - BLDR2026-00688: linked to parcel 17-043-20-00-041-000 (source parcel number)
  - BLDR2026-00718: linked to parcel 17-032-30-00-032-000 (source parcel number)
- Fixture: `fixtures/portage-oh-kent-energov/`
