# clermont-oh permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## clermont-oh-county-activity-reports

- Source: Clermont County Building Activity Reports (files), endpoint `https://permit.clermontcountyohio.gov/building-activity-reports`
- Script: `elephant-xyz/county-scripts#107 clermont-oh/permit/clermont-oh-county-activity-reports.js`
- Prepare: prepared, 3/3 permits saved, 7 requests; last list window 2025-12-17 to 2026-12-17: 11 rows
- Result: recorded, not transformed. The source publishes report files (one file lists many permits). The 3 newest reports were downloaded, but no handler was built: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit.

## clermont-oh-county-energov

- Source: Clermont County EnerGov Self-Service (energov), endpoint `https://clermontcountyoh-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#107 clermont-oh/permit/clermont-oh-county-energov.js`
- Prepare: prepared, 3/3 permits saved, 12 requests; last list window 2026-12-11 to 2026-12-17: 91 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B-080092-2026: linked to parcel 112211I405. (source parcel number)
  - B-080211-2026: linked to parcel 192408A047. (source parcel number)
  - B-080226-2026: linked to parcel 172521E026. (source parcel number)
- Fixture: `fixtures/clermont-oh-county-energov/`
