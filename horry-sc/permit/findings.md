# horry-sc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## horry-sc-county-energov

- Source: Horry County Citizen Self Service (Tyler EnerGov) (energov), endpoint `https://egweb.horrycounty.org/EnerGov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 horry-sc/permit/horry-sc-county-energov.js`
- Prepare: prepared, 3/3 saved, 13 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-11-26-228763: linked to parcel 46000000004 (source parcel number)
  - ELEC-11-26-228779: linked to parcel 46000000004 (source parcel number)
  - SWP-12-26-229322: linked to parcel 17704030002 (source parcel number)
- Parcel id format: linked ids match county.js PIN /^[0-9]{1,12}$/ (port/county-lane-4-2)
- Fixture: `fixtures/horry-sc-county-energov/`
