# fort-bend-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## fort-bend-tx-sugar-land-energov

- Source: City of Sugar Land Citizen Self Service (energov), endpoint `https://energovweb.sugarlandtx.gov/EnerGov_prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 fort-bend-tx/permit/fort-bend-tx-sugar-land-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-09 to 2026-12-09: 27 rows
- Result: linked_noncounty_id: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-2026-01556: linked to parcel 0016-00-000-0112-907 (source parcel number)
  - PFEP-003743-2026: linked to parcel 0032-00-000-0282-907 (source parcel number)
  - PLMB-2026-01762: linked to parcel 0015-00-000-1633-907 (source parcel number)
- Parcel id format: linked ids 0016-00-000-0112-907, 0032-00-000-0282-907, 0015-00-000-1633-907 do NOT match county.js QUICKREFID /^[0-9A-Z]{6,9}$/ (port/county-lane-3-1): the Seed will not join the county group until the id is mapped
- Fixture: `fixtures/fort-bend-tx-sugar-land-energov/`
