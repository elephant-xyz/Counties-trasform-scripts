# muscogee-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## muscogee-ga-columbus-energov

- Source: Columbus Consolidated Government EnerGov Civic Access (energov), endpoint `https://columbusga-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 muscogee-ga/permit/muscogee-ga-columbus-energov.js`
- Prepare: prepared, 3/3 permits saved, 18 requests; last list window 2026-12-17 to 2026-12-17: 22 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-12-26-9049: linked to parcel 170 003 001 (source parcel number)
  - PLMB-12-26-8958: linked to parcel 182 002 052 (source parcel number)
  - SAHVAC-12-26-9020: linked to parcel 081 011 022 (source parcel number)
- Fixture: `fixtures/muscogee-ga-columbus-energov/`
