# st-tammany-la permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## st-tammany-la-parish-weekly-issued-pdfs

- Source: St. Tammany Parish Permits Issued (files), endpoint `https://www.stpgov.org/departments/permits_and_inspections/`
- Script: `elephant-xyz/county-scripts#107 st-tammany-la/permit/st-tammany-la-parish-weekly-issued-pdfs.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. The report listing page answered HTTP 503 (twice). Not tested further.

## st-tammany-la-slidell-energov

- Source: Slidell Self Service (EnerGov) (energov), endpoint `https://cityofslidellla-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 st-tammany-la/permit/st-tammany-la-slidell-energov.js`
- Prepare: prepared, 3/3 permits saved, 17 requests; last list window 2025-12-17 to 2026-12-17: 3 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - LNDCLR2026-0001: linked to parcel 89922 (source parcel number)
  - LNDCLR2026-0002: linked to parcel 81463 (source parcel number)
  - WALK-THRU2025-0005: linked to parcel 87613 (source parcel number)
- Fixture: `fixtures/st-tammany-la-slidell-energov/`
