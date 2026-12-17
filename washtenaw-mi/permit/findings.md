# washtenaw-mi permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## washtenaw-mi-ann-arbor-a2trak

- Source: City of Ann Arbor A2Trak permit archive (a2trak), endpoint `https://secure.a2gov.org/A2Trak/api/Permit/GetPermits`
- Script: `elephant-xyz/county-scripts#97 washtenaw-mi/permit/washtenaw-mi-ann-arbor-a2trak.js`
- Prepare: error, 0/3 permits saved, 0 requests; last list window no list window answered
- Result: recorded, not transformed. Seed-driven script: list() throws by design (permits are read per street address from the seed). Not tested in this lane: it needs an address seed row.

## washtenaw-mi-ann-arbor-stream

- Source: City of Ann Arbor STREAM (energov), endpoint `https://stream.a2gov.org/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#97 washtenaw-mi/permit/washtenaw-mi-ann-arbor-stream.js`
- Prepare: prepared, 3/3 permits saved, 14 requests; last list window 2026-12-11 to 2026-12-17: 189 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PLUMR26-1986: linked to parcel 09-12-03-210-008 (source parcel number)
  - ROW26-1158: linked to parcel 09-09-14-302-058 (source parcel number)
  - ROW26-1199: linked to parcel 09-09-34-404-004 (source parcel number)
- Fixture: `fixtures/washtenaw-mi-ann-arbor-stream/`
