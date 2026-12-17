# hernando-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## hernando-fl-county-legacy

- Source: Hernando County Building Division legacy permit viewer (hernando-legacy), endpoint `https://pvweb.hernandopa-fl.us/`
- Script: `elephant-xyz/county-scripts#108 hernando-fl/permit/hernando-fl-county-legacy.js`
- Prepare: prepared, 3/3 saved, 14 requests; last list window no list window answered
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 140751: linked to parcel R22 222 19 1480 0100 0010 (source parcel number)
  - 23753: linked to parcel R23 122 21 0890 047B 0250 (source parcel number)
  - 24039: linked to parcel R23 122 21 0890 0630 0010 (source parcel number)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9A-Z ]{25}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/hernando-fl-county-legacy/`
