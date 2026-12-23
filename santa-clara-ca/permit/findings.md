# santa-clara-ca permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## santa-clara-ca-milpitas-etrakit

- Source: City of Milpitas eTRAKiT (custom), portal `https://trakit.ci.milpitas.ca.gov/etrakit3/Search/permit.aspx`
- Result: recorded: Recorded: trakit.ci.milpitas.ca.gov did not accept a connection on HTTPS (connect timeout on robots.txt and, 15 minutes later, on the search page, 2026-12-17); plain HTTP answered robots.txt with HTTP 403 (IIS 'Access is denied'). The host refuses this network; not scripted.
