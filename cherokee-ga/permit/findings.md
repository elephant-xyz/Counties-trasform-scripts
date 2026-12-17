# cherokee-ga permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## cherokee-ga-woodstock-monthly-permit-listing

- Source: City of Woodstock Monthly Permit Listing (files), endpoint `https://www.woodstockga.gov/your_government/departments/community_development/monthly_permit_listing.php`
- Script: `elephant-xyz/county-scripts#100 cherokee-ga/permit/cherokee-ga-woodstock-monthly-permit-listing.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. The report listing page answered HTTP 503 (twice). Not tested further.
