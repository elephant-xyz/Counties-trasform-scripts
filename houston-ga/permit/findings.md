# houston-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## houston-ga-county-energov

- Source: Houston County EnerGov Citizen Self Service (energov), endpoint `https://houstoncountyga-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 houston-ga/permit/houston-ga-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 11 requests; last list window 2026-12-11 to 2026-12-17: 8 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDR-2026-03735: unlinked: the permit names no parcel number (address 145 Addington Drive UNIT Lot 54-The Rydings, KATHLEEN, GA 31047)
  - BLDR-2026-03737: unlinked: the permit names no parcel number (address 1239 Willow Bend, WARNER ROBINS, GA 31088)
  - ELER-2026-02380: unlinked: the permit names no parcel number (address 140 Pinewood Drive UNIT Lot 140-Pinewood MHP, BONAIRE, GA 31005)
- Fixture: `fixtures/houston-ga-county-energov/`
