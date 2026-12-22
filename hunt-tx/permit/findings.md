# hunt-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## hunt-tx-greenville-energov

- Source: City of Greenville TX EnerGov Self Service (energov), endpoint `https://cityofgreenvilletx-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 hunt-tx/permit/hunt-tx-greenville-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-03 to 2026-12-09: 10 rows
- Result: passed_partial: 2/3 permits validated (final 2026-12-17, see #958; P2 run below was 1/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - IRRIG-26-0127: unlinked: the permit names no parcel number (address 130 TETON ST, GREENVILLE, TX 75402)
  - RES-26-0371: linked to parcel 71485 (source parcel number)
  - RES-26-0374: unlinked: the permit names no parcel number (address 7210 HACKBERRY DR, GREENVILLE, TX 75402)
- Link: The county parcel layer county-scripts hunt-tx/county.js reads (HuntCADWebService, idField prop_id) has no single site-address field (situs_num, situs_street, situs_street_sufix are separate), so the exact-address lookup cannot run; permits without a parcel number stay unlinked.
- Parcel id format: linked ids match county.js prop_id /^[0-9]{1,12}$/ (port/county-rest-1)
- Fixture: `fixtures/hunt-tx-greenville-energov/`
