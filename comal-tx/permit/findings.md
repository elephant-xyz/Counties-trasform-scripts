# comal-tx permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## comal-tx-new-braunfels-publicsearch

- Source: City of New Braunfels Building Permits public search (custom), portal `https://publicsearch.nbtexas.org/default.aspx`
- Script: `elephant-xyz/county-scripts#136 comal-tx/permit/comal-tx-new-braunfels-publicsearch.js` (county-scripts branch scripts/p3a-permit-1)
- Prepare: prepared, 3/3 saved, 9 requests; list window 2026-12-09 to 2026-12-09: 16 rows (portal total 84)
- Result: unlinked: 0/3 permits validated (Property Improvement group + Seed; hash and CAR validated when > 0)
  - RP2026-3342: unlinked: the permit names no parcel number (address 1008 SLIGHT ST, NEW BRAUNFELS, TX)
  - RP2026-3343: unlinked: the permit names no parcel number (address 2645 DOVE CROSSING DR, NEW BRAUNFELS, TX)
  - RP2026-3344: unlinked: the permit names no parcel number (address 617 ENCINO DR, NEW BRAUNFELS, TX)
- Link note: The source prints no parcel number, and the Comal CAD layer comal-tx/county.js reads (ComalCADWebService layer 0, idField prop_id) has no single site-address field (situs_num, situs_street_prefx, situs_street, situs_street_sufix are separate), so no exact-address lookup: permits stay unlinked.
- Why unlinked: Prepared 3/3 (9 requests; window 2026-12-09 lists 84 rows, 16 of Permit Group Building). Not linked: the search prints no parcel number, and the Comal CAD layer that comal-tx/county.js reads (ComalCADWebService layer 0, prop_id) has no single site-address field (situs_num/situs_street_prefx/situs_street/situs_street_sufix are separate), which P1's parcelLookup needs; so no exact-address link. A parcelLookup that composes the situs from parts (P1 pipeline.mjs) would link these.
- Fixture: `fixtures/comal-tx-new-braunfels-publicsearch/` (permit RP2026-3342)
