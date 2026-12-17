# clark-in permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## clark-in-jeffersonville-geopermits

- Source: City of Jeffersonville GeoPermits (geopermits), endpoint `https://permitting-api.schneidergis.com/api/workflow/GetAllWorkflowApplicationsAnonymous/`
- Script: `elephant-xyz/county-scripts#101 clark-in/permit/clark-in-jeffersonville-geopermits.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2026-12-11 to 2026-12-17: 59 rows
- Result: passed_partial: 1/3 permits validated (final 2026-12-17, see #937; P1 run below was unlinked 0/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - HVAC-2026-920: unlinked: parcel 10-42-03-600-576.000-039 but no site address for the Seed
  - HVAC-2026-921: unlinked: parcel 10-19-00-100-279.000-010 but no site address for the Seed
  - RBP-2026-752733: unlinked: parcel 10-21-00-900-196.000-010 but no site address for the Seed
- Fixture: `fixtures/clark-in-jeffersonville-geopermits/`
