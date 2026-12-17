# yavapai-az permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## yavapai-az-prescott-permit-reports

- Source: City of Prescott Permit Reports (files), endpoint `https://prescott-az.gov/permit-center/historical-data/`
- Script: `elephant-xyz/county-scripts#107 yavapai-az/permit/yavapai-az-prescott-permit-reports.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. The report listing page answered HTTP 403. Not tested further.
