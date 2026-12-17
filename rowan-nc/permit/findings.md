# rowan-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## rowan-nc-county-energov

- Source: Rowan County EnerGov Citizen Self Service (energov), endpoint `https://energovweb.rowancountync.gov/EnerGov_Prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 rowan-nc/permit/rowan-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 13 requests; last list window 2026-12-09 to 2026-12-09: 25 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-12-26-144774: linked to parcel 507 027 (source parcel number)
  - ELEC-12-26-144776: linked to parcel 325B180 (source parcel number)
  - MECH-12-26-144751: linked to parcel 060 196 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9A-Za-z -]{3,17}$/ (port/county-lane-3-1)
- Fixture: `fixtures/rowan-nc-county-energov/`

## rowan-nc-salisbury-energov

- Source: City of Salisbury EnerGov Citizen Self Service (energov), endpoint `https://eplweb.salisburync.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 rowan-nc/permit/rowan-nc-salisbury-energov.js`
- Prepare: prepared, 3/3 saved, 9 requests; last list window 2026-12-09 to 2026-12-09: 11 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - COA2026-12-00510: linked to parcel 010 086 (source parcel number)
  - COA2026-12-00511: linked to parcel 010 083 (source parcel number)
  - ZPR2025-10-01075: linked to parcel 024 240 (source parcel number)
- Parcel id format: linked ids match county.js parno /^[0-9A-Za-z -]{3,17}$/ (port/county-lane-3-1)
- Fixture: `fixtures/rowan-nc-salisbury-energov/`
