# norfolk-va permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## norfolk-va-city-socrata

- Source: City of Norfolk Permits (Socrata) (socrata), endpoint `https://data.norfolk.gov/resource/fahm-yuh4.json`
- Script: `elephant-xyz/county-scripts#100 norfolk-va/permit/norfolk-va-city-socrata.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 144 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B26-03118: linked to parcel 27801700 (source parcel number)
  - B26-03120: linked to parcel 00039525 (source parcel number)
  - B26-03336: linked to parcel 10490500 (source parcel number)
- Fixture: `fixtures/norfolk-va-city-socrata/`
