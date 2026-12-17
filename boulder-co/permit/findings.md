# boulder-co permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## boulder-co-boulder-city-energov

- Source: City of Boulder EnerGov Customer Self Service (energov), endpoint `https://energovcss.bouldercolorado.gov/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 boulder-co/permit/boulder-co-boulder-city-energov.js`
- Prepare: prepared, 3/3 permits saved, 15 requests; last list window 2026-12-11 to 2026-12-17: 212 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - LIQ-LIC2026-00469: unlinked: the permit names no parcel number and no address
  - LIQ-LIC2026-00543: linked to parcel 230812000010 (source parcel number)
  - LIQ2020-00399: linked to parcel 230812000010 (source parcel number)
- Fixture: `fixtures/boulder-co-boulder-city-energov/`

## boulder-co-boulder-county-gis

- Source: Boulder County Accela records layer (OP_Accela_Point) (arcgis), endpoint `https://maps.bouldercounty.org/arcgis/rest/services/PLANNING/OP_Accela_Point/MapServer/0/query`
- Script: `elephant-xyz/county-scripts#107 boulder-co/permit/boulder-co-boulder-county-gis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 96 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26TMP-018061: linked to parcel 146311208057 (source parcel number)
  - BLD-26-0259: linked to parcel 146122004002 (source parcel number)
  - LS-26-0421: linked to parcel 120318408003 (source parcel number)
- Fixture: `fixtures/boulder-co-boulder-county-gis/`
