# citrus-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## citrus-fl-county-permitsearch

- Source: Citrus County Permit Search Portal (citrus-permitsearch), endpoint `https://apps.citrusbocc.com/permitsearch/detail.xhtml`
- Script: `elephant-xyz/county-scripts#108 citrus-fl/permit/citrus-fl-county-permitsearch.js`
- Prepare: prepared, 3/3 saved, 42 requests; last list window 2026-11-10 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLD202508050-02: linked to parcel 182013001A000A0133R (source parcel number)
  - BLD202508053-02: linked to parcel 182013001A000A0132R (source parcel number)
  - BLD202511639-02: linked to parcel 182013001A000A0134R (source parcel number)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9A-Z ]{17,26}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/citrus-fl-county-permitsearch/`
