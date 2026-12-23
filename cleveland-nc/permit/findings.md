# cleveland-nc permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## cleveland-nc-county-bicmts

- Source: Cleveland County Building Inspections permit search (custom), portal `https://www.clevelandcounty.com/ccbicmts/bicmts_search.php?page=search`
- Result: recorded: Recorded: the PHPRunner inquiry (www.clevelandcounty.com/ccbicmts/bicmts_list.php) is a table of permit COMMENTS (Permit Number, Seq, Comments, Date Modified, Applicant Address - empty in every row seen), 7888 rows for numbers containing '26'; newest comments 2026-12-09 (e.g. BP00189260 seq 3 'DISAPPROVED. ORIGINAL HOME STILL STANDING'). It prints no permit type, status, issue date, site address or parcel number, so a Property Improvement record cannot be built or linked (3 requests). Note: the page also carries injected spam text (the site looks compromised); not followed.
