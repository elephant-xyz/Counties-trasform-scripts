# catawba-nc permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## catawba-nc-legacy-permit-address-search

- Source: Catawba County legacy permit address search (custom), portal `https://www.catawbacountync.gov/building/pc_cr_permitaddresssearch.asp`
- Result: recorded: Recorded: the legacy address search posts to the Tidemark Crystal Reports server (inspector.catawbacountync.gov/tidemark/crreports/CRReportPrint.asp?rptname=raddresssearch.rpt -> 302 -> CRReportsform1sec.aspx?crreport=raddresssearch.rpt&parm0=..&parm1=..&parm2=..). The report page answered HTTP 500 'The maximum report processing jobs limit configured by your system administrator has been reached' (2026-12-17, twice, 10 minutes apart, search 100 MAIN ST). The answer is a rendered Crystal report per address (permits issued before 2023-12-04 only, no date list); per-parcel by address. No permit could be read; not scripted (4 requests).
