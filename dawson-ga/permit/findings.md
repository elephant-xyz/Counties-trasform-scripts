# dawson-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## dawson-ga-county-energov

- Source: Dawson County EnerGov Citizen Self Service (energov), endpoint `https://dawsoncountyga-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 dawson-ga/permit/dawson-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 6 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BRES-12-2026-26159: linked to parcel 095 187 002 (source parcel number)
  - BRES-12-2026-26172: linked to parcel 024C 070 (source parcel number)
  - BRES-12-2026-26175: linked to parcel L07 015 (source parcel number)
- Fixture: `fixtures/dawson-ga-county-energov/`
