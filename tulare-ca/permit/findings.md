# tulare-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## tulare-ca-county-energov

- Source: Tulare County RMA EnerGov Citizen Self Service (TCPermits) (energov), endpoint `https://palmscssprod.tularecounty.ca.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 tulare-ca/permit/tulare-ca-county-energov.js`
- Prepare: error, 0/3 saved, 2 requests; last list window no list window answered
- Result: recorded. The EnerGov host closed the connection (fetch failed) on two attempts. Not tested further.
