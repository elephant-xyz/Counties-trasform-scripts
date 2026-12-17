# orange-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## orange-fl-orlando-socrata

- Source: City of Orlando Permit Applications (Socrata) (socrata), endpoint `https://data.cityoforlando.net/resource/ryhf-m453.json`
- Script: `elephant-xyz/county-scripts#102 orange-fl/permit/orange-fl-orlando-socrata.js`
- Result: skipped. Skipped: the county's Atlas page already has property_improvement (work/atlas_groups.json).

## orange-fl-winter-park-energov

- Source: City of Winter Park EnerGov Self Service (energov), endpoint `https://selfservice.cityofwinterpark.org/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#103 orange-fl/permit/orange-fl-winter-park-energov.js`
- Result: skipped. Skipped: the county's Atlas page already has property_improvement (work/atlas_groups.json).
