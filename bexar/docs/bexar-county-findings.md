# Bexar County, TX: findings

Mined 2026-11-26 to 2026-12-02. Sources are listed in `bexar-sources.yaml`. The denominator throughout is
BCAD's 2026 roll: 752,257 real and manufactured-home accounts. This count was kept on purpose (the assessed
roll is the canonical denominator), even though BCAD hides some live accounts.

## County

Source: Bexar Appraisal District (BCAD) public portal API, one account at a time, detail and taxing units for
2021-2026 and the deed history.

| | Count |
|---|---|
| Accounts on the account list | 748,620 |
| Captured | 748,614 (6 return HTTP 204) |
| Found by probing account numbers outside the list | 2,745 (623,277 probed) |
| Published (Atlas 197) | 751,360 of 752,257 = 99.88% |

- The 897 missing accounts are a net figure: BCAD hides about 5,236 live accounts (HTTP 204, most likely
  confidential under Texas Tax Code 25.025), and the group holds about 4,300 accounts beyond the July count
  (UDI parents, post-certification accounts). The hidden accounts were not captured, by policy.
- 8,336 accounts exist only on the 2027 roll. They are held until the July 2027 certification.
- The published group earlier came from the GIS parcel layer only; BCAD carries about 28.6k more
  real and manufactured-home accounts than distinct GIS IDs. The gap was seeded from BCAD's account list.
- Owner names: 17 values failed the lexicon's middle-name pattern (notes in parentheses, a control
  character) and 13 entity abbreviations were added to the company words. See `../scripts/CHANGES.md`.
- 7 published properties carry BCAD's confidential flag; no confidential owner name or mailing address is
  published for them.

## Sales

Source: BCAD deed history (every account), replaced by the County Clerk deed index where the instrument
number (or volume and page) matches.

| | Count |
|---|---|
| Clerk index captured | 9,827 recording days, 12,008 result pages, 0 failed |
| Clerk deeds published (Atlas 197) | 1,648,697 on 607,593 properties |
| Properties with a sale, Atlas 197 | 706,400 (93.90%); 657,497 with a dated sale (87.4%) |
| Added by the gap fill (Atlas 215) | 3,996: TDHCA manufactured-home transfers 2,930, Clerk deeds joined by legal description 779, by grantee name 287 |
| Properties with a sale, Atlas 215 | 710,396 = 94.44% |

- The coverage board showed 97.81% for Sales before Atlas 197. That figure counted 705,433 empty sales
  rows from the GIS-based first publication (only 29,463 of them dated). Atlas 197 dropped them, so 94.44%
  is the comparable figure. The sources do not give a later board percentage.
- The properties without a sale are mostly pre-2000 long-held properties, new plats, manufactured homes
  and exempt properties. No sale prices: Texas is a non-disclosure state and BCAD publishes none.
- Deed type is filled on 30.8% of the sales (checked during the County build).
- Joining unlinked Clerk deeds from the cloud was blocked by an interactive Cloudflare challenge; the join
  was run offline on the pages already captured.

## Tax

Source: BCAD values and levies for 2021-2026, and the Bexar County Tax Office for 2003-2020.

| | Count |
|---|---|
| Properties with tax, Atlas 197 | 751,354 (99.88%) |
| Properties with tax, Atlas 215 | 751,358 (4 UDI accounts added) |
| Tax Office history on the probe-found accounts | 2,057 of 2,742 accounts, 30,121 tax-years |

- The Tax Office was captured one page per account (the page lists every year); no records request was made.
- Exemption codes for 2021-2025 come from the Tax Office levy text, attached to the BCAD record before
  conversion (`../transform/county/patch_light.py`, `build_levydb.py`).
- No freeze-ceiling field exists in the lexicon. The yearly tax is the sum over taxing units, capped at the
  freeze ceiling where one applies.
- The remaining Tax gap (about 900 accounts) is the confidential accounts above.

## Permits

The final build (Atlas 263): **2,149,629 permits on 398,716 of 752,257 properties = 53.00%**.

| Atlas PR | Properties with a permit | Share | Permits |
|---|---|---|---|
| 188 (first, rebuilt in place) | 346,437 | 46.05% | 1,842,298 |
| 196 | 365,692 | 48.61% | 1,893,629 |
| 199 | 379,111 | 50.40% | 2,043,319 |
| 202 | 384,599 | 51.13% | 2,053,040 |
| 214 | | 51.69% | +32,404 |
| 236 | +7,878 | 52.74% | |
| 257 (replaced 249) | 397,827 | 52.88% | |
| 263 | 398,716 | 53.00% | 2,149,629 |

Blank cells: not stated in the sources.

What the last build (Atlas 263) added over 257, in first-permit properties: SA legal-description relink 585
(9,473 permits on 1,249 properties, holdout 162 of 162), Helotes MGO 231, COSA Demo_Permits relink 54,
OSSF 12, Converse 4, Fair Oaks Ranch 4, Balcones Heights packets 6, TCEQ PST 1, RRC 2. It also removed 1,662
published rows that a point-in-parcel rule had put on 19 shared-campus addresses (5 properties lost their
only permits).

San Antonio legacy export: 1,880,506 rows. After every link rule, 114,744 rows with an address stay
unmatched: 59% have no BCAD situs at that house number (complexes), 17% are format variants, 11% replats,
8% another zip; street renames explain only 2%.

Dated-month coverage per source against its target window (the Permit sources report formula, measured
2026-12-02): 100% SA legacy, SA open data, BuildSA, Universal City, Converse, MGO cities, Hollywood Park,
Balcones Heights Cloudpermit; Fair Oaks Ranch 99.2%, TWDB 99.0%, TDHCA 97.9%, Leon Valley 96.6%; SWQ 73.2%,
COSA ArcGIS 71.0% (after the Demo_Permits relink), TCEQ PST 57.7% (79.8% once its catalog lists data.texas.gov),
Balcones Heights packets 60.7%, OSSF 52.4%, RRC 26.8%, Lytle 15.4%. These low figures reflect how sparse the
sources are, not missing pages.

- The gap is mostly unincorporated county (counties do not issue building permits) and San Antonio
  homes built before 1998 (the legacy portal starts in 1998).
- Every new link rule had to pass a holdout of at least 98% and a 20-30 link hand check before use.
- San Antonio Building Standards Board demolition orders went in as CodeViolation records (521 orders,
  52 first-permit properties, part of the Atlas 236 build).
- Kirby iWorQ: reached through a real browser; 4 permits for 2000-2026, all 2024-2026. Gain 0.
- MGO statuses Closed, Open and Expired in Terrell Hills, Windcrest and Live Oak (up to 1,049 properties)
  were kept out: the detail view needed to show issuance returns 403 for the account used.

## Not obtained

| What | Why |
|---|---|
| About 5,236 hidden BCAD accounts | HTTP 204, likely confidential; left out by policy |
| Sales before the digital deed index | Not online |
| Bexar County OpenGov permits (unincorporated) | The county turned public search off; walking hidden location IDs was declined (about 40 days, estimated 300-1,500 properties) |
| Converse documents-on-demand | Hard Cloudflare block, also in a real browser |
| Leon Valley reports before Nov 2021 | Do not exist online (2015-2020 pages return 404) |
| Windcrest, Somerset sites | Cloudflare |
| Schertz CityView | Anonymous pages show no records |
| SA permits before 1998 | The portal starts in 1998; 1991-1997 scanned reports (UNT) were held out because the site's robots rules disallow the crawler, and only 90 new properties would follow |
| San Antonio 311 code cases, vacant-building registrations | Ruled not to be permits |
| Castle Hills, Selma, Kirby council packets | No permit lists found |
| BBB ratings, contractor licences | Not mined in this run |

## Source notes

- **BCAD (Harris Govern HGO portal).** Plain HTTPS JSON (`property-detail-data`, `property-deed-history`), no
  account or challenge. The account list comes from `advanced-search-zip` per neighbourhood code (3,880 codes);
  the search ignores `taxYear` and does not index accounts created after the 2026 roll. About 7 calls per
  account (probe year + deed history, then the other roll years). HTTP 204 = retired or confidential.
  No sale prices (Texas non-disclosure). Lexicon gaps: grantor role, `EX-XV` exemption type, generic `Deed`,
  `ML`, `DC` deed types; owner phones withheld.
- **Tax Office (ACT webdev).** One levy page per account (`jurisdictiondetail.jsp?can=<geo id without dashes>`)
  lists every year. Before 2021 the page prints no taxable value, exemption amount or land/improvement split.
  The levy includes the county storm-water fee ($13.14 / $22.22, from 2008, improved unincorporated land only),
  so yearly tax 2008-2020 is withheld where the fee cannot be ruled out. Cross-check with BCAD on 94
  account-years: 78 equal to the cent, the rest explained by the fee, ISDs the Tax Office does not collect,
  and adjusted freeze ceilings.
- **County Clerk (publicsearch.us).** Results arrive over a websocket frame; one recording day per query,
  250 rows per page. A deed links to a property only through BCAD's own deed history: instrument number
  (2000s on) or OPR volume and page (older rows, where BCAD's deed number is 0). The plat reference in the
  Clerk legal is not the deed's volume and page. Cloudflare challenges cloud and proxy exits after the first
  page; only the laptop line held.
- **SA legacy permit portal.** Blazor/SignalR; no replayable request per record. Records cite the portal
  root, and each capture has a receipt of the UI actions. Hansen `Parcel` is a COSA parcel key, not a BCAD account; linking is by address only. Accela copies of legacy permits (`<seq>-<A/P #>`) are dropped; legacy
  is the master.
- **City permits.** Cloudpermit (Balcones Heights) is captured with a plain-JSON request (the portal's
  transit+json content type is not in the lexicon enum). Universal City keeps a parcel id only when BCAD has
  that account and its situs matches. SWQ permits are project level; only lot-level ones were linked.
- **MGO Connect.** The search API returns only `dateCreated`; addresses on 94-100% of rows, ZIP on about 98%,
  parcel usable only in Live Oak. Requests are made only by the portal page in a logged-in real browser;
  no tokens or cookies are saved. Helotes looked licence-gated until the jurisdiction was changed.

## Publishing

Each data group was published the same way (Elephant CLI 2 build 94db3af, packed layout):

1. Local: merge (published records unchanged and first, new records appended), `validate` the group against
   the live lexicon, `hash` to a CAR, `validate` the CAR (six checks), `export-tables` into a local copy of
   `counties/TX/bexar.json`. A rerun must give the same roots.
2. Upload the archive CAR and the tables CAR to Filebase (`FILEBASE_ENV_FILE`), then read them back from a
   public gateway.
3. Atlas PR from the fork `$ATLAS_FORK_OWNER/atlas`, one county and one data group per PR; the diff is only
   that group's entry. A code owner merges; an automatic revert counts as a failed publication.
4. After the merge: check the IPNS index, `@elephant-xyz/mcp` sync, and the Persist index pick-up.

## Numbers from one-off checks

These numbers came from one-off diagnostic or measurement scripts that are not kept in this folder:

| Number | Check |
|---|---|
| 114,744 unmatched SA legacy rows and their miss reasons (59% / 17% / 11% / 8%, renames 2%) | 100-row street-alias diagnostic (Atlas #247) |
| Dated-month coverage per source | Replica of the Permit sources report formula on the local tables |
| Properties without a sale: mostly pre-2000, new plats, manufactured homes, exempt | Breakdown of the Atlas 197 no-sale properties |
| Deed type on 30.8% of sales; the 705,433 empty sales rows of the first publication | Review checks on the Atlas 197 tables |
| Holdouts of every link rule (at least 98%) and the 20-30 link hand checks | Per-rule measurement scripts (one-edit, unit-addressed, class B point-in-parcel, BxCoMAT, BuildSA) |
| Precision of TDHCA and TWDB links | Precision proxies (manufactured-home property type; well address vs situs) |
| 18,844 permits on 3,086 accounts dropped from the County group with Atlas 187 (no exact relink) | Orphan relink check |
| Hansen-to-BuildSA crosswalk: 0 links | Crosswalk measurement |

## Numbers not in the sources

Total sales and deed counts after Atlas 215, the permit count after Atlas 214 and 236, and a coverage-board
Sales percentage after Atlas 215 are not recorded in the decisions log or the build log.
