# jefferson-ky permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## jefferson-ky-louisville-active-construction-permits

- Source: Louisville Metro Active Construction Permits (arcgis), endpoint `https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services/active_construction_permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#97 jefferson-ky/permit/jefferson-ky-louisville-active-construction-permits.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 213 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - COM-ELC-26-02358: unlinked: the permit names no parcel number (address 1026 CLARKS LN, LOUISVILLE, KY 40217)
  - RES-ELC-26-07631: unlinked: the permit names no parcel number (address 10804 WOODTWIST CT, LOUISVILLE, KY 40291)
  - RES-ELC-26-07632: unlinked: the permit names no parcel number (address 3504 GRANTSWOOD CT, LOUISVILLE, KY 40213)
- Fixture: `fixtures/jefferson-ky-louisville-active-construction-permits/`

## jefferson-ky-louisville-active-permits-legacy

- Source: Louisville Metro Active Permits (legacy) (arcgis), endpoint `https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services/Louisville_Metro_KY_Active_Permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#97 jefferson-ky/permit/jefferson-ky-louisville-active-permits-legacy.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2019-02-04 to 2019-02-10: 469 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BL1088146: unlinked: the permit names no parcel number (address 6800 BECKINGHAM BLVD, LOUISVILLE, KY 40299)
  - EL1089183: unlinked: the permit names no parcel number (address 7418 ROUTT RD, LOUISVILLE, KY 40299)
  - EL1089186: unlinked: the permit names no parcel number (address 14503 MCKINLEY RIDGE DR, LOUISVILLE, KY 40245)
- Fixture: `fixtures/jefferson-ky-louisville-active-permits-legacy/`

## jefferson-ky-louisville-all-permits-historical

- Source: Louisville Metro All Permits (Historical) (arcgis), endpoint `https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services/Louisville_Metro_KY_All_Permits_(Historical)/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#97 jefferson-ky/permit/jefferson-ky-louisville-all-permits-historical.js`
- Prepare: prepared, 3/3 permits saved, 5 requests; last list window 2019-06-14 to 2019-06-14: 26 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BL1092522: unlinked: the permit names no parcel number (address 3905 TAYLORSVILLE RD, LOUISVILLE, KY 40220)
  - BL1097840: unlinked: the permit names no parcel number (address 10923 PHEASANT HILL CIR, LOUISVILLE, KY 40229)
  - BL1098169: unlinked: the permit names no parcel number (address 4205 CANE RUN RD, LOUISVILLE, KY 40216)
- Fixture: `fixtures/jefferson-ky-louisville-all-permits-historical/`
