# hoke-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## hoke-nc-county-permit-reports

- Source: Hoke County building permit reports (files), endpoint `https://hokecounty.net/459/Building-Permit-Reports`
- Script: `elephant-xyz/county-scripts#104 hoke-nc/permit/hoke-nc-county-permit-reports.js`
- Prepare: partial, 1/3 saved, 11 requests; last list window 2025-12-10 to 2026-12-09: 23 rows
- Result: recorded. The source publishes report files (one file lists many permits). No handler was built: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit, so no property-level Seed can cite it. Prepare: Report downloads answered HTTP 302 (CivicPlus DocumentCenter redirect; the script treats it as transient); 1 of 3 saved.
