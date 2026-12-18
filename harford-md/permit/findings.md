# harford-md permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## harford-md-county-energov

- Source: Harford County ePermit Center (EnerGov) (energov), endpoint `https://epermitcenter.harfordcountymd.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 harford-md/permit/harford-md-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 16 requests; last list window 2026-12-11 to 2026-12-17: 268 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BR-H-010656-2026: linked to parcel 06025110 (source parcel number)
  - SWMENG-023191-2026: linked to parcel 01073958 (source parcel number)
  - UTL-023972-2026: linked to parcel 05001773 (source parcel number)
- Fixture: `fixtures/harford-md-county-energov/`
