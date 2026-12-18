# canyon-id permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## canyon-id-county-bldg-permits-2023-arcgis

- Source: Canyon County Building Permits NEW 2023 (all points) (arcgis), endpoint `https://maps.canyonco.org/arcgisserver/rest/services/DSD/Building_Permits_NEW_2023/FeatureServer/1/query`
- Script: `elephant-xyz/county-scripts#107 canyon-id/permit/canyon-id-county-bldg-permits-2023-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 10 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BP2026-0934: linked to parcel R3841101200 (source parcel number)
  - BP2026-0935: linked to parcel R3841101200 (source parcel number)
  - BP2026-0936: linked to parcel R3841101200 (source parcel number)
- Fixture: `fixtures/canyon-id-county-bldg-permits-2023-arcgis/`

## canyon-id-county-bldg-permits-arcgis

- Source: Canyon County DSD Building Permits (2021-2023) (arcgis), endpoint `https://maps.canyonco.org/arcgisserver/rest/services/DSD/DSD_BLDG_PERMITS/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 canyon-id/permit/canyon-id-county-bldg-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 9 requests; last list window 2022-12-31 to 2023-12-31: 130 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BP2022-0824: linked to parcel R3036112000 (source parcel number)
  - BP2022-1244: linked to parcel R3292400000 (source parcel number)
  - BP2023-0062: linked to parcel R3654450600 (source parcel number)
- Fixture: `fixtures/canyon-id-county-bldg-permits-arcgis/`
