# warren-nj permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## warren-nj-dca-permit-data-socrata

- Source: NJ Construction Permit Data (NJ DCA, data.nj.gov) filtered to Warren County (socrata), endpoint `https://data.nj.gov/resource/w9se-dmra.json`
- Script: `elephant-xyz/county-scripts#102 warren-nj/permit/warren-nj-dca-permit-data-socrata.js`
- Prepare: prepared, 3/3 saved, 6 requests; last list window 2026-12-03 to 2026-12-09: 23 rows
- Result: recorded. Recorded, not transformed. The NJ DCA construction permit dataset (data.nj.gov w9se-dmra) gives municipality, block and lot but no parcel number and no site address, so no permit can be linked to a parcel (a parcel id is not composed here). Also, the script names a record by `recordid`, which is not unique within a county: the record request `(county=...) AND recordid=...` answered up to 8 permits of different municipalities (`pk` is unique). Script defect reported, county-scripts not edited.
