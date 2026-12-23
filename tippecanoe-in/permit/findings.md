# tippecanoe-in permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## tippecanoe-in-county-geopermits

- Source: Tippecanoe County GeoPermits (geopermits), endpoint `https://permitting-api.schneidergis.com/api/workflow/GetAllWorkflowApplicationsAnonymous/`
- Script: `elephant-xyz/county-scripts#101 tippecanoe-in/permit/tippecanoe-in-county-geopermits.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 13 rows
- Result: passed: 3/3 permits validated (final 2026-12-17, see #937; P1 run below was unlinked 0/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B-886: unlinked: parcel 79-06-08-351-008.000-015 but no site address for the Seed
  - HWY-2026-153: unlinked: parcel 79-02-34-400-085.000-022 but no site address for the Seed
  - Septic-2026-751564: unlinked: parcel 79-06-08-351-008.000-015 but no site address for the Seed
- Fixture: `fixtures/tippecanoe-in-county-geopermits/`
