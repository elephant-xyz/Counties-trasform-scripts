# ellis-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## ellis-tx-waxahachie-energov

- Source: City of Waxahachie Citizen Self Service (energov), endpoint `https://waxahachietx-energovpub.tylerhost.net/Apps/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 ellis-tx/permit/ellis-tx-waxahachie-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-03 to 2026-12-09: 11 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - FOOD-004892-2026: linked to parcel 235014 (source parcel number)
  - FOOD-005488-2026: unlinked: the permit names no parcel number (address 2002 ENTERPRISE PKWY UNIT 110, WAXAHACHIE, TX 75165)
  - TFOOD-005487-2026: linked to parcel 215624 (source parcel number)
- Link: No county parcel script (ellis-tx/county.js) exists on any county-scripts branch, so the county's parcel id format and parcel layer are not known here; no address lookup is configured and permits without a parcel number stay unlinked.
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/ellis-tx-waxahachie-energov/`
