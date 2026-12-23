# hamilton-tn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## hamilton-tn-chattanooga-permits-contractor-arcgis

- Source: Chattanooga Permits - Permitted to Contractor (feature layer) (arcgis), endpoint `https://services2.arcgis.com/OIAIimblRxPs0xxc/arcgis/rest/services/Permits_Permitted_to_Contractor/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 hamilton-tn/permit/hamilton-tn-chattanooga-permits-contractor-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 240 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-2369: unlinked: the permit names no parcel number (address 2412 HICKORY VALLEY RD, CHATTANOOGA, TN 37421)
  - E-26-2371: unlinked: the permit names no parcel number (address 1422 AVA WAY, CHATTANOOGA, TN 37421)
  - E-26-2373: unlinked: the permit names no parcel number (address 5523 BRAINERD RD 151, CHATTANOOGA, TN 37411)
- Fixture: `fixtures/hamilton-tn-chattanooga-permits-contractor-arcgis/`
