# yuba-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## yuba-ca-county-energov

- Source: Yuba County Self Service (Tyler EnerGov) (energov), endpoint `https://yubacountyca-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 yuba-ca/permit/yuba-ca-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-03 to 2026-12-09: 25 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDA26-0324: linked to parcel 040350011000 (source parcel number)
  - ELER26-0318: linked to parcel 013640008000 (source parcel number)
  - SOLR26-0425: linked to parcel 019823001000 (source parcel number)
- Parcel id format: linked ids match county.js APN /^[0-9]{9,12}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/yuba-ca-county-energov/`
