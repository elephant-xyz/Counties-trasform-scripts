# providence-ri permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## providence-ri-providence-socrata

- Source: City of Providence Inspections and Standards Permits 2009-2018 (open data archive) (socrata), endpoint `https://data.providenceri.gov/resource/ufmm-rbej.json`
- Script: `elephant-xyz/county-scripts#102 providence-ri/permit/providence-ri-providence-socrata.js`
- Prepare: no_rows, 0/3 saved, 5 requests; last list window 2025-12-10 to 2026-12-09: 0 rows
- Result: recorded. No permit issued in the year to 2026-12-09 (windows of 1, 7, 30 and 365 days). No rows.
