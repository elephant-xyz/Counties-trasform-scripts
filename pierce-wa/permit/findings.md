> **pierce-wa-county-arcgis: Blocked (terms) 2026-12-17: Washington law, RCW 42.56.070(8), bars agencies from giving out lists of individuals for commercial purposes, and this source's records carry names of individuals: its `projectName` field holds owners' and trustees' names. The source is removed from this PR; its config, handler and fixture are deleted in this commit.**

# pierce-wa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## pierce-wa-county-arcgis

- Source: Pierce County Permits (ArcGIS) (arcgis), endpoint `https://services2.arcgis.com/1UvBaQ5y1ubjUPmd/ArcGIS/rest/services/Permits_Pierce_County/FeatureServer/0/query`
- Script: `elephant-xyz/county-scripts#100 pierce-wa/permit/pierce-wa-county-arcgis.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-11-17 to 2026-12-17: 626 rows
- Result: removed (blocked_terms, RCW 42.56.070(8)); before removal: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1068545: linked to parcel 0419011021 (source parcel number)
  - 1069934: linked to parcel 0320341802 (source parcel number)
  - 1077476: linked to parcel 7056000010 (source parcel number)
- Fixture: `fixtures/pierce-wa-county-arcgis/`
