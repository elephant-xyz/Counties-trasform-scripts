# warren-nj permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## warren-nj-dca-permit-data-socrata

- Source: NJ Construction Permit Data (NJ DCA, data.nj.gov) filtered to Warren County (socrata), endpoint `https://data.nj.gov/resource/w9se-dmra.json`
- Script: `elephant-xyz/county-scripts#116 warren-nj/permit/warren-nj-dca-permit-data-socrata.js`
- Prepare: prepared, 3/3 saved, 6 requests; last list window 2026-12-03 to 2026-12-09: 23 rows
- Result: recorded. Recorded, not transformed. The NJ DCA construction permit dataset (data.nj.gov w9se-dmra) gives municipality, block and lot but no parcel number in the county's format and no site address, so no permit can be linked to a parcel: no parcel id is composed from block and lot, and there is no address for an exact-address lookup. The script defect (records named by `recordid`, which repeats across a county's municipalities) is fixed in county-scripts #116 (`pk`, unique per row: Bergen 2026 has 38621 distinct pk in 38621 rows, 27055 distinct recordid); with it each record request answers exactly one permit.
