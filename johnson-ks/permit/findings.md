# johnson-ks permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## johnson-ks-overland-park-arcgis-permits

- Source: City of Overland Park Building Permits (arcgis), endpoint `https://maps.opkansas.org/mapping/rest/services/WHMN/MapServer/2/query`
- Script: `elephant-xyz/county-scripts#97 johnson-ks/permit/johnson-ks-overland-park-arcgis-permits.js`
- Prepare: refused_challenge, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. maps.opkansas.org answered the first list query with HTTP 403; the test host treats that as a bot check and stopped. Not retried.
