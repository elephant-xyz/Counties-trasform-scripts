# brazos-tx permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## brazos-tx-college-station-permits-issued

- Source: City of College Station building permits issued (weekly) (files), portal `https://www.cstx.gov/your-government/departments/planning-development-services-department/building-permits-issued/`
- Result: recorded: The source publishes report files (one file lists many permits). Not scripted or transformed, as P1 and P2 did for every report-file source: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit, so no property-level Seed can cite it. College Station: weekly file of the previous week's permits plus past years.
