# st-johns-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## st-johns-fl-county-wats

- Source: St. Johns County WATS Permit Search (wats), endpoint `https://webapp.sjcfl.us/WATSWebX/Permit/APermitEL.aspx`
- Script: `elephant-xyz/county-scripts#108 st-johns-fl/permit/st-johns-fl-county-wats.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 199 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 22607827: linked to parcel 016941-0090 (source parcel number)
  - 32605005: linked to parcel 010362-1990 (source parcel number)
  - 42612195: linked to parcel 249100-0160 (source parcel number)
- Fixture: `fixtures/st-johns-fl-county-wats/`
