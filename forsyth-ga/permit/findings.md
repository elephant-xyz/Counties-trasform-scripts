# forsyth-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## forsyth-ga-county-energov

- Source: Forsyth County EnerGov Customer Self Service (energov), endpoint `https://css.forsythco.com/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 forsyth-ga/permit/forsyth-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 66 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDGRES-26-5108: linked to parcel 087 153 (source parcel number)
  - BLDGRES-26-5123: linked to parcel 136 240 (source parcel number)
  - BLDGRES-26-5127: linked to parcel 039 418 (source parcel number)
- Fixture: `fixtures/forsyth-ga-county-energov/`
