# okaloosa-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## okaloosa-fl-county-energov

- Source: Okaloosa County FL EnerGov Customer Self Service (energov), endpoint `https://energovweb.myokaloosa.com/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 okaloosa-fl/permit/okaloosa-fl-county-energov.js`
- Prepare: prepared, 3/3 saved, 46 requests; last list window 2026-12-09 to 2026-12-09: 59 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-1226-7760: linked to parcel 341S240597000B0300 (source parcel number (printed 34-1S-24-0597-000B-0300, county format via parcelPattern))
  - ELER-1226-3912: linked to parcel 283N23000000150130 (source parcel number (printed 28-3N-23-0000-0015-0130, county format via parcelPattern))
  - GAS-1226-1132: linked to parcel 111S22100100000120 (source parcel number (printed 11-1S-22-1001-0000-0120, county format via parcelPattern))
- Address link: `parcelLookup` https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0/query (PARCEL_ID by exact PHY_ADDR1, where CO_NO=56); layer and id from county-scripts okaloosa-fl/county.js (Florida statewide cadastral, CO_NO=56, idField PARCEL_ID)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9A-Z]{18}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/okaloosa-fl-county-energov/`
