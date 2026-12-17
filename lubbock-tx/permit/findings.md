# lubbock-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## lubbock-tx-lubbock-energov

- Source: City of Lubbock EnerGov Citizen Self Service (energov), endpoint `https://egovaccess.ci.lubbock.tx.us/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 lubbock-tx/permit/lubbock-tx-lubbock-energov.js`
- Prepare: prepared, 3/3 saved, 17 requests; last list window 2026-12-09 to 2026-12-09: 59 rows
- Result: linked_noncounty_id: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - MECH-224522-2026: linked to parcel 111419 (source parcel number)
  - PLUMB-240136-2026: linked to parcel 120078 (source parcel number)
  - PLUMB-240405-2026: linked to parcel 120109 (source parcel number)
- Parcel id format: linked ids 111419, 120078, 120109 do NOT match county.js PROP_ID /^[0-9A-Z]{7,9}$/ (port/county-lane-3-7): the Seed will not join the county group until the id is mapped
- Fixture: `fixtures/lubbock-tx-lubbock-energov/`
