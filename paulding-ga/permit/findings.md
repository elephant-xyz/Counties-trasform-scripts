# paulding-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## paulding-ga-dallas-energov

- Source: City of Dallas GA EnerGov Customer Self Service (energov), endpoint `https://dallasga-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 paulding-ga/permit/paulding-ga-dallas-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 3 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - CO-004406-2026: linked to parcel 135.2.1.076.0000 (source parcel number)
  - CO-004411-2026: linked to parcel 149.4.1.027.0000 (source parcel number)
  - PLMR-004405-2026: linked to parcel 135.2.2.011.0000 (source parcel number)
- Fixture: `fixtures/paulding-ga-dallas-energov/`
