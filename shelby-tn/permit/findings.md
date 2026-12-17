# shelby-tn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## shelby-tn-memphis-dpd-permits-arcgis

- Source: Memphis DPD Building Permits (Memphis Data Hub) (arcgis), endpoint `https://services2.arcgis.com/saWmpKJIUAjyyNVc/arcgis/rest/services/DPD_Building_Permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 shelby-tn/permit/shelby-tn-memphis-dpd-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 192 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - COO-26-001000: unlinked: the permit names no parcel number (address 7515 CORPORATE CENTER DR, GERMANTOWN, TN 38138)
  - COO-26-001049: unlinked: the permit names no parcel number (address 545 S MAIN ST, MEMPHIS, TN 38103)
  - RES-ACC-26-000785: unlinked: the permit names no parcel number (address 2250 DUNTREATH RD, GERMANTOWN, TN 38139)
- Fixture: `fixtures/shelby-tn-memphis-dpd-permits-arcgis/`
