# jefferson-al permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## jefferson-al-bessemer-energov

- Source: City of Bessemer EnerGov Self-Service (energov), endpoint `https://cityofbessemeral-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 jefferson-al/permit/jefferson-al-bessemer-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 9 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDRES-261209-0376: linked to parcel 3800101015012000 (source parcel number)
  - BLDRES-261209-0377: linked to parcel 3800103009014000 (source parcel number)
  - BLDRES-261213-0381: unlinked: the permit names no parcel number (address 6053 white willow UNIT lot 22, BESSEMER, AL 35111)
- Fixture: `fixtures/jefferson-al-bessemer-energov/`

## jefferson-al-homewood-energov

- Source: City of Homewood EnerGov Civic Access (energov), endpoint `https://cityofhomewoodal-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 jefferson-al/permit/jefferson-al-homewood-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 49 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-2026-1498: linked to parcel 29-00-24-1-003-009.000 (source parcel number)
  - ELEC-2026-0926: linked to parcel 28-00-18-1-014-007.327 (source parcel number)
  - MECH-2026-0509: linked to parcel 28-00-07-3-018-001.000 (source parcel number)
- Fixture: `fixtures/jefferson-al-homewood-energov/`
