# henderson-nc permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## henderson-nc-county-pnipwa

- Source: Henderson County Permits and Inspections search (custom), portal `https://taxinfo.hendersoncountync.gov/pnipwa/`
- Result: recorded: Recorded: the date-range search works up to its redirect (default.aspx postback -> CmdHandler.ashx?searchtype=daterange -> Search/SearchResults.aspx?cmd=search&permittype=1501&startdate=..&enddate=..), but the results page never answered: 90 s client timeouts on 2026-12-01..09 and 2026-12-09, then Cloudflare HTTP 524 (origin timeout) on the one-day search 2026-12-08 (2026-12-17). An owner search (CmdHandler.ashx?searchtype=owner) hung the same way, so SearchResults.aspx does not answer any search. No permit could be listed; not scripted. Worth one retry on another day.
