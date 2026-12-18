# yamhill-or permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## yamhill-or-newberg-opengov-arcgis

- Source: Newberg Address and OpenGov Permit Join (arcgis), endpoint `https://services.arcgis.com/LJLnwUl0uTPWJE9B/arcgis/rest/services/Address_and_OpenGOV_Permit_Join/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 yamhill-or/permit/yamhill-or-newberg-opengov-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 8 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - FIRE-26-49: linked to parcel R3219AB 18000 (source parcel number)
  - PLNG-26-40: linked to parcel R3207AD 00400 (source parcel number)
  - PLNG-26-41: linked to parcel R3219DB 04690 (source parcel number)
- Fixture: `fixtures/yamhill-or-newberg-opengov-arcgis/`
