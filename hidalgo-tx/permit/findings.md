# hidalgo-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## hidalgo-tx-edinburg-energov

- Source: City of Edinburg EnerGov Self Service (energov), endpoint `https://development.cityofedinburg.com/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 hidalgo-tx/permit/hidalgo-tx-edinburg-energov.js`
- Prepare: prepared, 3/3 saved, 13 requests; last list window 2026-12-09 to 2026-12-09: 53 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - GAR-2026-18264: linked to parcel C8800-00-019-0010-00 (source parcel number)
  - GAR-2026-18275: linked to parcel E6652-01-000-0002-00 (source parcel number)
  - HLTH-2026-3312: linked to parcel T6836-00-000-0003-00 (source parcel number)
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/hidalgo-tx-edinburg-energov/`

## hidalgo-tx-mcallen-accela

- Source: City of McAllen Online Permit Portal (Accela) (accela), endpoint `https://onlinepermits.mcallen.net/portal/Cap/CapDetail.aspx`
- Script: `elephant-xyz/county-scripts#104 hidalgo-tx/permit/hidalgo-tx-mcallen-accela.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 42 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - CMM2026-09779: linked to parcel V391300000006200 (source parcel number)
  - CMM2026-09781: unlinked: the permit names no parcel number (address 5712 N 10TH St, TX)
  - RES2026-09780: unlinked: the permit names no parcel number (address 5800 N 10TH St, TX)
- Link: No county parcel script (hidalgo-tx/county.js) exists on any county-scripts branch, so the county's parcel id format and parcel layer are not known here; no address lookup is configured and permits without a parcel number stay unlinked.
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/hidalgo-tx-mcallen-accela/`

## hidalgo-tx-weslaco-energov

- Source: City of Weslaco EnerGov Self Service (energov), endpoint `https://permitting.weslacotx.gov/EnerGov_Prod/SelfService/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 hidalgo-tx/permit/hidalgo-tx-weslaco-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-000631-2027: unlinked: the permit names no parcel number (address 1505 PANTHER DR UNIT BLDG 200 STE B,C,D, WESLACO, TX 78596)
  - ELER-000633-2027: unlinked: the permit names no parcel number (address 507 S INDIANA AVE, WESLACO, TX 78596)
  - RES-000607-2027: linked to parcel W3800-00-695-0000-48 (source parcel number)
- Link: No county parcel script (hidalgo-tx/county.js) exists on any county-scripts branch, so the county's parcel id format and parcel layer are not known here; no address lookup is configured and permits without a parcel number stay unlinked.
- Parcel id format: no county.js parcel script found in county-scripts; id format not checked
- Fixture: `fixtures/hidalgo-tx-weslaco-energov/`
