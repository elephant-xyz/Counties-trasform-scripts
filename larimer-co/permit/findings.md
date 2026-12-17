# larimer-co permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## larimer-co-fort-collins-accela

- Source: City of Fort Collins Citizen Portal (Accela) (accela), endpoint `https://accela-aca.fcgov.com/CitizenAccess`
- Script: `elephant-xyz/county-scripts#107 larimer-co/permit/larimer-co-fort-collins-accela.js`
- Prepare: refused_budget, 0/3 permits saved, 18 requests; last list window 2026-12-17 to 2026-12-17: 0 rows
- Result: recorded, not transformed. A one-day list window needed more than the 14 list requests the test allows; not tested further.

## larimer-co-larimer-county-energov

- Source: Larimer County Community Development Customer Self Service (energov), endpoint `https://onlineportal.larimer.org/EnerGov_Prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 larimer-co/permit/larimer-co-larimer-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 54 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-ENER0106: linked to parcel 9531213002 (source parcel number)
  - 26-MISC3272: linked to parcel 1436305015 (source parcel number)
  - 26-MISC3274: linked to parcel 9834000009 (source parcel number)
- Fixture: `fixtures/larimer-co-larimer-county-energov/`
