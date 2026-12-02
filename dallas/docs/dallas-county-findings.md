# Dallas County, TX: findings

Mining ran 2026-11-26 to 2026-12-02. Details for every wave (commands, CIDs, upload keys) are in
[`dallas-wave-notes.md`](dallas-wave-notes.md); the per-jurisdiction catalog is
[`dallas-sources.yaml`](dallas-sources.yaml).

## Parcels and county group

- Seed: DCAD current roll, 760,355 accounts (682,964 residential, 77,391 commercial). Identifier: DCAD
  `ACCOUNT_NUM`, a 17-character string kept as text (letters occur). Published seed roots were reused byte
  for byte.
- 695,570 properties carry a geometry; condo units and other separately assessed accounts share or lack a
  polygon.
- DCAD downloads: anonymous GETs; one download at a time per egress (a parallel request got IIS 403);
  about 1–2 MB/s, 7 exports (~1.3 GB) in about 10 minutes.
- Sales: Texas does not disclose prices, so no sale prices. +198,455 prior transfer dates from the DCAD
  2022–2026 certified rolls.
- Tax: +2,850,205 rows for 2022–2025 and 2026 levies for 523,516 accounts from the Tax Office TRW roll.
  A yearly amount is written only when every taxing unit of the account is collected by the Dallas County
  Tax Office; 236,839 accounts are billed by other units and have none.
- Published in elephant-xyz/atlas#182 (county archive 17.1 GB, uploaded by Filebase S3 CAR import because
  RPC `dag/import` returned 503/504 at that size).

## Permits

| Wave | Atlas PR | Added | Total permits / properties |
|---|---|---|---|
| 1 | #182 | Dallas delta, Irving open data, Grand Prairie legacy, Farmers Branch CSV, unincorporated county | 411,004 / 156,620 |
| 2 | #198 | EnerGov: Grand Prairie, Mesquite, Coppell, Cedar Hill, Farmers Branch, Addison, Duncanville, DeSoto, DFW Airport, Glenn Heights | 817,519 / 234,767 |
| 3 | #218 | MyGov (Wilmer, University Park, Rowlett, Lancaster), Dallas pre-2018, Richardson PDFs, Sachse SmartGov, Irving MGO | 1,060,012 / 297,825 |
| 4 | #225 | Sunnyvale iWorQ, Grapevine OpenGov | 1,066,757 / 300,380 |
| 5 | #232 | Highland Park OpenGov | 1,127,651 / 303,398 |
| 6 | #233 | Dallas full dataset re-link, Balch Springs CivicGov | 1,134,708 / 307,264 |
| 7 | #247 | Dallas address re-match, Cockrell Hill iWorQ | 1,168,704 / 311,996 |
| 8 | #250 | Re-match of unlinked permits in 9 other cities | 1,170,844 / 312,110 |
| 9 | #253 | Lewisville MGO | 1,170,926 / 312,170 |

Each wave keeps every earlier record byte-identical; 0 rebuild CID mismatches in every wave.

### Linking rules and what stays unlinked

- A permit links to the DCAD account printed on it when the situs agrees, else to an exact unique
  standardized situs. Re-match passes add house number + core street, direction agreement, one-edit street
  names and unit numbers, each only when exactly one DCAD account in that city fits
  ([`wave7-dallas-rematch-report.md`](wave7-dallas-rematch-report.md),
  [`wave8-city-rematch-report.md`](wave8-city-rematch-report.md)).
- Not linkable: Grand Prairie (~184k) and Mesquite permits in Tarrant, Ellis and Kaufman counties; ~11k
  where the city printed the parent tract from before subdivision; Addison rows whose address is just
  "AV"; 626 permits on one developer master address in Grand Prairie (held back); Lewisville's Denton
  County addresses.
- Excluded record types: certificates of occupancy, planning cases, tent/banner/sign, garage sale, event,
  food, alcohol, animal control, fire marshal and contractor registrations.
- No contractor edges were written.

### Source access

- Richardson's site returns an Akamai 403 to plain HTTP; the monthly PDFs were downloaded in a browser.
- Sunnyvale and Cockrell Hill (iWorQ) need a reCAPTCHA click per search; a person clicks Search and the
  script pages through results. The reCAPTCHA token is never stored.
- Irving MGO and Lewisville MGO need a signed-in customer-portal session.
- Highland Park OpenGov search is off, but `/locations/<id>` lists every record; the location ids were
  enumerated. OpenGov fails Turnstile in an automated pane; it was read from the user's own Chrome.
- Carrollton CityView timed out from the home connection after about 10k requests and answered through a
  VPN; the harvest continues (decision recorded in the capture's egress notes) and is not published.
- Seagoville (GOGov) has no city-wide public search; a resident account only sees its own permits.
- The County Clerk portal (`dallas.tx.publicsearch.us`) works from a real Chrome driven by puppeteer.

## Sales gap (in progress, not published)

29,358 published sale records are empty (DCAD `DEED_TXFR_DATE` was blank) and 1,092 properties have none,
so dated coverage is about 96.0%. `transform/clerk_resolve.py` fills dates from, in order: the clerk
document found by the deed reference printed in DCAD's legal text, the DCAD 2027 preliminary roll, a strict
clerk owner-name match, and a deed date printed in the legal text. The clerk index has no legal
description on most deeds before about 1980, so name search verifies only about 15%. About 7,700 gap rows
are mobile homes with no deed.

## Upload notes

- Filebase S3 CAR import (`import=car`) was used for every wave; the import call can hang long after the
  data is live, so readback through `ipfs.filebase.io` is the check.
- Since wave 5 Filebase refuses a CAR with a link to a block outside it. The tables root links to the
  archive root, so the tables go up as one combined CAR (tables CAR + archive blocks).
- Lexicon schemas changed between waves 4, 6 and 7; `build_wave.py` takes the old and new schema CIDs as
  settings so published records keep their CIDs.
