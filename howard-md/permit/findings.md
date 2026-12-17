# howard-md permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## howard-md-county-accela

- Source: Howard County Accela Citizen Access (accela), endpoint `https://dilp.howardcountymd.gov/CitizenAccess`
- Script: `elephant-xyz/county-scripts#100 howard-md/permit/howard-md-county-accela.js`
- Prepare: refused_budget, 0/3 permits saved, 17 requests; last list window 2026-12-17 to 2026-12-17: 0 rows
- Result: recorded, not transformed. A one-day list window needed more than the 14 list requests the test allows; not tested further.
