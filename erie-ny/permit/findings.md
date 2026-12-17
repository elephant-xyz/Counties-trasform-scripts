# erie-ny permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## erie-ny-buffalo-socrata

- Source: City of Buffalo Permits (Open Data Buffalo) (socrata), endpoint `https://data.buffalony.gov/resource/9p2d-f3yt.json`
- Script: `elephant-xyz/county-scripts#102 erie-ny/permit/erie-ny-buffalo-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 53 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC26-9716550: linked to parcel 0786000002016000 (source parcel number)
  - ELEC26-9716560: linked to parcel 0785900004016000 (source parcel number)
  - ELEC26-9716563: linked to parcel 1332400002004000 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/erie-ny-buffalo-socrata/`
