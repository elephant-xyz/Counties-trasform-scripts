# pickens-sc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## pickens-sc-county-energov

- Source: Pickens County Self Service (Tyler EnerGov) (energov), endpoint `https://energovweb.pickenscountysc.us/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 pickens-sc/permit/pickens-sc-county-energov.js`
- Prepare: prepared, 3/3 saved, 14 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELR-26-0448: linked to parcel 4055-09-27-3243 (source parcel number)
  - ELR-26-0453: linked to parcel 4048-08-78-8767 (source parcel number)
  - MR-26-0140: linked to parcel 4197-00-82-3670 (source parcel number)
- Parcel id format: linked ids match county.js PIN /^[0-9-]{15}$/ (port/county-lane-4-6)
- Fixture: `fixtures/pickens-sc-county-energov/`
