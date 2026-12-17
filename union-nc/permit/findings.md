# union-nc permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## union-nc-monroe-cityview

- Source: City of Monroe CityView Permit Locator (cityview), portal `https://cvportal.monroenc.org/Portal/Permit/Locator`
- Result: recorded: Recorded: the shared CityView reader (permit/cityview.js) lists by the year inside the application number (letters + 4-digit year, e.g. PRBD2025003177). Monroe's numbers are PR + 2-digit year + sequence (PR17202608 = application of 2017-06-02, type 'LEGACY RESIDENTIAL ADD AND ALTER'), so the locator search '2026' returned only legacy numbers that merely contain '2026' and the reader kept none (prepare: 0 rows, 3 requests). Searches 'PR26', 'BP26', '2026-' returned no rows: no current-year application was found in the portal. Needs a Monroe-specific number rule or another listing (no date search in CityView). No script committed.
