# washington-or permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## washington-or-county-accela

- Source: Washington County Public Permitting and Services Portal (accela), endpoint `https://permits.washingtoncountyor.gov/CitizenAccess`
- Script: `elephant-xyz/county-scripts#107 washington-or/permit/washington-or-county-accela.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. Accela answered with a human check (CAPTCHA). Not bypassed: blocked.
