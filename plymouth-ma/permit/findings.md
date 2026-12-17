# plymouth-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## plymouth-ma-hingham-permiteyes

- Source: Town of Hingham PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/hingham/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 plymouth-ma/permit/plymouth-ma-hingham-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 23 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-0415: unlinked: the permit names no parcel number (address 156 KILBY STREET, HINGHAM, MA)
  - P-26-0579: unlinked: the permit names no parcel number (address 156 KILBY STREET, HINGHAM, MA)
  - SH-26-0136: unlinked: the permit names no parcel number (address 47 JONES STREET, HINGHAM, MA)
- Fixture: `fixtures/plymouth-ma-hingham-permiteyes/`

## plymouth-ma-rockland-permiteyes

- Source: Town of Rockland PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/rockland/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 plymouth-ma/permit/plymouth-ma-rockland-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0398: unlinked: the permit names no parcel number (address 48 NEVENS CIR, ROCKLAND, MA)
  - E-26-0401: unlinked: the permit names no parcel number (address 30 EMERSON ST, ROCKLAND, MA)
  - REP-26-0755: unlinked: the permit names no parcel number (address 48 NEVENS CIR, ROCKLAND, MA)
- Fixture: `fixtures/plymouth-ma-rockland-permiteyes/`
