# beaufort-sc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## beaufort-sc-bluffton-arcgis

- Source: Town of Bluffton Permit Application Finder (ArcGIS layer) (arcgis), endpoint `https://services2.arcgis.com/emqdvAOVfTSmahz0/arcgis/rest/services/Permits/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#102 beaufort-sc/permit/beaufort-sc-bluffton-arcgis.js`
- Prepare: prepared, 3/3 saved, 7 requests; last list window 2026-11-10 to 2026-12-09: 18 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 12585e8c-d21a-4dc0-b855-d1f35393db0f: linked to parcel R610 030 000 1603 0000 (source parcel number)
  - 2cc59b1e-76f1-40cd-88ed-73a7dd12df11: linked to parcel R610 039 00A 0123 0000 (source parcel number)
  - 31fac095-8f66-4db1-8bbe-d12833ac8088: linked to parcel R614 039 00A 0314 0000 (source parcel number)
- Parcel id format: linked ids match county.js GisFile_PIN /^[0-9A-Z ]{22}$/ (port/county-lane-4-6)
- Fixture: `fixtures/beaufort-sc-bluffton-arcgis/`

## beaufort-sc-county-energov

- Source: Beaufort County SC EnerGov Citizen Self Service (energov), endpoint `https://beaufortcountysc-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 beaufort-sc/permit/beaufort-sc-county-energov.js`
- Prepare: prepared, 3/3 saved, 25 requests; last list window 2026-12-09 to 2026-12-09: 19 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - DP-00000319-2026: linked to parcel R600 031 000 0031 0000 (source parcel number)
  - DP-00000320-2026: linked to parcel R200 010 000 0307 0000 (source parcel number)
  - ZONE-009597-2026: linked to parcel R300 017 000 0011 0000 (source parcel number)
- Parcel id format: linked ids match county.js GisFile_PIN /^[0-9A-Z ]{22}$/ (port/county-lane-4-6)
- Fixture: `fixtures/beaufort-sc-county-energov/`

## beaufort-sc-hilton-head-energov

- Source: Town of Hilton Head Island EnerGov Citizen Self Service (energov), endpoint `https://hiltonheadislandsc-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 beaufort-sc/permit/beaufort-sc-hilton-head-energov.js`
- Prepare: prepared, 3/3 saved, 20 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDC-004856-2026: linked to parcel R510 009 000 0899 0000 (source parcel number)
  - BLDMF-004876-2026: linked to parcel R510 009 000 0899 147B (source parcel number)
  - BLDR-004888-2026: linked to parcel R550 015 00A 0495 0000 (source parcel number)
- Parcel id format: linked ids match county.js GisFile_PIN /^[0-9A-Z ]{22}$/ (port/county-lane-4-6)
- Fixture: `fixtures/beaufort-sc-hilton-head-energov/`
