# orleans-la permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## orleans-la-new-orleans-blds-socrata

- Source: New Orleans Permits - BLDS (socrata), endpoint `https://data.nola.gov/resource/72f9-bi28.json`
- Script: `elephant-xyz/county-scripts#107 orleans-la/permit/orleans-la-new-orleans-blds-socrata.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 303 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-02827-RNVS: linked to parcel 716303013 (source parcel number)
  - 26-18952-RDRV: linked to parcel 206415614 (source parcel number)
  - 26-22106-PLMB: linked to parcel 614306712 (source parcel number)
- Fixture: `fixtures/orleans-la-new-orleans-blds-socrata/`

## orleans-la-new-orleans-permits-socrata

- Source: New Orleans Permits (data.nola.gov) (socrata), endpoint `https://data.nola.gov/resource/rcm3-fn58.json`
- Script: `elephant-xyz/county-scripts#107 orleans-la/permit/orleans-la-new-orleans-permits-socrata.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 223 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 26-02827-RNVS: linked to parcel 716303013 (source parcel number)
  - 26-28506-RENO: linked to parcel 614225908 (source parcel number)
  - 26-28793-SERV: linked to parcel 105205005 (source parcel number)
- Fixture: `fixtures/orleans-la-new-orleans-permits-socrata/`
