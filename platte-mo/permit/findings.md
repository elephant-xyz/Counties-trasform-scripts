# platte-mo permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## platte-mo-parkville-civicgov

- Source: City of Parkville Public Records Search (civicgov), endpoint `https://www.civicgov4.com/mo_parkville/portal/index.php`
- Script: `elephant-xyz/county-scripts#97 platte-mo/permit/platte-mo-parkville-civicgov.js`
- Prepare: error, 0/3 permits saved, 0 requests; last list window no list window answered
- Result: recorded, not transformed. Seed-driven script: list() throws by design (permits are read per parcel from the county parcel seed). Not tested in this lane: it needs a Parkville parcel seed row.
