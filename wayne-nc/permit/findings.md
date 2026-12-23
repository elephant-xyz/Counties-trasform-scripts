# wayne-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## wayne-nc-county-energov

- Source: Wayne County EnerGov Citizen Self Service (energov), endpoint `https://energovweb.waynegov.com/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 wayne-nc/permit/wayne-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 23 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - EH-EXIST-2612-00548: linked to parcel 2557746868 (source parcel number)
  - IN-BLDRES-2611-02845: linked to parcel 2664946828 (source parcel number)
  - IN-ELECRES-2612-06491: linked to parcel 3631082582 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9]{10,12}$/ (port/county-lane-3-1)
- Fixture: `fixtures/wayne-nc-county-energov/`
