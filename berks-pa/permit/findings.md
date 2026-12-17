# berks-pa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## berks-pa-reading-energov

- Source: Reading Self-Serve (Tyler EnerGov) (energov), endpoint `https://readingpa-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 berks-pa/permit/berks-pa-reading-energov.js`
- Prepare: prepared, 3/3 permits saved, 13 requests; last list window 2026-11-17 to 2026-12-17: 14 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - DUMP2612-0153: linked to parcel 14530726693893 (source parcel number)
  - DUMP2612-0155: linked to parcel 13531745067160 (source parcel number)
  - LZONE-000066-2026: unlinked: the permit names no parcel number (address 320 N 9TH ST, READING, PA 19601)
- Fixture: `fixtures/berks-pa-reading-energov/`
