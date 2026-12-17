# dakota-mn permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## dakota-mn-inver-grove-heights-cityview

- Source: City of Inver Grove Heights CityView Portal (cityview), endpoint `https://cv.ighmn.gov/CityViewPortal`
- Script: `elephant-xyz/county-scripts#101 dakota-mn/permit/dakota-mn-inver-grove-heights-cityview.js`
- Prepare: error, 0/3 permits saved, 4 requests; last list window 2026-09-17 to 2026-12-17: 0 rows
- Result: recorded, not transformed. The CityView portal answered the list request with an HTML page where the script expects JSON (script error "Unexpected token <"). No rows.
