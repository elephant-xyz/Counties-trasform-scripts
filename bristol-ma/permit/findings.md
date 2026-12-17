# bristol-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## bristol-ma-attleboro-permiteyes

- Source: Town of Attleboro PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/attleboro/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-attleboro-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 15 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-1265: unlinked: the permit names no parcel number (address 58 OLD STAGECOACH RD, ATTLEBORO, MA)
  - G-26-0345: unlinked: the permit names no parcel number (address 703 LINDSEY ST, ATTLEBORO, MA)
  - R-26-2084: unlinked: the permit names no parcel number (address 319 OAK HILL AVE, ATTLEBORO, MA)
- Fixture: `fixtures/bristol-ma-attleboro-permiteyes/`

## bristol-ma-easton-permiteyes

- Source: Town of Easton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/easton/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-easton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 17 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0628: unlinked: the permit names no parcel number (address 31 CUTTER DRIVE, EASTON, MA)
  - G-26-0285: unlinked: the permit names no parcel number (address 11 GILMORE ROAD, EASTON, MA)
  - R-26-1147: unlinked: the permit names no parcel number (address 34 VILLAGE STREET, EASTON, MA)
- Fixture: `fixtures/bristol-ma-easton-permiteyes/`

## bristol-ma-fairhaven-permiteyes

- Source: Town of Fairhaven PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/fairhaven/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-fairhaven-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 10 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0481: unlinked: the permit names no parcel number (address 62 CENTER STREET, FAIRHAVEN, MA)
  - R-26-0869: unlinked: the permit names no parcel number (address 5 EDDY STREET, FAIRHAVEN, MA)
  - R-26-0870: unlinked: the permit names no parcel number (address 108 PLEASANT STREET, FAIRHAVEN, MA)
- Fixture: `fixtures/bristol-ma-fairhaven-permiteyes/`

## bristol-ma-taunton-permiteyes

- Source: Town of Taunton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/taunton/ajax/getpublicview.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-taunton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 15 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - EP-2027-0443: unlinked: the permit names no parcel number (address 103 SUMMER STREET, TAUNTON, MA)
  - GP-2027-0682: unlinked: the permit names no parcel number (address 1 PROSPECT STREET, TAUNTON, MA)
  - PP-2027-0681: unlinked: the permit names no parcel number (address 38 ILANA CIRCLE, TAUNTON, MA)
- Fixture: `fixtures/bristol-ma-taunton-permiteyes/`
