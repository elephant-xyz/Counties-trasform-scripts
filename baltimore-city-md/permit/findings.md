# baltimore-city-md permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## baltimore-city-md-dhcd-arcgis

- Source: Baltimore City Building Permits (ArcGIS) (arcgis), endpoint `https://baltegis.baltimorecity.gov/mapping/rest/services/Housing/DHCD_Open_Baltimore_Datasets/FeatureServer/3/query`
- Script: `elephant-xyz/county-scripts#100 baltimore-city-md/permit/baltimore-city-md-dhcd-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 352 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BCCM-25-004158: linked to parcel 0633 008 (source parcel number)
  - BCCM-26-002460: linked to parcel 0630 025 (source parcel number)
  - BRCM-26-025085: linked to parcel 4164A042 (source parcel number)
- Fixture: `fixtures/baltimore-city-md-dhcd-arcgis/`
