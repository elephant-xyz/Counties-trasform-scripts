# lehigh-pa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## lehigh-pa-bethlehem-permits-issued

- Source: City of Bethlehem Permits Issued (files), endpoint `https://www.bethlehem-pa.gov/community-economic-development/code-enforcement/permits-issued/`
- Script: `elephant-xyz/county-scripts#107 lehigh-pa/permit/lehigh-pa-bethlehem-permits-issued.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2025-12-17 to 2026-12-17: 39 rows
- Result: recorded, not transformed. The source publishes report files (one file lists many permits). The 3 newest reports were downloaded, but no handler was built: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit.
