# hamilton-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## hamilton-oh-cincinnati-socrata

- Source: City of Cincinnati Building Permits (Socrata) (socrata), endpoint `https://data.cincinnati-oh.gov/resource/uhjb-xac9.json`
- Script: `elephant-xyz/county-scripts#107 hamilton-oh/permit/hamilton-oh-cincinnati-socrata.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 94 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2025P10074: linked to parcel 002800020011 (source parcel number)
  - 2026P04570: linked to parcel 018800130068 (source parcel number)
  - 2026P07271: linked to parcel 009400080022 (source parcel number)
- Fixture: `fixtures/hamilton-oh-cincinnati-socrata/`
