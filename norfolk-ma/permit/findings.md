# norfolk-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## norfolk-ma-braintree-permiteyes

- Source: Town of Braintree PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/braintree/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-braintree-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 25 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-0413: unlinked: the permit names no parcel number (address 84 CONRAD STREET, BRAINTREE, MA)
  - P-26-0785: unlinked: the permit names no parcel number (address 117 ELEANOR DRIVE, BRAINTREE, MA)
  - SH-26-1581: unlinked: the permit names no parcel number (address 87 COCHATO ROAD, BRAINTREE, MA)
- Fixture: `fixtures/norfolk-ma-braintree-permiteyes/`

## norfolk-ma-foxborough-permiteyes

- Source: Town of Foxborough PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/foxborough/ajax/getpublicview.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-foxborough-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0721: unlinked: the permit names no parcel number (address 51 SPRUCE STREET, FOXBOROUGH, MA)
  - E-26-0723: unlinked: the permit names no parcel number (address 14 BAKER STREET, FOXBOROUGH, MA)
  - SH-26-1049: unlinked: the permit names no parcel number (address 14 BAKER STREET, FOXBOROUGH, MA)
- Fixture: `fixtures/norfolk-ma-foxborough-permiteyes/`

## norfolk-ma-milton-permiteyes

- Source: Town of Milton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/milton/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-milton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-0714: unlinked: the permit names no parcel number (address 56 NORMAN ST, MILTON, MA)
  - G-26-0716: unlinked: the permit names no parcel number (address 116 MAPLE ST, MILTON, MA)
  - P-26-0715: unlinked: the permit names no parcel number (address 116 MAPLE ST, MILTON, MA)
- Fixture: `fixtures/norfolk-ma-milton-permiteyes/`

## norfolk-ma-randolph-permiteyes

- Source: Town of Randolph PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/randolph/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-randolph-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 22 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0759: unlinked: the permit names no parcel number (address 25 WARREN ST, RANDOLPH, MA)
  - R-26-0611: unlinked: the permit names no parcel number (address 18 CURRAN TR, RANDOLPH, MA)
  - R-26-0612: unlinked: the permit names no parcel number (address 32 BARBARA RD, RANDOLPH, MA)
- Fixture: `fixtures/norfolk-ma-randolph-permiteyes/`

## norfolk-ma-stoughton-permiteyes

- Source: Town of Stoughton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/stoughton/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-stoughton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 9 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0826: linked to parcel 065-056-0 (source parcel number)
  - G-26-0687: linked to parcel 078-142-0 (source parcel number)
  - P-26-0686: linked to parcel 041-113-0 (source parcel number)
- Fixture: `fixtures/norfolk-ma-stoughton-permiteyes/`
