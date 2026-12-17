# guilford-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## guilford-nc-county-energov

- Source: Guilford County Civic Access (EnerGov CSS) (energov), endpoint `https://citizenaccess.guilfordcountync.gov/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 guilford-nc/permit/guilford-nc-county-energov.js`
- Prepare: prepared, 3/3 saved, 12 requests; last list window 2026-12-09 to 2026-12-09: 34 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-12-PLMR-01033: linked to parcel 141002 (source parcel number)
  - 26-12-SCHR-00229: linked to parcel 134872 (source parcel number)
  - 26-12-SCHR-00230: linked to parcel 156963 (source parcel number)
- Fixture: `fixtures/guilford-nc-county-energov/`

## guilford-nc-greensboro-arcgis

- Source: Greensboro Building Permits MapServer (arcgis), endpoint `https://gis.greensboro-nc.gov/arcgis/rest/services/EngineeringInspections/BuildingPermits_MS/MapServer/6/query/query`
- Script: `elephant-xyz/county-scripts#104 guilford-nc/permit/guilford-nc-greensboro-arcgis.js`
- Prepare: partial, 0/3 saved, 7 requests; last list window 2026-12-09 to 2026-12-09: 15 rows
- Result: recorded. Rows listed (15 on 2026-12-09), but every record request answered "Permit layer error 400": the script quotes the numeric PermitNum key (where=PermitNum='202415475'). Script defect in county-scripts; not edited here.
