> **clark-wa-county-gis-arcgis: Blocked (terms) 2026-12-17: Washington law, RCW 42.56.070(8), bars agencies from giving out lists of individuals for commercial purposes, and this source's records carry names of individuals: its `name` field holds applicants' names. The source is removed from this PR; its config, handler and fixture are deleted in this commit.**

# clark-wa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## clark-wa-battle-ground-energov

- Source: City of Battle Ground EnerGov Self-Service (energov), endpoint `https://battlegroundwa-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 clark-wa/permit/clark-wa-battle-ground-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 11 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - MECR26-0152: linked to parcel 229039266 (source parcel number)
  - PLMR26-0069: linked to parcel 91200246 (source parcel number)
  - RES26-0053: linked to parcel 91051258 (source parcel number)
- Fixture: `fixtures/clark-wa-battle-ground-energov/`

## clark-wa-county-gis-arcgis

- Source: Clark County Building Permits (ArcGIS) (arcgis), endpoint `https://gis.clark.wa.gov/arcgisfed2/rest/services/MapCatalog/Permitting/MapServer/4/query`
- Script: `elephant-xyz/county-scripts#100 clark-wa/permit/clark-wa-county-gis-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 15 rows
- Result: removed (blocked_terms, RCW 42.56.070(8)); before removal: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ENG-2025-00458: unlinked: the permit names no parcel number and no address
  - MCH-2026-03044: unlinked: the permit names no parcel number and no address
  - MCH-2026-03045: unlinked: the permit names no parcel number and no address
- Fixture: `fixtures/clark-wa-county-gis-arcgis/`
