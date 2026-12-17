# carver-mn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## carver-mn-chaska-smartgov

- Source: City of Chaska SmartGov Community (smartgov), endpoint `https://ci-chaska-mn.smartgovcommunity.com`
- Script: `elephant-xyz/county-scripts#101 carver-mn/permit/carver-mn-chaska-smartgov.js`
- Prepare: error, 0/3 permits saved, 0 requests; last list window no list window answered
- Result: recorded, not transformed. Seed-driven script: list() throws by design (per-parcel portal; rows come from the county parcel seed). Not tested in this lane.
