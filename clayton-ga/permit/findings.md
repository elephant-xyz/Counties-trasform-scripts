# clayton-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## clayton-ga-county-energov

- Source: Clayton County Community Development EnerGov Self-Service (energov), endpoint `https://claytoncountyga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 clayton-ga/permit/clayton-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 38 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BRES1026-08473: linked to parcel 12148A D009 (source parcel number)
  - BRES1026-08476: linked to parcel 12148A D007 (source parcel number)
  - MECH-1226-07026: linked to parcel 13185C A039 (source parcel number)
- Fixture: `fixtures/clayton-ga-county-energov/`
