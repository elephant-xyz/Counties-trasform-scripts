# kendall-il permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## kendall-il-oswego-energov

- Source: Village of Oswego EnerGov self service (energov), endpoint `https://oswegoil-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 kendall-il/permit/kendall-il-oswego-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-002579-2026: linked to parcel 03-10-478-009 (source parcel number)
  - BLDR-002611-2026: linked to parcel 03-09-206-006 (source parcel number)
  - BLDR-002613-2026: linked to parcel 03-16-434-007 (source parcel number)
- Parcel id format: linked ids match county.js pin /^[0-9-]{13,15}$/ (port/county-lane-3-2)
- Fixture: `fixtures/kendall-il-oswego-energov/`
