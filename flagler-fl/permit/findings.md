# flagler-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## flagler-fl-palm-coast-connect

- Source: City of Palm Coast building permit search (Palm Coast Connect) (palm-coast-connect), endpoint `https://www.palmcoast.gov/building/details`
- Script: `elephant-xyz/county-scripts#108 flagler-fl/permit/flagler-fl-palm-coast-connect.js`
- Prepare: prepared, 3/3 saved, 6 requests; last list window 2026-12-09 to 2026-12-09: 48 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2026120329: linked to parcel 16-11-31-1260-00000-0140 (source parcel number)
  - 2026120330: linked to parcel 07-11-31-7063-00110-0080 (source parcel number)
  - 2026120331: linked to parcel 07-11-31-7063-00030-0210 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/flagler-fl-palm-coast-connect/`
