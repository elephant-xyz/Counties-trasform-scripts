# salt-lake-ut permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## salt-lake-ut-west-jordan-monthly-reports

- Source: City of West Jordan Monthly Building Permit Reports (files), endpoint `https://www.westjordan.utah.gov/building`
- Script: `elephant-xyz/county-scripts#100 salt-lake-ut/permit/salt-lake-ut-west-jordan-monthly-reports.js`
- Prepare: no_rows, 0/3 permits saved, 7 requests; last list window 2025-12-17 to 2026-12-17: 0 rows
- Result: recorded, not transformed. No monthly report in the last year (dataset from 2024-10-01). No rows.
