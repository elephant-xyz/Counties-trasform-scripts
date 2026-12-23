# butler-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## butler-oh-county-monthly-reports

- Source: Butler County Building Monthly Reports (files), endpoint `https://www.bcohio.gov/board_of_commissioners/commissioner_departments/development/building_monthly_reports.php`
- Script: `elephant-xyz/county-scripts#107 butler-oh/permit/butler-oh-county-monthly-reports.js`
- Prepare: fetch_failed, 0/3 permits saved, 7 requests; last list window 2026-09-17 to 2026-12-17: 3 rows
- Result: recorded, not transformed. The listing named the 3 newest XLSX reports but every report download failed (fetch failed) on two attempts.
