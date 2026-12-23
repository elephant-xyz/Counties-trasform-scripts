# fairfax-va permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## fairfax-va-county-plus-accela

- Source: Fairfax County PLUS Accela Citizen Access (accela), endpoint `https://plus.fairfaxcounty.gov/CitizenAccess`
- Script: `elephant-xyz/county-scripts#100 fairfax-va/permit/fairfax-va-county-plus-accela.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. Accela answered with a human check (CAPTCHA). Not bypassed: blocked.

## fairfax-va-county-plus-arcgis

- Source: Fairfax County Building Records PLUS (ArcGIS) (arcgis), endpoint `https://services1.arcgis.com/ioennV6PpG5Xodq0/ArcGIS/rest/services/Building_Records_PLUS/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#100 fairfax-va/permit/fairfax-va-county-plus-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 40 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ALTC-2026-02266: linked to parcel 0623 13 0013 (source parcel number)
  - ALTC-2026-02332: linked to parcel 0391 23 B1 (source parcel number)
  - ALTR-2026-06484: linked to parcel 0184 03 0007 (source parcel number)
- Fixture: `fixtures/fairfax-va-county-plus-arcgis/`
