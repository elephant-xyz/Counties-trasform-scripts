# durham-nc permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## durham-nc-all-building-permits-arcgis

- Source: Durham All Building Permits (ArcGIS Hub) (arcgis), endpoint `https://services2.arcgis.com/G5vR3cOjh6g2Ed8E/arcgis/rest/services/Inspections/FeatureServer/12/query/query`
- Script: `elephant-xyz/county-scripts#104 durham-nc/permit/durham-nc-all-building-permits-arcgis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26102379: unlinked: parcel 244204 but no site address for the Seed
  - 26103109: unlinked: parcel 162321 but no site address for the Seed
  - 26103430: unlinked: parcel 241856 but no site address for the Seed
- Fixture: `fixtures/durham-nc-all-building-permits-arcgis/`
