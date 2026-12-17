# okaloosa-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## okaloosa-fl-county-energov

- Source: Okaloosa County FL EnerGov Customer Self Service (energov), endpoint `https://energovweb.myokaloosa.com/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 okaloosa-fl/permit/okaloosa-fl-county-energov.js`
- Prepare: prepared, 3/3 saved, 46 requests; last list window 2026-12-09 to 2026-12-09: 59 rows
- Result: linked_noncounty_id: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-1226-7760: linked to parcel 34-1S-24-0597-000B-0300 (source parcel number)
  - ELER-1226-3912: linked to parcel 28-3N-23-0000-0015-0130 (source parcel number)
  - GAS-1226-1132: linked to parcel 11-1S-22-1001-0000-0120 (source parcel number)
- Parcel id format: linked ids 34-1S-24-0597-000B-0300, 28-3N-23-0000-0015-0130, 11-1S-22-1001-0000-0120 do NOT match county.js PARCEL_ID /^[0-9A-Z]{18}$/ (oracle/lane5-county-source-ventura-ca): the Seed will not join the county group until the id is mapped
- Fixture: `fixtures/okaloosa-fl-county-energov/`
