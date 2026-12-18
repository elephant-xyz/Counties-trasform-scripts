# hall-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## hall-ga-flowery-branch-energov

- Source: City of Flowery Branch EnerGov Self-Service (energov), endpoint `https://cityofflowerybranchga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 hall-ga/permit/hall-ga-flowery-branch-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 6 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1042: linked to parcel 08118 003002 (source parcel number)
  - 1044: linked to parcel 08118 003002 (source parcel number)
  - PLMR-000567-2026: linked to parcel 15047 001138 (source parcel number)
- Fixture: `fixtures/hall-ga-flowery-branch-energov/`

## hall-ga-flowery-branch-monthly-permits

- Source: City of Flowery Branch Monthly Permit Listings (files), endpoint `https://www.flowerybranchga.org/departments/community_development/monthly_permit_statistics.php`
- Script: `elephant-xyz/county-scripts#100 hall-ga/permit/hall-ga-flowery-branch-monthly-permits.js`
- Prepare: no_rows, 0/3 permits saved, 4 requests; last list window 2025-12-17 to 2026-12-17: 0 rows
- Result: recorded, not transformed. No report in the last year on retry (the first attempt failed to connect). No rows.
