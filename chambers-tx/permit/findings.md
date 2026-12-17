# chambers-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## chambers-tx-baytown-energov

- Source: City of Baytown EnerGov Citizen Self Service (energov), endpoint `https://css.baytown.org/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 chambers-tx/permit/chambers-tx-baytown-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BE26121398: unlinked: source parcel 1393860040001 is not in the county format /^[0-9-]{24,26}$/ (address 3023 SPECKLEBELLY DR, BAYTOWN, TX 77521); source parcel 1393860040001 is not in the county format /^[0-9-]{24,26}$/
  - BM26120391: unlinked: source parcel 19274 is not in the county format /^[0-9-]{24,26}$/ (address 9614 PINEHURST DR, BAYTOWN, TX 77521); source parcel 19274 is not in the county format /^[0-9-]{24,26}$/
  - BM26120392: unlinked: source parcel 0402210000541 is not in the county format /^[0-9-]{24,26}$/ (address 6231 WATERLILY HAVEN WY, BAYTOWN, TX 77521); source parcel 0402210000541 is not in the county format /^[0-9-]{24,26}$/
- Link: The Chambers CAD layer county.js reads has no single site-address field (Prop_Street_Number, Prop_Street, ... are separate), so no exact-address lookup.
- Fixture: `fixtures/chambers-tx-baytown-energov/`
