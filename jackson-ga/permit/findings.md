# jackson-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## jackson-ga-county-energov

- Source: Jackson County EnerGov Citizen Self Service (energov), endpoint `https://jacksoncountyga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 jackson-ga/permit/jackson-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 13 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR - 26 - 7297: linked to parcel 003 004 (source parcel number)
  - RDRV - 26 - 0932: linked to parcel 005 016B (source parcel number)
  - TP26 - 1294: linked to parcel 084B 032 (source parcel number)
- Fixture: `fixtures/jackson-ga-county-energov/`
