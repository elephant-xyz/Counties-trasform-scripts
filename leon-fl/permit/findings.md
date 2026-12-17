# leon-fl permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## leon-fl-tallahassee-cityworks

- Source: City of Tallahassee Customer Permit Portal (Cityworks PLL) (custom), portal `https://cwpll.talgov.com/TallahasseePortal/GuestAccess/Index`
- Result: recorded: Blocked: Guest Access (cwpll.talgov.com/TallahasseePortal/GuestAccess/Index) is a form that says 'Please verify you are not a bot and then click submit.' and loads Google reCAPTCHA (www.google.com/recaptcha/api.js). Guest access requires passing the CAPTCHA; not bypassed (2 requests: robots 404, guest page).
