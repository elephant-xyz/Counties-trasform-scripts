# barnstable-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## barnstable-ma-falmouth-permiteyes

- Source: Town of Falmouth PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/falmouth/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-falmouth-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 58 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-2098: linked to parcel 15 02 025 100 (source parcel number)
  - G-26-2746: linked to parcel 33 18 003 002 (source parcel number)
  - P-26-2748: linked to parcel 09 01 004 236 (source parcel number)
- Fixture: `fixtures/barnstable-ma-falmouth-permiteyes/`

## barnstable-ma-mashpee-permiteyes

- Source: Town of Mashpee PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/mashpee/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-mashpee-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 8 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-1384: unlinked: the permit names no parcel number (address 24 MASHIE CIR, MASHPEE, MA)
  - G-26-1386: unlinked: the permit names no parcel number (address 8 AZALEA LN, MASHPEE, MA)
  - P-26-1387: unlinked: the permit names no parcel number (address 177 TIMBERLANE DR, MASHPEE, MA)
- Fixture: `fixtures/barnstable-ma-mashpee-permiteyes/`

## barnstable-ma-sandwich-permiteyes

- Source: Town of Sandwich PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/sandwich/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-sandwich-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 11 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - D-26-0016: unlinked: the permit names no parcel number (address 227 PHILLIPS ROAD, SANDWICH, MA)
  - G-26-0508: unlinked: the permit names no parcel number (address 1 FIELDSTONE DRIVE, SANDWICH, MA)
  - P-26-0424: unlinked: the permit names no parcel number (address 2 JONATHAN LANE, SANDWICH, MA)
- Fixture: `fixtures/barnstable-ma-sandwich-permiteyes/`
