# Gwinnett County, GA: findings

Mined 2026-11-24 to 2026-12-01. Sources are listed in `gwinnett-sources.yaml`. The denominator throughout is the
Board of Assessors 2026 tax digest ownership roll: 315,343 real-property parcels. The county GIS parcel layer has
309,555 features (1.84% fewer), because condominium and other separately assessed units share one polygon.

The numbers below come from the Atlas pull requests and from the build records of the last permits build
(`transform.json`, the tables export, the upload records). The County transform's own findings file
(`findings.md`, with the ZIP's sha256 and the unmapped-code lists) was not found on the mining machine.

## County

Source: the Board of Assessors "Property Ownership Database" ZIP (copy built 2026-10-05, fetched 2026-11-24): the
2026 ownership roll, CAMA improvement records and CAMA land records.

| | Count |
|---|---|
| Parcels on the roll | 315,343 |
| Published (Atlas 169) | 315,343 = 100.0% |
| Buildings | 305,803 on 296,405 properties |
| Properties with a land record | all |
| Properties without an address | 0 |

- The parcel identifier is the roll PIN as printed (`R5138 005A`). Permit sources print it without the leading `R`.
- Property type and use come from the 2026 property class code. Codes without a mapping get the type from the class
  letter and no use; the transform counts them.
- Fields with no lexicon home or an ambiguous code are left out.
- Validation: 315,343 properties in 10 shards, 0 failed; CAR validate 0 errors; one property ID per row; no archive
  block over 2 MiB (largest 1,835,016 bytes).

## Sales

Source: the same roll. It prints up to three sales per parcel (date, price, deed book and page); the land record adds
the instrument number.

| | Count |
|---|---|
| Sales published (Atlas 169) | 846,145 |
| Properties with a sale | 304,606 of 315,343 (96.6%) |

- The roll repeats one transfer across its three slots; repeats are dropped.
- Deed references `00000 00000` and `0 0` are placeholders and are not written.
- Current owners are attached to the most recent sale, with the roll's mailing address. A property with no sale gets
  one empty sale so that the owners have a record to hang on.
- At most three sales per property exist in the source. No deed index was mined.

## Tax

Source: the same roll, 2026 digest: appraised land, building, other and total values, and the 40% assessed total.

- One tax year (2026). The roll has no levy or bill amount, so no yearly tax amount is published.
- The GIS Tax Master table (`capture/county/fetch-taxmaster.mjs`) was paged on 2026-11-24. The County transform
  does not read it, and what it was captured for is not recorded.
- Earlier tax years and tax bills were not mined.

## Permits

Last build: Atlas 254, job `permits-20261201`, 2026-12-01.

| | Count |
|---|---|
| Source rows read | 536,385 |
| Permits linked to a parcel and published | 406,255 |
| Properties with at least one permit | 215,931 of 315,343 (68.5%) |
| Most permits on one parcel | 971 |
| Permits with no issue date | 278,290 (Accela lists print the opened date only; septic rows have no date) |
| Permits with no permit number | 68,943 (septic rows and a few others) |
| Issue years | 2003 to 2026 |

By source (label in `transform.json`):

| Source | Rows | Linked permits | Properties | Dates |
|---|---|---|---|---|
| County weekly reports (`unincorporated`) | 123,478 | 120,830 | 78,917 | issued 2010-01-04 to 2026-11-20 |
| County Accela, issued, renewed, extended, completed, expired (`unincorporated-aca`) | 291,047 | 177,836 | 119,229 | opened date only |
| County Accela, status Closed (`unincorporated-aca-closed`) | 41,066 | 31,264 | 27,228 | opened date only |
| County septic tank records (`county-septic`) | 68,955 | 68,906 | 68,906 | none |
| Lilburn | 4,022 | 2,500 | 1,875 | 2015-12-10 to 2026-11-24 |
| Peachtree Corners | 3,787 | 2,985 | 1,993 | 2018-07-02 to 2021-11-29 |
| Snellville | 4,030 | 1,934 | 1,525 | 2003-02-28 to 2026-10-28 |

- County Accela: 332,113 rows collected for case years 1996 to 2026; 209,100 permits on 129,595 properties are
  published from it (both Accela labels together). 79,161 issued rows and 5,356 Closed rows are duplicates (mostly
  cases already in the weekly reports) and are dropped.
- Weekly reports: each report's parsed count equals its printed total. The 2010-2021 reports are Internet Archive
  raw captures of the county's own files (the county URLs return 404), byte-identical on a second fetch.
- Earlier builds: Atlas 169 44,924 permits on 34,318 properties; 194 125,127 on 82,034; 221 143,225 on 91,669;
  235 189,596 on 110,779; 240 330,422 on 189,222.
- Validation of the last build: 215,931 of 215,931 properties passed; CAR 1,079,700 blocks, 0 errors on every check;
  7 tables.

### Two sources with caveats

Both carry their own source label so they can be counted or removed.

- **Accela status Closed.** Closed does not say the permit was issued or the work finaled. These permits are written
  with no status. For 2019-2026, 2,130 of 2,887 Closed cases (74%) also appear in the weekly issued reports; for
  2002-2017 the overlap is about 0 to 12%, because the weekly reports do not reach back that far.
- **Septic tank records.** The layer prints a PIN and a document name only: no date, no permit number, no status.
  The improvement type is Plumbing because the lexicon has no septic type.

### Link rules

A rule links only when it names exactly one roll parcel. Agreement was measured on permits that print a parcel
number (`transform/linking-study/measure-all.mjs`, 2026-11-30).

| Rule | Agreement | Permits linked by it in the last build |
|---|---|---|
| Printed parcel number on the roll | not address-derived | 121,638 (weekly reports 119,926, Lilburn 453, Peachtree Corners 1,223, Snellville 36) |
| Exact address key | 46,955 of 47,369 (99.13%) | 153,080 |
| Loose key (directionals and quadrant dropped, text after the street suffix cut) | 117 of 119 (98.3%) | 56,853 |
| Loose key on several parcels, one in the printed ZIP | 10 of 10 | 257 |
| Same house number, street one edit away, same printed ZIP | 147 of 149 (98.7%) | 5,519 |
| Septic PIN | printed parcel | 68,906 |

- The loose-key sample is small compared with the number of links made with it.
- Measured and not used: the county address-point layer (793 of 878, 90.3%) and unit links from it (25 of 30).
- Snellville: a row whose only candidate is a street one OCR edit away stays unlinked (97 rows).
- Unlinked rows by reason are in `transform.json` (`by_jurisdiction.<source>.unjoined`). The largest: Accela address
  not on the roll 20,711 and on several parcels 6,910; Closed 3,774 and 600; weekly report parcel and address both
  not on the roll 1,761.

### Not obtained

18 jurisdictions were classified. The county issues permits only on unincorporated land; every city issues its own.

| Jurisdiction | Platform | Why not mined |
|---|---|---|
| Lawrenceville | Tyler EnerGov self-service | The host returns 403 to every self-identified script client; it was not approached as a browser. Its public search holds about 7,381 permits |
| Suwanee | BS&A Online | Record search carries reCAPTCHA v3; robots.txt disallows AI crawlers |
| Peachtree Corners after 2021 | BS&A Online | The same |
| Duluth | iWorQ | Portal and its robots.txt return 403 to scripted requests |
| Grayson | iWorQ | 403 to scripted requests; the permit search requires reCAPTCHA |
| Mulberry | SagesGov | Public search requires reCAPTCHA. The county issued Mulberry's permits until early 2025, and those are in the county sources |
| Norcross | ePlan Solutions | Login required; no public permit search |
| Sugar Hill, Buford, Dacula, Braselton, Loganville, Berkeley Lake, Auburn | paper or application-only pages | No online permit records |
| Rest Haven | none found | Issuer not determined; 24 parcels |
| Snellville | Tyler Incode | Needs a login and was not used; the city's monthly reports were read instead |

- Internet Archive listings of each city's own domain and portal were searched for archived permit lists
  (`capture/permits/internet-archive/`). Only Snellville's reports and the county's weekly reports were found.
- Open-records request drafts were written for Duluth, Lawrenceville, Snellville and Suwanee on 2026-11-26. None was
  sent.
- Not written by decision (2026-11-14): contractor, applicant and owner names, costs, areas and descriptions.

## Not in scope

HOA and mortgage data are not in these archives. They are loaded straight into Persist, not through Atlas.

## Publishing

- Atlas 169 to 235 were built with the file-based repair job (elephant-cli 1.58.1). Atlas 194 to 235 were
  published by its `publish.mjs` (branch `repair/ga-gwinnett`); how the two archives of Atlas 169 were uploaded is
  not recorded in the saved files.
- Atlas 240 and 254 were built with Elephant CLI 2 (build 94db3af, packed layout) using Oracle's command sequence.
- Since 2026-11-30 Filebase refuses the CLI's tables upload ("the CAR is missing blocks its DAG requires"). The
  tables root, the parts and the archive's blocks were sent as one CAR instead (1,080,399 blocks, 69 s for Atlas 254).
- The roots of the current page are in `counties/GA/gwinnett.json` on Atlas.
