# lake-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## lake-oh-county-monthly-permits

- Source: Lake County Building Inspection Monthly Permits (files), endpoint `https://www.lakecountyohio.gov/building-inspection/monthly-permits/`
- Script: `elephant-xyz/county-scripts#107 lake-oh/permit/lake-oh-county-monthly-permits.js`
- Prepare: prepared, 3/3 permits saved, 8 requests; last list window 2025-12-17 to 2026-12-17: 11 rows
- Result: recorded, not transformed. The source publishes report files (one file lists many permits). The 3 newest reports were downloaded, but no handler was built: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit.
