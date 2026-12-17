# chambers-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## chambers-tx-baytown-energov

- Source: City of Baytown EnerGov Citizen Self Service (energov), endpoint `https://css.baytown.org/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 chambers-tx/permit/chambers-tx-baytown-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: linked_noncounty_id: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BE26121398: linked to parcel 1393860040001 (source parcel number)
  - BM26120391: linked to parcel 19274 (source parcel number)
  - BM26120392: linked to parcel 0402210000541 (source parcel number)
- Parcel id format: linked ids 1393860040001, 19274, 0402210000541 do NOT match county.js ChambersCADWeb.DBO.Accounts.Account /^[0-9-]{24,26}$/ (port/county-lane-3-6): the Seed will not join the county group until the id is mapped
- Fixture: `fixtures/chambers-tx-baytown-energov/`
