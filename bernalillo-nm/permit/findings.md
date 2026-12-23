# bernalillo-nm permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## bernalillo-nm-albuquerque-arcgis

- Source: City of Albuquerque Building Permits (AGIS) (arcgis), endpoint `https://coageo.cabq.gov/cabqgeo/rest/services/agis/City_Building_Permits/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#107 bernalillo-nm/permit/bernalillo-nm-albuquerque-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 5 requests; last list window 2024-12-31 to 2024-12-31: 9 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BP-2024-10672: unlinked: the permit names no parcel number (address 519 OLIVER ROSS DR NW, NM)
  - BP-2024-25764: unlinked: the permit names no parcel number (address 2200 6TH ST NW, NM)
  - BP-2024-40641: unlinked: the permit names no parcel number (address 6732 AKADEMEIA LOOP NE, NM)
- Fixture: `fixtures/bernalillo-nm-albuquerque-arcgis/`

## bernalillo-nm-albuquerque-energov

- Source: City of Albuquerque ABQ-PLAN (EnerGov) (energov), endpoint `https://cityofalbuquerquenm-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 bernalillo-nm/permit/bernalillo-nm-albuquerque-energov.js`
- Prepare: prepared, 3/3 permits saved, 21 requests; last list window 2026-12-11 to 2026-12-17: 496 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ROOF-2026-03204: linked to parcel 102006031139311703 (source parcel number)
  - ROOF-2026-03227: linked to parcel 101006046340510227 (source parcel number)
  - ROOF-2026-03229: linked to parcel 101206611930220626 (source parcel number)
- Fixture: `fixtures/bernalillo-nm-albuquerque-energov/`
