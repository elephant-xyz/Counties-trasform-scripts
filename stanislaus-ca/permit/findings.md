# stanislaus-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## stanislaus-ca-turlock-researchpermits

- Source: City of Turlock Research Permits (turlock-research), endpoint `https://www.turlock.ca.us/buildinginturlock/buildingsafety/buildingpermits/researchpermits_apn.asp`
- Script: `elephant-xyz/county-scripts#108 stanislaus-ca/permit/stanislaus-ca-turlock-researchpermits.js`
- Prepare: partial, 2/3 saved, 5 requests; last list window no list window answered
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 050008007000: unlinked: parcel 050-008-007-000 but no site address for the Seed
  - 061012001000: unlinked: parcel 061-012-001-000 but no site address for the Seed
- Fixture: `fixtures/stanislaus-ca-turlock-researchpermits/`
