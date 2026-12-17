# brunswick-nc permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## brunswick-nc-county-bcms

- Source: Brunswick County Public Permit Portal (BCMS) (custom), portal `http://apps.brunsco.net/bcms/dashboard/#/permitSearch`
- Result: recorded: Recorded: apps.brunsco.net/bcms is the county's AngularJS staff app (BCMS: payments, refunds, inspections). Its production config (bcms/components/config/config.js, read 2026-12-17) sends every data call to intranet hosts (https://apps.brunswick.int/api/BCMS_API/api/, lfapp.brunswick.int, bc-sql.brunswick.int) and sets withCredentials; no public permit API answers from the public host. Not scriptable without the internal API (5 requests: robots 404, dashboard page, two config files).
