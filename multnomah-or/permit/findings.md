# multnomah-or permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## multnomah-or-gresham-energov

- Source: Gresham EnerGov Self Service permit search (energov), endpoint `https://greshamor-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 multnomah-or/permit/multnomah-or-gresham-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 78 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-26-06734: linked to parcel R993020300 (source parcel number)
  - FIRER-26-06174: linked to parcel R078700350 (source parcel number)
  - PLMBR-26-06737: linked to parcel R993081500 (source parcel number)
- Fixture: `fixtures/multnomah-or-gresham-energov/`

## multnomah-or-portland-demolition-permits-arcgis

- Source: Portland Residential Demolition Permits (arcgis), endpoint `https://www.portlandmaps.com/od/rest/services/COP_OpenData_PlanningDevelopment/MapServer/126/query`
- Script: `elephant-xyz/county-scripts#107 multnomah-or/permit/multnomah-or-portland-demolition-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 6 rows
- Result: passed_partial: 2 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 2023-073304-000-00-RS: unlinked: the permit names no parcel number (address 6841 NE PRESCOTT ST, PORTLAND, OR); county parcel layer lookup: address matches no parcel
  - 2024-089599-000-00-RS: linked to parcel R220715 (unique exact address in https://www3.multco.us/gisagspublic/rest/services/DART/Taxlots_Orion_Public/MapServer/0/query)
  - 2026-067033-000-00-RS: linked to parcel R184339 (unique exact address in https://www3.multco.us/gisagspublic/rest/services/DART/Taxlots_Orion_Public/MapServer/0/query)
- Fixture: `fixtures/multnomah-or-portland-demolition-permits-arcgis/`

## multnomah-or-portland-residential-permits-arcgis

- Source: Portland Residential Building Permits (new units) (arcgis), endpoint `https://www.portlandmaps.com/od/rest/services/COP_OpenData_PlanningDevelopment/MapServer/89/query`
- Script: `elephant-xyz/county-scripts#107 multnomah-or/permit/multnomah-or-portland-residential-permits-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 26 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 25-042757-000-00-RS: linked to parcel R231162 (source parcel number)
  - 26-007004-000-00-RS: linked to parcel R134345 (source parcel number)
  - 26-007138-000-00-CO: linked to parcel R246506 (source parcel number)
- Fixture: `fixtures/multnomah-or-portland-residential-permits-arcgis/`
