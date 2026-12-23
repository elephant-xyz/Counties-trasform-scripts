# davidson-tn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## davidson-tn-nashville-permit-applications-arcgis

- Source: Metro Nashville Building Permit Applications (open data) (arcgis), endpoint `https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Building_Permit_Applications_Feature_Layer_view/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 davidson-tn/permit/davidson-tn-nashville-permit-applications-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 79 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - T2026034104: linked to parcel 09314012100 (source parcel number)
  - T2026103891: linked to parcel 10402029700 (source parcel number)
  - T2026103899: linked to parcel 06916001000 (source parcel number)
- Fixture: `fixtures/davidson-tn-nashville-permit-applications-arcgis/`

## davidson-tn-nashville-permits-issued-arcgis

- Source: Metro Nashville Building Permits Issued (open data) (arcgis), endpoint `https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Building_Permits_Issued_2/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 davidson-tn/permit/davidson-tn-nashville-permits-issued-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 106 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2026032722: linked to parcel 081070S00200CO (source parcel number)
  - 2026055421: linked to parcel 06102011700 (source parcel number)
  - 2026061312: linked to parcel 05316005400 (source parcel number)
- Fixture: `fixtures/davidson-tn-nashville-permits-issued-arcgis/`

## davidson-tn-nashville-trade-permits-arcgis

- Source: Metro Nashville Trade Permits (open data) (arcgis), endpoint `https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Trade_Permits_View/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 davidson-tn/permit/davidson-tn-nashville-trade-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-09-17 to 2026-12-17: 3005 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2026086234: unlinked: parcel 15700009800 but no site address for the Seed
  - 2026086494: unlinked: parcel 13201016800 but no site address for the Seed
  - 2026086589: linked to parcel 110020C07400CO (source parcel number)
- Fixture: `fixtures/davidson-tn-nashville-trade-permits-arcgis/`
