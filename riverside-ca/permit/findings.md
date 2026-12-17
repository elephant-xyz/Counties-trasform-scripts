# riverside-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## riverside-ca-corona-socrata

- Source: City of Corona CorStat Building Permits (Socrata) (socrata), endpoint `https://corstat.coronaca.gov/resource/2agx-camz.json`
- Script: `elephant-xyz/county-scripts#102 riverside-ca/permit/riverside-ca-corona-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 13 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B26-02743: linked to parcel 110020021 (source parcel number)
  - B26-03132: linked to parcel 115491008 (source parcel number)
  - B26-03253: linked to parcel 118070035 (source parcel number)
- Parcel id format: linked ids match county.js apn /^\d{9}$/ (feat/parcel-packages)
- Fixture: `fixtures/riverside-ca-corona-socrata/`
