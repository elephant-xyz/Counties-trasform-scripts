# dakota-mn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## dakota-mn-inver-grove-heights-cityview

- Source: City of Inver Grove Heights CityView Portal (cityview), endpoint `https://cv.ighmn.gov/CityViewPortal/Permit/Status`
- Script: `elephant-xyz/county-scripts#101 dakota-mn/permit/dakota-mn-inver-grove-heights-cityview.js`
- Prepare: prepared, 3/3 permits saved, 142 requests; last list window 2025-12-17 to 2026-12-17: 2653 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PRMH2026002769: linked to parcel 207590002050 (source parcel number)
  - PRMH2026002770: linked to parcel 205690010100 (source parcel number)
  - PRMH2026002771: linked to parcel 208140002033 (source parcel number)
- Fixture: `fixtures/dakota-mn-inver-grove-heights-cityview/`
