# denver-co permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## denver-co-denver-commercial-permits

- Source: Denver Commercial Construction Permits (Open Data) (arcgis), endpoint `https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_DEV_COMMERCIALCONSTPERMIT_P/FeatureServer/317/query`
- Script: `elephant-xyz/county-scripts#107 denver-co/permit/denver-co-denver-commercial-permits.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 26 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2026-COMMCON-0000485: linked to parcel 0231412030000 (source parcel number)
  - 2026-COMMCON-0001040: linked to parcel 0236100003000 (source parcel number)
  - 2026-COMMCON-0001242: linked to parcel 0115100025000 (source parcel number)
- Fixture: `fixtures/denver-co-denver-commercial-permits/`

## denver-co-denver-residential-permits

- Source: Denver Residential Construction Permits (Open Data) (arcgis), endpoint `https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_DEV_RESIDENTIALCONSTPERMIT_P/FeatureServer/316/query`
- Script: `elephant-xyz/county-scripts#107 denver-co/permit/denver-co-denver-residential-permits.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 32 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2026-RESCON-0002272: linked to parcel 0524217002000 (source parcel number)
  - 2026-RESCON-0002569: linked to parcel 0513515001000 (source parcel number)
  - 2026-RESCON-0002798: linked to parcel 0521218024000 (source parcel number)
- Fixture: `fixtures/denver-co-denver-residential-permits/`
