# morgan-in permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## morgan-in-county-geopermits

- Source: Morgan County GeoPermits (geopermits), endpoint `https://permitting-api.schneidergis.com/api/workflow/GetAllWorkflowApplicationsAnonymous/`
- Script: `elephant-xyz/county-scripts#101 morgan-in/permit/morgan-in-county-geopermits.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 71 rows
- Result: passed_partial: 1/3 permits validated (final 2026-12-17, see #937; P1 run below was unlinked 0/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - DW-2026-753000: unlinked: the permit names no parcel number and no address
  - ILP-2026-752936: unlinked: the permit names no parcel number and no address
  - ILP-2026-753016: unlinked: the permit names no parcel number and no address
- Fixture: `fixtures/morgan-in-county-geopermits/`
