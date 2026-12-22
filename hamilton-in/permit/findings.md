# hamilton-in permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## hamilton-in-noblesville-energov

- Source: City of Noblesville EnerGov Self-Service (energov), endpoint `https://noblesvillein-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#101 hamilton-in/permit/hamilton-in-noblesville-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 45 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - FENC-003532-2026: linked to parcel 11-11-07-03-09-017.000 (source parcel number)
  - RESI-003522-2026: linked to parcel 11-11-18-01-02-003.000 (source parcel number)
  - RESI-003540-2026: linked to parcel 12-11-11-00-05-008.000 (source parcel number)
- Fixture: `fixtures/hamilton-in-noblesville-energov/`

## hamilton-in-westfield-arcgis

- Source: City of Westfield Building Permits 2009-2018 (ArcGIS) (arcgis), endpoint `https://maps.westfield.in.gov/arcgis/rest/services/CommunityDev/BuildingPermits/MapServer/0/query`
- Script: `elephant-xyz/county-scripts#101 hamilton-in/permit/hamilton-in-westfield-arcgis.js`
- Prepare: no_rows, 0/3 permits saved, 0 requests; last list window 2017-12-31 to 2018-12-31: 0 rows
- Result: recorded, not transformed. Static 2009-2018 layers: no rows in the last year nor in 2018 (windows up to 366 days ending 2018-12-31). Not tested further.
