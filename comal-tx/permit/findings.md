# comal-tx permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## comal-tx-new-braunfels-publicsearch

- Source: City of New Braunfels Building Permits public search (custom), portal `https://publicsearch.nbtexas.org/default.aspx`
- Script: `elephant-xyz/county-scripts#136 comal-tx/permit/comal-tx-new-braunfels-publicsearch.js` (county-scripts branch scripts/p3a-permit-1)
- Prepare: prepared, 3/3 saved, 9 requests; list window 2026-12-09 to 2026-12-09: 16 rows (portal total 84)
- Result: passed_partial: 1/3 permits validated (Property Improvement group + Seed; hash and CAR validated when > 0)
  - RP2026-3342: linked to parcel 442827 (unique exact address in https://services7.arcgis.com/Yz6eib2o8WvEgWq8/arcgis/rest/services/ComalCADWebService/FeatureServer/0/query)
  - RP2026-3343: unlinked: the permit names no parcel number (address 2645 DOVE CROSSING DR, NEW BRAUNFELS, TX: address matches no parcel)
  - RP2026-3344: unlinked: the permit names no parcel number (address 617 ENCINO DR, NEW BRAUNFELS, TX: address matches no parcel)
- Address link: `parcelLookup` https://services7.arcgis.com/Yz6eib2o8WvEgWq8/arcgis/rest/services/ComalCADWebService/FeatureServer/0/query (prop_id by exact ['situs_num', 'situs_street_prefx', 'situs_street', 'situs_street_sufix'], where None); county-scripts comal-tx/county.js (ComalCADWebService layer 0, idField prop_id; situs parts situs_num (string), situs_street_prefx, situs_street, situs_street_sufix)
- Fixture: `fixtures/comal-tx-new-braunfels-publicsearch/` (permit RP2026-3342)
