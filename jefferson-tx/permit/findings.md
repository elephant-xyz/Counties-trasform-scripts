# jefferson-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## jefferson-tx-port-arthur-energov

- Source: City of Port Arthur EnerGov Citizen Self Service (energov), endpoint `https://portarthurtx-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 jefferson-tx/permit/jefferson-tx-port-arthur-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 9 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 25-00006-BLDR: unlinked: the permit names no parcel number (address 5930 TEXAS AVE, PORT ARTHUR, TX 77640)
  - 26-01627-BLDR: linked to parcel 000026829 (source parcel number)
  - CO-000503-2026: linked to parcel 000004612 (source parcel number)
- Link: No county parcel script (jefferson-tx/county.js) exists on any county-scripts branch, so the county's parcel id format and parcel layer are not known here; no address lookup is configured and permits without a parcel number stay unlinked.
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/jefferson-tx-port-arthur-energov/`
