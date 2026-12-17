# nueces-tx permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## nueces-tx-corpus-christi-permit-reports

- Source: City of Corpus Christi monthly permit history reports (files), portal `https://www.corpuschristitx.gov/department-directory/development-services/reports/monthly-permit-history-reports/`
- Result: recorded: The source publishes report files (one file lists many permits). Not scripted or transformed, as P1 and P2 did for every report-file source: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit, so no property-level Seed can cite it. Corpus Christi: monthly permit report PDFs.

## nueces-tx-corpus-christi-rhythm

- Source: City of Corpus Christi Dynamic Portal (Infor Rhythm) (custom), portal `https://corpuschristi-prd.rhythmlabs.infor.com/`
- Result: recorded: Recorded (blocked by rule): Infor Rhythm for Civics is a JavaScript app (Liferay) whose home page holds no permit data; its bundle (CivicsCommon.js) gets data only after an anonymous sign-in call (/delegate/civics-api/api/anonymous/auth) that issues a session. Rule: never use a login or token flow; on gaps the stricter outcome. Not called (3 requests: robots, home, bundle).
