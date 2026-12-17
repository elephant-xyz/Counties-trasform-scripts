# lexington-sc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## lexington-sc-west-columbia-energov

- Source: City of West Columbia EnerGov Customer Self-Service (energov), endpoint `https://westcolumbiasc-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 lexington-sc/permit/lexington-sc-west-columbia-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-03 to 2026-12-09: 3 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDC26-1439: linked to parcel 005742-01-014 (source parcel number)
  - BLDC26-1499: linked to parcel 004657-11-003 (source parcel number)
  - BLDC26-1515: linked to parcel 004632-07-001 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/lexington-sc-west-columbia-energov/`
