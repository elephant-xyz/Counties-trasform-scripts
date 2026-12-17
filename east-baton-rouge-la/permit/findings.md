# east-baton-rouge-la permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## east-baton-rouge-la-ebr-open-data

- Source: EBR Building Permits (Open Data BR) (socrata), endpoint `https://data.brla.gov/resource/7fq7-8j7r.json`
- Script: `elephant-xyz/county-scripts#107 east-baton-rouge-la/permit/east-baton-rouge-la-ebr-open-data.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 94 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 180923: unlinked: the permit names no parcel number (address 9015 JEFFERSON HWY, BATON ROUGE, LA 70809)
  - 182281: unlinked: the permit names no parcel number (address 2380 TOWNE CENTER BLVD, BATON ROUGE, LA 70806)
  - 184343: unlinked: the permit names no parcel number (address 15447 OLD HAMMOND HWY, BATON ROUGE, LA 70819)
- Fixture: `fixtures/east-baton-rouge-la-ebr-open-data/`
