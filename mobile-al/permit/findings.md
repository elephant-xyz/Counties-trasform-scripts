# mobile-al permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## mobile-al-mobile-energov

- Source: City of Mobile EnerGov Customer Self Service (energov), endpoint `https://mobileal-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 mobile-al/permit/mobile-al-mobile-energov.js`
- Prepare: prepared, 3/3 permits saved, 14 requests; last list window 2026-12-11 to 2026-12-17: 167 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - FGCR-182672-2026: linked to parcel R023204170001006. (source parcel number)
  - FIRE-182508-2026: linked to parcel R023302103000019.004. (source parcel number)
  - FIRE-182635-2026: linked to parcel R023401014000002.011. (source parcel number)
- Fixture: `fixtures/mobile-al-mobile-energov/`
