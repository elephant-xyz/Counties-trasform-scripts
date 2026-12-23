# richland-sc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## richland-sc-columbia-energov

- Source: City of Columbia SC Access Portal (Tyler EnerGov CSS) (energov), endpoint `https://cityofcolumbiasc-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 richland-sc/permit/richland-sc-columbia-energov.js`
- Prepare: prepared, 3/3 saved, 11 requests; last list window 2026-12-09 to 2026-12-09: 27 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - CE-2026-0486: unlinked: the permit names no parcel number (address 7600 Richard UNIT B, COLUMBIA, SC 29209)
  - RB-2026-1712: unlinked: the permit names no parcel number (address 333 Old Slater Dr, COLUMBIA, SC 29209)
  - ZSTR-2026-0297: unlinked: the permit names no parcel number (address 821 Pembroke Ave, COLUMBIA, SC 29205)
- Link: No county parcel script (richland-sc/county.js) exists on any county-scripts branch, so the county's parcel id format and parcel layer are not known here; no address lookup is configured and permits without a parcel number stay unlinked.
- Fixture: `fixtures/richland-sc-columbia-energov/`
