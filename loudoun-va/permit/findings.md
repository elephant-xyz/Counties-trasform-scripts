# loudoun-va permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## loudoun-va-county-landmarc-energov

- Source: Loudoun County LandMARC (EnerGov) (energov), endpoint `https://loudouncountyvaeg.tylerhost.net/prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#100 loudoun-va/permit/loudoun-va-county-landmarc-energov.js`
- Prepare: prepared_partial, 1/3 permits saved, 19 requests; last list window 2026-12-11 to 2026-12-17: refused rows
- Result: passed_partial: 2/3 permits validated (final 2026-12-17, see #959; P1 run below was 1/3) (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - HDSP-2026-058910: linked to parcel 304198945000 (source parcel number)
- Fixture: `fixtures/loudoun-va-county-landmarc-energov/`
