# lee-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## lee-fl-cape-coral-energov

- Source: City of Cape Coral EnerGov Citizen Self Service (energov), endpoint `https://energovweb.capecoral.gov/EnerGovProd/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 lee-fl/permit/lee-fl-cape-coral-energov.js`
- Prepare: prepared, 3/3 saved, 22 requests; last list window 2026-12-09 to 2026-12-09: 113 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BTRAC26-003186: linked to parcel 284423C4059200010 (source parcel number)
  - DSF26-000046: linked to parcel 194424C2007950110 (source parcel number)
  - SIP26-000146: linked to parcel 184524C2001120030 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/lee-fl-cape-coral-energov/`
