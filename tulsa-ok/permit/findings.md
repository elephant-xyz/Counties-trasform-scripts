# tulsa-ok permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## tulsa-ok-broken-arrow-energov

- Source: City of Broken Arrow Citizen Self Service (EnerGov) (energov), endpoint `https://selfservice.brokenarrowok.gov/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 tulsa-ok/permit/tulsa-ok-broken-arrow-energov.js`
- Prepare: prepared, 3/3 permits saved, 13 requests; last list window 2026-12-11 to 2026-12-17: 101 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PLMR-046280-2026: linked to parcel 83908840815710 (source parcel number)
  - PLMR-046348-2026: linked to parcel 81760842332060 (source parcel number)
  - PLMR-046357-2026: linked to parcel 83565841734940 (source parcel number)
- Fixture: `fixtures/tulsa-ok-broken-arrow-energov/`

## tulsa-ok-tulsa-energov

- Source: City of Tulsa Permitting and Licensing Self Service (EnerGov) (energov), endpoint `https://tulsaok-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 tulsa-ok/permit/tulsa-ok-tulsa-energov.js`
- Prepare: prepared, 3/3 permits saved, 9 requests; last list window 2026-12-17 to 2026-12-17: 3 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PAVC-267105-2026: unlinked: the permit names no parcel number (address 10001 E 44th PL S, OK)
  - PAVC-267106-2026: linked to parcel 29775022606170 (source parcel number)
  - PAVC-267107-2026: linked to parcel 03325920100055 (source parcel number)
- Fixture: `fixtures/tulsa-ok-tulsa-energov/`
