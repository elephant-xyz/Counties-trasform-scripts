# philadelphia-pa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## philadelphia-pa-philadelphia-carto-permits

- Source: City of Philadelphia Permits (Carto) (carto), endpoint `https://phl.carto.com/api/v2/sql`
- Script: `elephant-xyz/county-scripts#107 philadelphia-pa/permit/philadelphia-pa-philadelphia-carto-permits.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 721 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - AP-2026-008058: linked to parcel 343064900 (source parcel number)
  - CP-2026-003484: linked to parcel 122237700 (source parcel number)
  - CP-2026-005666: linked to parcel 883059004 (source parcel number)
- Fixture: `fixtures/philadelphia-pa-philadelphia-carto-permits/`
