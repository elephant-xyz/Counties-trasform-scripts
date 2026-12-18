# ada-id permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## ada-id-boise-accela

- Source: Boise Permitting and Licensing (Accela Citizen Access) (accela), endpoint `https://permits.cityofboise.org/CitizenAccess`
- Script: `elephant-xyz/county-scripts#107 ada-id/permit/ada-id-boise-accela.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. Accela answered with a human check (CAPTCHA). Not bypassed: blocked.

## ada-id-boise-high-impact-permits-arcgis

- Source: Boise High Impact Building Permits (arcgis), endpoint `https://services1.arcgis.com/WHM6qC35aMtyAAlN/arcgis/rest/services/PDS_BuildingPermits_HighImpact/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 ada-id/permit/ada-id-boise-high-impact-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 3 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLD26-02995: linked to parcel S1607120701 (source parcel number)
  - BLD26-02996: linked to parcel S1607120701 (source parcel number)
  - BLD26-03613: linked to parcel R6905000375 (source parcel number)
- Fixture: `fixtures/ada-id-boise-high-impact-permits-arcgis/`
