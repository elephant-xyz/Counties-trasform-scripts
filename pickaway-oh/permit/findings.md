# pickaway-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## pickaway-oh-county-permits-issued

- Source: Pickaway County Building Permits Issued (files), endpoint `https://pickawaycountyohio.gov/offices/building/`
- Script: `elephant-xyz/county-scripts#107 pickaway-oh/permit/pickaway-oh-county-permits-issued.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-09-17 to 2026-12-17: 3 rows
- Result: recorded, not transformed. The source publishes an HTML list of report files; the 3 newest were saved. No handler was built: each capture lists many permits (no per-permit request), so a property-level Seed cannot cite it.
