# pima-az permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## pima-az-tucson-arcgis-commercial

- Source: City of Tucson PDSD Commercial Building Permits (GIS) (arcgis), endpoint `https://gis.tucsonaz.gov/arcgis/rest/services/PublicMaps/PermitsCode/MapServer/81/query`
- Script: `elephant-xyz/county-scripts#107 pima-az/permit/pima-az-tucson-arcgis-commercial.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 16 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - TC-COM-1026-01677: linked to parcel 14042025A (source parcel number)
  - TC-COM-1026-01705: linked to parcel 12710179A (source parcel number)
  - TC-COM-1226-01988: linked to parcel 122170710 (source parcel number)
- Fixture: `fixtures/pima-az-tucson-arcgis-commercial/`

## pima-az-tucson-arcgis-residential

- Source: City of Tucson PDSD Residential Building Permits (GIS) (arcgis), endpoint `https://gis.tucsonaz.gov/arcgis/rest/services/PublicMaps/PermitsCode/MapServer/85/query`
- Script: `elephant-xyz/county-scripts#107 pima-az/permit/pima-az-tucson-arcgis-residential.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 83 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - TC-RES-1126-06158: linked to parcel 135061010 (source parcel number)
  - TC-RES-1226-06811: linked to parcel 141012550 (source parcel number)
  - TC-RES-1226-06819: linked to parcel 116312260 (source parcel number)
- Fixture: `fixtures/pima-az-tucson-arcgis-residential/`

## pima-az-tucson-energov

- Source: City of Tucson TDC Online (EnerGov) (energov), endpoint `https://cityoftucsonaz-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 pima-az/permit/pima-az-tucson-energov.js`
- Prepare: prepared, 3/3 permits saved, 9 requests; last list window 2026-12-17 to 2026-12-17: 11 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - TC-RES-1226-06705: linked to parcel 131100250 (source parcel number)
  - TC-RES-1226-06850: linked to parcel 127081360 (source parcel number)
  - TF-FOP-1226-01774: linked to parcel 116181800 (source parcel number)
- Fixture: `fixtures/pima-az-tucson-energov/`
