# york-pa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## york-pa-springettsbury-permits-report

- Source: Springettsbury Township Permits Approved Report (files), endpoint `https://springettsbury.com/construction/community-development/building-permits/`
- Script: `elephant-xyz/county-scripts#107 york-pa/permit/york-pa-springettsbury-permits-report.js`
- Prepare: error, 0/3 permits saved, 2 requests; last list window no list window answered
- Result: recorded, not transformed. The report host closed the connection (fetch failed, UND_ERR_SOCKET) on two attempts. Not tested further.
