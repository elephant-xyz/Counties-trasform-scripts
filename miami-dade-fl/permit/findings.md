# miami-dade-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## miami-dade-fl-county-arcgis-permit-data

- Source: Building Permits Issued by Miami-Dade County (ArcGIS hosted, miamidade_permit_data) (arcgis), endpoint `https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/ArcGIS/rest/services/miamidade_permit_data/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#102 miami-dade-fl/permit/miami-dade-fl-county-arcgis-permit-data.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 122 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2027014015: linked to parcel 3040130170430 (source parcel number)
  - 2027014024: linked to parcel 3049140540050 (source parcel number)
  - 2027014032: linked to parcel 3040320360001 (source parcel number)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9]{13}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/miami-dade-fl-county-arcgis-permit-data/`

## miami-dade-fl-county-gis-buildingpermit

- Source: Miami-Dade County GIS County Building Permits layer (MD_LandInformation) (arcgis), endpoint `https://gisweb.miamidade.gov/arcgis/rest/services/MD_LandInformation/MapServer/1/query/query`
- Script: `elephant-xyz/county-scripts#102 miami-dade-fl/permit/miami-dade-fl-county-gis-buildingpermit.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 240 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - C2024177575: linked to parcel 3031040038020 (source parcel number)
  - C2024178347: linked to parcel 3031040038020 (source parcel number)
  - C2025120378: linked to parcel 3020110250010 (source parcel number)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9]{13}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/miami-dade-fl-county-gis-buildingpermit/`

## miami-dade-fl-hialeah-energov

- Source: City of Hialeah EnerGov Citizen Self Service (energov), endpoint `https://hialeahfl-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 miami-dade-fl/permit/miami-dade-fl-hialeah-energov.js`
- Prepare: prepared, 3/3 saved, 29 requests; last list window 2026-12-09 to 2026-12-09: 19 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - RO-012522-2026: linked to parcel 0431050090020 (source parcel number)
  - RO-012524-2026: linked to parcel 0420210313140 (source parcel number)
  - RO-012629-2026: linked to parcel 0420210300400 (source parcel number)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9]{13}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/miami-dade-fl-hialeah-energov/`

## miami-dade-fl-miami-arcgis-ibuild

- Source: City of Miami iBuild Building Permits (ArcGIS MapServer) (arcgis), endpoint `https://gis.miami.gov/gis/rest/services/Maps/iBuildPermits/MapServer/0/query/query`
- Script: `elephant-xyz/county-scripts#102 miami-dade-fl/permit/miami-dade-fl-miami-arcgis-ibuild.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 77 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BD23015866001B001: linked to parcel 0131250050020 (source parcel number)
  - BD24002802001B001: linked to parcel 0131120670060 (source parcel number)
  - BD24028764001B001: linked to parcel 0140010053110 (source parcel number)
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9]{13}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/miami-dade-fl-miami-arcgis-ibuild/`

## miami-dade-fl-miami-beach-energov

- Source: City of Miami Beach Civic Access Portal (EnerGov CSS) (energov), endpoint `https://energovcss.miamibeachfl.gov/energovprod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#147 miami-dade-fl/permit/miami-dade-fl-miami-beach-energov.js` (branch `scripts/r1-energov-tenantid-l4`: the search now sends the portal's TenantID from api/tenants/gettenantslist; with tenantId 1 it answered HTTP 500)
- Prepare (R1 retry 2026-12-17): prepared, 3/3 saved, 21 requests; last list window 2026-12-09 to 2026-12-09: 66 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated)
  - PLSPC2600874: linked to parcel 0232100480280 (source parcel number)
  - SPR062635110: not linked: source parcel 9402653140ROW is not in the county format /^[0-9]{13}$/ (address 1745 MERIDIAN AVE UNIT ROW, MIAMI BEACH, FL 33139)
  - SPR122636749: not linked: source parcel 9441953657ROW is not in the county format /^[0-9]{13}$/ (address 3120 COLLINS AVE UNIT ROW, MIAMI BEACH, FL 33140)
- Parcel id format: config parcelPattern = county.js PARCEL_ID /^[0-9]{13}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/miami-dade-fl-miami-beach-energov/`
