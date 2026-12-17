# person-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## person-nc-county-energov

- Source: Person County Citizen Self Service (Tyler EnerGov) (energov), endpoint `https://personcountync-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 person-nc/permit/person-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 4 rows
- Result: linked_noncounty_id: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-000476-2026: linked to parcel 119 9 (source parcel number)
  - BLDR-000490-2026: linked to parcel A65 70 (source parcel number)
  - OSWP-000894-2026: linked to parcel A71 297 (source parcel number)
- Parcel id format: linked ids 119 9, A65 70, A71 297 do NOT match county.js parno /^[0-9.-]{15,22}$/ (port/county-lane-3-2): the Seed will not join the county group until the id is mapped
- Fixture: `fixtures/person-nc-county-energov/`
