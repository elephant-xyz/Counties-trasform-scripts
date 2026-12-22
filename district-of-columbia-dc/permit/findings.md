# district-of-columbia-dc permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## district-of-columbia-dc-dob-arcgis

- Source: DC Building Permits (ArcGIS) (arcgis), endpoint `https://maps2.dcgis.dc.gov/dcgis/rest/services/FEEDS/DCRA/MapServer/12/query`
- Script: `elephant-xyz/county-scripts#100 district-of-columbia-dc/permit/district-of-columbia-dc-dob-arcgis.js`
- Prepare: refused_budget, 0/3 permits saved, 15 requests; last list window no list window answered
- Result: recorded, not transformed. A one-day list window needed more than the 14 list requests the test allows; not tested further.
