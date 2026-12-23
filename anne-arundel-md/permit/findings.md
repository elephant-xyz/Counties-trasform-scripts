# anne-arundel-md permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## anne-arundel-md-annapolis-energov

- Source: City of Annapolis EnerGov Self-Service (energov), endpoint `https://selfserve.annapolis.gov/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 anne-arundel-md/permit/anne-arundel-md-annapolis-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 57 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELECR-2026-0527: linked to parcel 020636090028598 (source parcel number)
  - FIREA-2026-00041: linked to parcel 020600007267400 (source parcel number)
  - ROW-2026-00341: linked to parcel 020600090005015 (source parcel number)
- Fixture: `fixtures/anne-arundel-md-annapolis-energov/`
