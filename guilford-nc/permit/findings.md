# guilford-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## guilford-nc-county-energov

- Source: Guilford County Civic Access (EnerGov CSS) (energov), endpoint `https://citizenaccess.guilfordcountync.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 guilford-nc/permit/guilford-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 34 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-12-PLMR-01033: unlinked: source parcel 141002 is not in the county format /^[0-9-]{14,16}$/ (address 4011 ARDSLEY CT, GREENSBORO, NC 27407); source parcel 141002 is not in the county format /^[0-9-]{14,16}$/
  - 26-12-SCHR-00229: unlinked: source parcel 134872 is not in the county format /^[0-9-]{14,16}$/ (address 1421 WILEY LEWIS RD, GREENSBORO, NC 27406); source parcel 134872 is not in the county format /^[0-9-]{14,16}$/
  - 26-12-SCHR-00230: unlinked: source parcel 156963 is not in the county format /^[0-9-]{14,16}$/ (address 5611 CLARFIELD DR, GREENSBORO, NC 27407); source parcel 156963 is not in the county format /^[0-9-]{14,16}$/
- Link: NC OneMap (the layer guilford-nc/county.js reads) has no site address for Guilford, so no exact-address lookup.
- Fixture: `fixtures/guilford-nc-county-energov/`

## guilford-nc-greensboro-arcgis

- Source: Greensboro Building Permits MapServer (arcgis), endpoint `https://gis.greensboro-nc.gov/arcgis/rest/services/EngineeringInspections/BuildingPermits_MS/MapServer/6/query/query`
- Script: `elephant-xyz/county-scripts#115 guilford-nc/permit/guilford-nc-greensboro-arcgis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 15 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 202415475: unlinked: the permit names no parcel number (address 710 E LAKE DR, GREENSBORO, NC)
  - 202610924: unlinked: the permit names no parcel number (address 1401 ALLEGHENY RIVER ST, GREENSBORO, NC)
  - 202610925: unlinked: the permit names no parcel number (address 1403 ALLEGHENY RIVER ST, GREENSBORO, NC)
- Link: The layer prints no parcel number, and the Guilford parcel layer county.js reads (NC OneMap, parno) carries no site address for Guilford (siteadd empty), so no exact-address link is possible: permits are reported unlinked.
- Fixture: `fixtures/guilford-nc-greensboro-arcgis/`
