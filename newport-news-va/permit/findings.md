# newport-news-va permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## newport-news-va-city-energov

- Source: City of Newport News EnerGov Self-Service (energov), endpoint `https://cssprod.nnva.gov/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 newport-news-va/permit/newport-news-va-city-energov.js`
- Prepare: prepared, 3/3 permits saved, 15 requests; last list window 2026-12-11 to 2026-12-17: 230 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - OD-2026-1718: unlinked: the permit names no parcel number and no address
  - ROW-2026-2128: linked to parcel 187000211 (source parcel number)
  - TCO-2026-0283: linked to parcel 298040402 (source parcel number)
- Fixture: `fixtures/newport-news-va-city-energov/`
