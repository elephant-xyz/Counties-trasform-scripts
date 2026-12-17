# carver-mn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## carver-mn-chaska-smartgov

- Source: City of Chaska SmartGov Community (smartgov), endpoint `https://ci-chaska-mn.smartgovcommunity.com`
- Script: `elephant-xyz/county-scripts#101 carver-mn/permit/carver-mn-chaska-smartgov.js`
- Prepare: fetch_failed, 0/3 permits saved, 5 requests; last list window seed-driven: 4 seed rows
- Result: recorded, not transformed. Blocked by robots.txt: ci-chaska-mn.smartgovcommunity.com for User-agent * says "Disallow: /Parcels/" (the script POSTs /Parcels/ParcelHome/ParcelSelected and reads /Parcels/ParcelDetail). Seeds were built (MnGeo open parcels, Chaska, year_built >= 2024) but no parcel page was requested.
