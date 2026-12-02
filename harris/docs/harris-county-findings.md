# Harris County, TX: findings

Mined 2026-11-13 to 2026-12-01. Sources are listed in `harris-sources.yaml`. The roll is HCAD's 2026 certified
roll: 1,628,388 real property accounts. The Atlas permit pull requests use 1,583,356 "official parcels" as the
denominator for the share of properties with a permit; both numbers are given where they matter.

This file merges the findings written during the work: the County findings of 2026-11-13, the first permit
findings of 2026-11-15 (both from the retired county-repair-job repo, kept word for word in sections 1 and 3),
the notes of the Oracle run (permit builds v6 to v7b) and the counts stated in the Atlas pull requests.
Paths that start with `repair/` are folders of the work machine, not of this repo.

## Published groups

| Atlas PR | Date | Group | Built by | Result |
|---|---|---|---|---|
| 161 | 2026-11-23 | County | `transform/harris-tx/transform.mjs` (first version, no owners or deeds) | 1,628,388 properties |
| 165 | 2026-11-24 | Permits v1 | `transform/harris-tx-permits/transform.mjs` | 983,237 permits on 602,684 properties |
| 189 | 2026-11-27 | County with dated sales and owners | `transform/harris-tx/transform.mjs` (as saved here) | 1,628,388 properties; 2,551,968 dated sales and deeds on 1,111,429 accounts; 1,876,554 owners |
| 216 | 2026-11-28 | Permits v3 | `transform/harris-tx-permits-v3/transform.mjs` | 2,008,538 permits (1,979,190 distinct request identifiers) on 824,662 properties (52.1% of 1,583,356) |
| 242 | 2026-11-30 | Permits v5 | `transform/harris-tx-permits-v5/transform.mjs` | 2,423,922 permits on 880,071 properties (55.6% of 1,583,356) |
| 258 | 2026-12-01 | Permits v6b | `transform/permits/build-permits-v6.mjs` over the published v5 archive | 2,425,710 permits on 880,330 properties |
| 260 (open on 2026-12-02) | | Permits v7b | the same builder with the v7 drop list | 2,422,802 permits on 879,911 properties |

Permit builds v2 and v4 were never published on their own. v3 holds every v2 source; v5 reproduces the v4 full
build record for record and appends the v5 additions.

## 1. County group (HCAD public data), findings of 2026-11-13

Status then: converted (Seed + County), not published. Decisions marked *(confirm)* were made by the mining agent
at that time. The group was published in Atlas PR 161 with those decisions.

### Source and licence
- Harris Central Appraisal District (HCAD) public data, https://hcad.org/hcad-online-services/pdata/. The download page
  lists its files through `https://hcad.org/actions/hcad-pdata/default/get-property-downloads?t=2026&c=CAMA&s=Real%20Property`
  and `.../get-gis-files` (responses saved in `repair/harris-tx/source/full/listings/`). 2026 values are certified
  (`get-certification-flag?t=2026` -> certflg Y, last updated November 08, 2026).
- Files used (one GET each, receipts with URL, status, Last-Modified, size, sha256 in `source/full/zip/*.receipt.json`):
  - `https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip` (Last-Modified 9 Nov 2026) -> `real_acct.txt`
  - `https://download.hcad.org/data/GIS/Parcels.zip` (Last-Modified 5 Oct 2026) -> `Parcels.gdb`
  - downloaded for reference, not written: `Real_building_land.zip`, `Code_description_real.zip` (code tables)
- Licence: none stated. No login, click-through, licence, redistribution or resale terms on the Public Data pages, the
  help page, the disclaimer page, the codebook/import/definition PDFs or the GIS ReadMe. The GIS ReadMe disclaims
  survey accuracy only. Texas appraisal records are public information (Public Information Act). robots.txt:
  `Crawl-Delay: 3`, nothing disallowed. Verdict: redistribution allowed, cite HCAD.

### Counts
- Official denominator: 1,628,388 real property accounts on the 2026 certified roll (`real_acct.txt`, 13-digit `acct`,
  all unique). HCAD's "more than 1.8 million parcels" includes business personal property accounts, which are not
  real property. (The brief's ~1.74M is a housing-unit figure, not an account count.)
- Properties written: one per account, 1,628,388 (0% gap). Every account class is kept *(confirm)*: minerals G1/G2
  (9,634, written as SubsurfaceRights), personal-property mobile homes M3 (31,854), utilities J1-J6 (3,543), exempt
  X* (89,295), as well as the residential/commercial/vacant classes.
- GIS: 1,546,850 features; 1,536,057 carry an HCAD_NUM (1,535,994 distinct), 10,793 have none (not properties).
  53 GIS account numbers are not on the November roll (GIS dated 5 Oct). 1,535,941 accounts have their own polygon;
  92,447 accounts (5.7%) have none: condo and other stacked units carried under one LOWPARCELID polygon, M3 mobile
  homes, minerals, utilities. They are written without geometry *(confirm; the alternative is to copy the shared
  polygon to each unit through LOWPARCELID / parcel_tieback.txt)*.

### Fetch and provenance
`repair/harris-tx/fetch.mjs`: one request at a time, 3 s between requests (robots Crawl-Delay), generic UA, retries,
hard stop on HTML. Each file kept with its receipt; a rerun refuses a file whose Last-Modified/size changed, so one
run never mixes releases. Download took ~6.5 min (15:29:46-15:36:10 UTC, 660 MB).
`repair/harris-tx/prepare-parcels.py` reads `Parcels.gdb` (GDAL 3.10.3 via pyogrio; DuckDB spatial's GDAL returned 0
rows for this layer) and reprojects EPSG:2278 -> EPSG:4326 with PROJ 9.3 (pyproj), writing `parcels.ndjson.gz`
(113 s). Spot check: account 0010020000001 (907 Commerce St) lands at -95.3598, 29.7643.
Every entity's `source_http_request` is the GET of the file its fields come from, read from the receipt:
property, parcel, address, lot and tax -> `Real_acct_owner.zip`; geometry -> `Parcels.zip`. No query string (static
files). `request_identifier` is the account number. Fields from other files (building_res year built, etc.) are not
put on these entities, so no entity cites a file its data did not come from.

### Mapping (Seed + County via engine propertyCore)
- `acct` -> parcel_identifier, request_identifier, folder name.
- `state_class` -> property_type / property_usage_type / structure_form / ownership_estate_type / number of units,
  per the table in transform.mjs (every code in desc_r_01_state_class.txt considered). Exempt classes with no lexicon
  usage (XA, XD, XE, XF, XH, XI, XL, XU, XV) keep property_type LandParcel and no usage. build_status: VacantLand for
  vacant classes (C1-C3, O1, Z0) without building value, Improved when `bld_val` or `bld_ar` > 0.
- `yr_impr` -> property_structure_built_year (checked: equals the earliest building `date_erected` in building_res for
  1,286,506 of 1,286,507 residential accounts). `bld_ar` -> area_under_air, and livable_floor_area for residential
  classes (checked: equals the sum of building heated area for 1,284,545 of 1,286,507).
- `lgl_1..lgl_4` joined -> property_legal_description_text.
- Address: `site_addr_1, site_addr_2, TX site_addr_3` -> unnormalized_address; city_name, postal_code, state TX,
  country US, `str_unit` -> unit_identifier. 166,050 accounts whose situs number is 0 or blank (`0 COMMERCE ST`: HCAD's
  placeholder for no situs number) get a null address *(confirm)*; the engine still writes the address record.
- Lot: `land_ar` sq ft, `acreage`, lot_type by acreage.
- Tax (2026): `land_val` land, `bld_val` building, `tot_mkt_val` market, `assessed_val` assessed, `ag_val`
  agricultural valuation (>0), `tot_rcn_val` building replacement cost (>0). 12,422 accounts with no market value omit
  the market field.
- Geometry: one geometry per outer ring of every feature with the account's HCAD_NUM (61 accounts have 2-3 features);
  6,720 holes dropped (no lexicon home); Z dropped.
- One malformed real_acct row (acct 1423450120001) has a tab inside `mailto`; the reader rejoins it and checks the
  columns line up.

### Not mapped (and why)
- real_acct.txt: `mailto`, `mail_*`, `undeliverable` (taxpayer mailing name/address; no owner entities written, as in
  King/Cook: the mailing name is not always the owner); street components `str_pfx`, `str_num_sfx`, `str`, `str_sfx`,
  `str_sfx_dir` (already in `site_addr_1`; the structured address branch would need every component); `school_dist`,
  `map_facet`, `key_map`, `Neighborhood_*`, `Market_Area_*`, `econ_*`, `center_code`, `dsc_cd`, `nxt_bld`, `Cap_acct`,
  `shared_cad`, `splt_dt`, `yr_annexed` (appraisal-office internals, no lexicon field); `x_features_val` (no field; it
  is inside market value); `tot_appr_val` (capped appraised value; no field without deriving a cap loss); `prior_*`
  (2025 values; would be a second tax record, left out to keep the archive size down *(confirm)*);
  `new_construction_val`; `value_status`, `noticed`, `notice_dt`, `protested`, `certified_date`, `rev_dt`, `rev_by`
  (workflow); `new_own_dt` (owner date with no sale price; Texas is non-disclosure); `jurs` (taxing-unit codes; the
  municipality would need jur_value.txt's type code, not downloaded).
- Other files: `owners.txt` (owner names; no person/company parsing in this job), `deeds.txt` (dates and clerk ids,
  no price), `permits.txt` (permits out of scope), `parcel_tieback.txt`, `real_mnrl.txt`, `real_neighborhood_code.txt`;
  Real_building_land.zip (building detail: style, class, quality, effective year, fixtures, extra features, land
  lines) would need a structure entity citing that file; a follow-up if wanted.
- address `county_name`: the lexicon enum has no "Harris".

### Validation
- `node convert.mjs harris-tx --sample 25`: 25/25 validate, CAR passed every check, 13 tables, 25 distinct IDs.
- Wider check: 400-property varied sample (every state class) validated 400/400 with the same CLI.
- Full conversion: `repair/harris-tx/scripts/run-convert.mjs --full` (convert.mjs's steps with a bigger heap and the
  >2^24-block elephant-cli for export-tables, as Cook). Results below.

## 2. Sales and owners (HCAD deeds.txt and owners.txt), 2026-11-24 to 2026-11-27

- Texas is a non-disclosure state: HCAD publishes no sale price. Sales are dated transfers without an amount.
- `deeds.txt` (same `Real_acct_owner.zip`, so the same source request): 2,558,546 rows of acct, dos (date of sale),
  clerk_yr, clerk_id (County Clerk instrument or film code), deed_id (HCAD's sequence).
- One dated `sales_history` and one `deed` (instrument number = clerk_id) per distinct (dos, clerk_id) of an
  account, oldest first. Rows skipped: unparseable or future dates and exact duplicates of (dos, clerk_id).
- Owners of record come from `owners.txt`, not from real_acct.txt `mailto` (the mailing name is not always the
  owner). Each owner line is parsed into a person or a company with the Florida statewide owner parser
  (`transform/fl-statewide/transform.mjs`, `owner` and `isMask`). A confidentiality mask and lines that do not
  parse as a name are not written. The owners are linked to the latest dated transfer; an account with owners but
  no usable deed keeps one undated `sales_history`. No mailing address is attached to an owner.
- Published (Atlas PR 189): 2,551,968 dated sales and 2,551,968 deeds on 1,111,429 accounts; 6,578 duplicate deed
  rows skipped; 1,876,554 owners written; 1,628,388 properties.
- Build: 8 parts merged into one archive (`pipeline/merge-county-cars.mjs`): 8,142,269 blocks, 11.28 GB,
  validate 0 errors, no block over 2 MiB.

## 3. Permits v1 (HCAD permits.txt), findings of 2026-11-15

Source: HCAD public data `Real_acct_owner.zip` (https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip,
Last-Modified 2026-11-09, sha256 2854a481...ea49), member `permits.txt`, already fetched for the County group
(receipt repair/harris-tx/source/full/zip/Real_acct_owner.zip.receipt.json). One file, every issuing agency in the
county, keyed by the 13-digit HCAD account (the County group's parcel id). Issue dates about 2002-2026.
Separate `property_improvement` group for TX/harris; transform transforms/harris-tx-permits/transform.mjs.

### What is a permit here

| permits.txt rows | 1,300,083 |
|---|---|
| no issuing agency (HCAD field checks: agency 000 / blank) | 248,359 |
| HCAD category 50 Disaster Review | 60,677 |
| categories 16 / 35 Fire Reports | 5,185 |
| categories 09 / 39 New Dwelling or Construction without permit | 2,112 |
| agency code not in HCAD's jurisdiction table (077, CON, 081, 068) | 513 |
| **permits written** | **983,237** on 602,684 accounts |

Join: 983,237 of 983,237 permits (100%) have an account in real_acct.txt. 602,684 of 602,684 permit parcels have the
same property ID as the County group's exported tables (repair/harris-tx/convert-full/tables).
By agency: Houston 484,169; Harris County 408,409; Baytown 14,213; Pasadena 9,303; Tomball 7,706; La Porte 7,638;
Bellaire 6,717; Deer Park 6,451; others 38,631.

### Provenance

source_http_request = the GET of Real_acct_owner.zip (from the receipt); request_identifier = "<acct>:<id>" (unique).
Live check (repair/harris-tx-permits/live-check.json, 2026-11-15): HEAD of the URL now returns the receipt's
Last-Modified, ETag and length; local zip sha256 = receipt; extracted permits.txt = the zip member byte for byte;
25 random written permits each match exactly one row of permits.txt.

### Field coverage

| Source | Lexicon | Note |
|---|---|---|
| permit_type (HCAD category) | improvement_type, improvement_action | table in transform.mjs; 84 Exempt Property has no type (6,809 null) |
| id | permit_number | only when 6+ digits (the agency's number); 1-3 digit ids are HCAD sequence numbers: 227,745 permits have no permit_number |
| issue_date | permit_issue_date | 12/30/1899 is HCAD's empty date: 1,076 permits without an issue date |
| status | not mapped | state of HCAD's review of the permit, not the permit; improvement_status null on all |
| 17 Disaster Repair | is_disaster_recovery true | 4,333 |
| dscr, agency_id, dor_cd, property_tp, yr, site address | not mapped | no lexicon field / the property's address is the County group's |
| (none) | completion_date, contractor_type | required keys written null |

No contractor, licence or owner data in the file.

### Conversion (2026-11-15)

transform 28 min, hash 2 h 47 min, CAR validate 32 min (0 root / index / graph / lexicon / orphans errors), export-tables
4 min. CAR 1.78 GB, root baguqeeraxwkyhjz7s6evjrq3cumtl4s4sv3q7y4ijvrkrc6jf5g6anyruz2a; tables root
baguqeeraohyggadpq5arl6lds6aw4sfwhp4pyah3lycxpxzmakgx5ijqzxwa. property_improvement 983,237 rows =
property_has_property_improvement 983,237; 602,684 property rows, 602,684 distinct property IDs. Nothing uploaded.

### Open

- improvement_status is null throughout (no permit status in the source).
- Description text (dscr) has no lexicon field; a description field would carry most of the remaining information.

## 4. Permits v2 to v5 (issuer sources), 2026-11-27 to 2026-11-30

Rule of the builds: a permit comes from the issuer's own source where one can be mined; the HCAD copy
(permits.txt) is kept only for jurisdictions whose portal cannot be mined and for history before the issuer
source starts. One row per jurisdiction, with its blocker when not mined, is in `harris-sources.yaml`.

Sources by build:

| Build | Sources added |
|---|---|
| v2 (not published) | Houston weekly Web eReport 2026 (live files); Harris County Engineer IssuedPermits layer; Tyler EnerGov public search of Pasadena, Baytown, Katy, Deer Park, La Porte |
| v3 (Atlas 216) | Houston weekly Web eReport 2014-2025 from Internet Archive copies (the city's own archive returns 404); Houston Planning & Development single- and multi-family permit layers 2015-2024; HCAD parcel_tieback.txt, a street key that ignores spaces, and point-in-parcel joins of County Engineer and Houston Planning points |
| v4 (not published) | TWDB water-well reports; Houston Online Sold Permit Search (rolling 3 years, with trade permits); Houston sidewalk and driveway permits 2020-2023; H-GAC permitted on-site sewage facilities; HCAD permit rows restored where no issuer row joined the account |
| v5 (Atlas 242) | Re-link of permits left unjoined (Houston site addresses and H-GAC address points, high-confidence tiers only); County Engineer culvert permits (address joins only); Houston eReport files from the live archive page; Houston sold-permit type MH; newer sold-permit months; Bunker Hill Village reports (Internet Archive copies); Spring Valley Village monthly reports 2022-06 to 2024-12 |

What v5 added over v3 (Atlas PR 242):

| Source | Permits | Properties | New properties |
|---|---|---|---|
| Houston sold-permit search incl. trade permits, 2023-12 to 2026-07 | 290,766 | 97,678 | 30,285 |
| HCAD permit rows restored | 20,897 | 12,068 | 11,932 |
| H-GAC on-site sewage (septic) permits | 21,244 | 17,207 | 4,080 |
| TWDB water-well reports | 6,263 | 5,477 | 1,540 |
| Houston sidewalk permits 2020-2023 | 11,985 | 11,808 | 236 |
| Re-link of previously unjoined permits | 41,365 | 11,216 | 4,409 |
| Harris County Engineer culvert permits | 10,816 | 8,431 | 868 |
| Houston sold permits, 2026-08 | 5,854 | 4,528 | 820 |
| Houston eReport files not held before | 2,711 | 2,403 | 642 |
| Houston sold-permit type MH (mobile home) | 924 | 620 | 466 |
| Bunker Hill Village reports | 1,282 | 717 | 279 |
| Spring Valley Village monthly reports | 1,277 | 448 | 119 |

- Left out on purpose in v5: re-links where the account's house number differs from the permit's, point-only
  culvert joins, HCAD remodel and field-check notes (not permits).
- 301,554 Houston sold permits carry the month only (no issue day): the search is run per ZIP and calendar month.
- Rows read by the v5 transform (its own run report): 3,356,862 issuer rows; 460,771 HCAD rows kept; 1,420,964
  address keys built from 1,628,388 accounts.
- No contractor, owner, applicant or valuation field is written from any permit source.
- Every record carries `source_http_request` and `request_identifier`. Internet Archive copies are cited by
  their schemeless Wayback URL, checked byte for byte (`capture/permits/houston/verify-wayback-schemeless.mjs`).
- EnerGov public search: at most the first 10,000 hits of a query are served, and type and date filters are
  ignored in the "All" search. The harvest searches one street-name keyword at a time (street names from the
  HCAD roll for the city) and reads a keyword with more than 10,000 hits from both ends. `tylerhost.net`
  answered 403 to the custom user agent; Node's default user agent was sent (`ENERGOV_UA=none` in
  `capture/permits/energov/v2/`, the collectors of the published v2 to v5 harvests).
- TWDB wells link only when the point is inside the polygons of exactly one HCAD account and at least 5 m from
  the polygon edge; wells marked KnownLocationError and NAD27 wells are not linked.
- Build of v5: Elephant CLI 2 build 94db3af, packed layout: validate (880,071 of 880,071), hash (35 oversized
  data groups stay linked), validate CAR (0 errors), export-tables (7 tables). `elephant-cli upload` of the
  tables was refused by Filebase ("the CAR is missing blocks its DAG requires"); the tables root was pinned with
  an S3 `import=car` upload carrying the tables block, the parts and the archive blocks.

## 5. Permits v6 and v6b (Oracle run, 2026-12-01)

The v5 build inputs no longer existed, so the published properties were read back from the published archive
and re-emitted unchanged, with new records appended (`transform/permits/build-permits-v6.mjs`). A sample of
2,000 properties rebuilt by the County transform equalled the archive (parcel, address and property).

| | Published v5 (Atlas 242) | v6b (Atlas 258) |
|---|---|---|
| Properties | 880,071 | 880,330 (+305 new, 46 left with no permit) |
| Permits | 2,423,922 | 2,425,710 (+2,502 new, 714 removed) |

- League City (EnerGov): 64,291 rows collected by street search over the 527 HCAD streets in the ZIPs the city
  shares with Harris (most of the city is in Galveston County); 55,569 kept; 516 linked to 241 Harris properties.
  Links are ZIP-aware: a street match counts only when the ZIP agrees.
- Piney Point Village: 1,986 permits on 496 properties from the public inspection-results layer. The source has
  no issue date: 1,068 permits carry the final-inspection date and 918 carry no date. 5,585 of 5,586 scanned
  inspection PDFs (2021-06 to 2024-03) were saved; they have no text layer and are not part of the group.
- Katy check: all 1,001 published Katy permits linked without a ZIP were re-read from Katy's public search by
  permit number: 237 correct, 742 wrong, 22 uncertain. 714 were removed in v6b.
- Sources added from v6 on never use the no-ZIP rule (`NO_NOZIP=1` in `transform/permits/measure-new-sources.mjs`).

## 6. Permits v7 and v7b: links made without a ZIP (2026-12-01)

The published builds (v2 to v5) linked a permit to a parcel by address keys, in order: full, base, core and stem
with ZIP, then without ZIP when the house number and street were unique in the roll
(`transform/permits/harris-published-rules.mjs`, a word-for-word copy of the published rules). Every one of the
226,666 published rows linked without a ZIP (Katy excluded, settled in v6b) was re-checked against the permit's
own address, re-read from its source. Rules (`transform/permits/harris-link-rules-v7.mjs`):

1. reject when only the first word or words of the street name matched (`6 WHITE` against `6 WHITE MEADOW CT`);
   a missing or different final street type alone is accepted; in v7b a first-word match is kept when the permit
   prints the parcel's own ZIP;
2. for a city source, the parcel must be taxed by that city (HCAD `real_acct.jurs`; applied to Pasadena, code 074);
3. for Harris County unincorporated, the permit's map point or printed ZIP must be within 20 km of the parcel's ZIP.

Missing evidence never removes a row.

| Source | Removed | Rule |
|---|---|---|
| Harris County (unincorporated) | 1,545 | More than 20 km from the parcel's ZIP |
| Harris County (unincorporated) | 377 | Only the first word of the street matched |
| City of Pasadena | 670 | Parcel not taxed by the city |
| City of Pasadena | 17 | Only the first word of the street matched |
| City of Baytown | 120 | Only the first word of the street matched |
| Houston weekly reports (Internet Archive copy) | 110 | Only the first word of the street matched |
| Houston sold permits | 60 | Only the first word of the street matched |
| Houston weekly reports (live) | 9 | Only the first word of the street matched |
| Total | 2,908 | 1,030 properties lose a permit; 419 leave the group |

- Kept: 636 first-word matches where the permit's ZIP equals the parcel's ZIP (the v7b decision).
- Kept without evidence: Harris County 1,569 (787 no reference point for the ZIP, 750 permit numbers used by
  several rows, 32 not returned on re-read); Houston sold permits 464; Houston sidewalk 8; Deer Park 1.
- v7b against the published v6b archive: 4,426,499 of 4,429,383 blocks have the same CID; 2,884 published
  blocks are gone and 788 are new. Largest block 1,835,053 bytes.
- v7 (first-word rule applied literally, 3,544 rows) was built and not published.

## 7. Collected and not published

- Spring Valley Village 2025-01 to 2026-10: 22 monthly Excel reports, 1,505 rows, 1,457 kept (22 repeated
  numbers and 26 sign, tree and RV rows removed), 1,451 linked to 404 parcels. 1,162 new permits are ready for
  the next build; 289 are held back because the published HCAD copy already holds the same permit.
- Houston sold-permit months from 2026-09 on were still being collected when v5 was built.

## 8. Blocked sources (as recorded on 2026-12-01)

| Source | Blocker |
|---|---|
| Bellaire (SmartGov) | robots.txt disallows `/ApplicationPublic/`, where the public search lives. Kept blocked by owner decision 2026-12-01 |
| Tomball (SmartGov) | the same |
| Nassau Bay (MyGov) | `public.mygov.us` robots.txt disallows every path but the site root. Kept blocked by owner decision 2026-12-01 |
| Waller (MyGov) | the same |
| Jersey Village (Vertexplans) | Login wall: an applicant portal that needs an account for every page, no public permit search. Not signed in (`capture/permits/probes/vertex-probe.mjs` saves the pages that show it) |
| Hunters Creek Village, Morgans Point, Seabrook, South Houston, West University Place | The city permit page offers application forms only: no public permit search or published permit list found |
| Houston history before 2014 and trade permits before 2023-12 | The city publishes weekly files for the current year only and a rolling 3-year sold-permit search; older issuer history is the HCAD copy |

More blockers per jurisdiction (HTTP 403 or 406 to scripts, login walls, robots.txt) and the records-request
office for each are in `harris-sources.yaml` under `permits.jurisdictions`. For these cities the group holds the
HCAD copy of their permits. Internet Archive copies of a blocking city's own permit reports were used where
they exist (Houston eReports, Bunker Hill Village); a blocking city's live site was never read.

## 9. Open

- `improvement_status` is null on HCAD-copy permits (the file has no permit status), and the description text
  has no lexicon field.
- Address `county_name`: the lexicon enum has no "Harris".
- HCAD prior-year values, building detail (`Real_building_land.zip`) and mailing addresses are not written.
- Tax: 2026 values only; HCAD's file has no levy or tax amount.
