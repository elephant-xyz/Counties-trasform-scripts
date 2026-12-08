# Duval FL mortgages: findings (pilot, 2026-12-03)

Pilot of the mortgage flow in `mortgage-index-harvest` (team kit 0.219.2): index → store/enrich
→ transform → validate, on 100 mortgages. Code: `duval/mortgage/`. Atlas PR elephant-xyz/atlas#285 (88 linked); nothing
loaded to Persist.

## Sample

| Item | Value |
|---|---|
| Clerk window | 2026-06-01 .. 2026-06-14, day windows, every window equal to the portal's Total |
| Harvested | 1,072 mortgages (7 doc types queried, 6 present: MORTGAGE 851, CREDIT UNION MORTGAGE 106, Government 56, TAX FREE 30, NO INTANGIBLE 28, NO DOC STAMP 1) and 1,492 deeds (DEED, DEED DOC STAMP, CERTDEED, A/CDEED queried; DEED 1,452, CERTIFICATE OF TITLE DEED 40) |
| Pilot | 100 mortgages, seeded shuffle (seed 20261203) of the 1,072 |
| Detail pages | 180 (100 mortgages + 80 documents sharing their `TransactionId`), 0 failures, 1.6 s pacing |
| Atlas | Duval `county` group, tables `baguqeerafgkzz5dw5zrrwruwzp6lbxxqj72jyip2itjbu655ctetgrmrtizq`, county root `baguqeerax3vysuouxcvudkzxi57zjqablakcg37hrscxj2iokmkzdlo7z46q`, last sale 2026-10-28 (sales thin after August) |
| Lexicon | Mortgage `bafkreihjhyr4r7h23yu6a6oyatvnupblcgbhby73iwiphbpgc4ezmhclhy`, Seed `bafkreigquj5dtculoggaejynrbqfoz7hwt4gzf3fkpxzdpipeutgqtxcju` (live manifest) |
| CLI | Elephant CLI 2 `2.0.0-alpha.0`, build `ae7937ad638cf316ae961ee6b3d8a06355d5985c` |

## Field inventory (or.duvalclerk.com, Acclaim)

Counts in this section: `node mortgage/inventory-fields.mjs --run <run>` (reads only the run folder).

Grid (`POST /search/SearchTypeDocType` then `POST /Search/GridResults`), fill on 2,564 rows:

| Field | Fill | Kept | Note |
|---|---|---|---|
| `TransactionId` | 100% | yes | Shared by documents recorded together; the closing key |
| `TransactionItemId` | 100% | yes | Portal record id; row key |
| `InstrumentNumber`, `NumericInstrumentNumber` | 100% | yes | |
| `BookPage`, `NumericPage`, `BookType` | 100% | yes | Atlas deeds are keyed by book/page |
| `RecordDate` | 100% | yes | Date only; no recording time anywhere |
| `DocTypeDescription` | 100% | yes | |
| `DirectName`, `IndirectName` (+ compressed) | 100% | yes | First party on each side only |
| `Consideration` | 100% | yes | Loan amount on mortgages |
| `DocLegalDescription` | 100% | yes | First legal line; almost never carries the PIN (3 of 1,072 mortgages) |
| `NumberOfPages`, `GUID` | 100% | yes | |
| `DocLink`, `DeletedAfterVerify` | 2.4% | yes | Marginal reference to another book/page |
| `U` | 0% | yes | |

Detail page (`GET /Details/GetDocumentByInstrumentNumber/OR/<n>` then `/details/JumpToInstrumentNumber/2/<n>`), 100 mortgages:

| Field | Fill | Note |
|---|---|---|
| Grantor, Grantee (all) | 100% | 53% of mortgages have 2+ borrowers; MERS on 48% |
| `PIN #` | 89% | The printed parcel number (RE#). Not in the grid. Deeds: 62 of 64 closing deeds |
| Execution Date | 100% | Signing date |
| DocLegals (all lines) | 100% | |
| Related DocLink | 6% | Earlier book/page referenced by the document |
| Book / Page, Doc Type, Number Of Pages, # of AUX Pages | 100% | |
| Secondary Sequence Number | 0% | Label present, always empty |

Not available from the clerk: property address, recording time. Not used: document images
(never read for matching).

## Matching rule of 2026-12-04: clerk parcel ID only (superseded by v6, below)

Link a mortgage ONLY by the parcel ID in its own clerk metadata (`clerk.parcelNumbers`: the
detail page's `PIN #`, plus a PIN printed in the mortgage's own legal text). Do not match
against any other source: no closing deed (by book/page or by the deed's parcel number), no
borrower or owner names, no legal-description comparison, no neighbouring documents. Atlas is
read only to find the property whose `parcel_identifier` is that ID. Transform v3
(`duval-mortgage-transform-v3`, rule `clerk_parcel_id_only`); the replay fixture has no deed,
owner or sales tables, so any other source would fail the tests. The sections below on `T`
and `N` describe v1–v2 and are superseded; the pilot archive pinned on 2026-12-03 was built
with v2 (97 linked; 88 under this rule) and is replaced by the full 2020–2026 archive.

| Year | Mortgages | With a clerk parcel ID | Linked | No ID | ID not in Atlas | IDs of 2+ properties | Linked under v2 |
|---|---|---|---|---|---|---|---|
| 2026 | 25,476 | 20,702 | 20,190 (79.3%) | 4,774 | 431 | 81 | 23,218 (91.1%) |
| 2025 | 28,470 | 20,197 | 19,656 (69.0%) | 8,273 | 512 | 29 | 24,168 (84.9%) |
| 2024 | 28,206 | 19,690 | 18,958 (67.2%) | 8,516 | 724 | 8 | 24,013 (85.1%) |
| 2023 | 27,499 | 17,364 | 16,795 (61.1%) | 10,135 | 563 | 6 | 22,954 (83.5%) |
| 2022 | 39,119 | 23,316 | 22,400 (57.3%) | 15,803 | 888 | 28 | not run |

Linked mortgages whose Atlas Seed or property does not verify by CID are held out of the
group (2026: 2, 2025: 3, 2024: 2, 2023: 4).

## Matching rules v1–v2 (measured on the 100; superseded)

| Evidence | Fires | Agreement with an independent signal |
|---|---|---|
| `P` mortgage `PIN #` → Atlas `parcel_identifier` (`<10 digits>R`) | 88 | vs `T` where both fire: 55 of 55. Borrower = Atlas owner on `P`-only links: 29 of 33 (the 4 others: a trust, an LLC, two name-order variants) |
| `T` deed with the same `TransactionId` → Atlas deed (book/page) → property; deed `PIN #` when the deed is not in Atlas | 64 | vs `P`: 55 of 55. vs the mortgage's own clerk legal: 60 of 64 automatically, 64 of 64 after hand check (4 spelling variants: `U806`/`U 806`, `L401 SUMERLIN`/`L40I SUMMERLIN`, `U2`/`U 2`, an extra lot) |
| `N` borrower = Atlas owner | 29 | Confirms only. 0 of 64 purchases: Atlas owners precede the June 2026 sales |
| `L` lot/block/subdivision, `A` address | — | Not possible: Atlas Duval legal is plat + section/township/range only (`37-61 03-3S-25E`), subdivision is empty, and the clerk publishes no address |

Adopted, strongest first: `P`, `T` (2+ deeds in a transaction: the deed whose buyer is a
borrower, then the nearest instrument). Never adopted: plain neighbouring deed, borrower name
alone, same minute.

Corrections to the team notes: in Duval a `…-0000` RE number is an ordinary lot parcel in
older plats, not a master parcel (`T` agreed with it 22 of 22 times); the master exception
applies only when `T` names a different parcel. The printed parcel number is the detail page's
`PIN #` field, not the legal text.

## Result

| | Count |
|---|---|
| Linked | 97 of 100 (`P+T` 55, `P` 33, `T` 9); conflicts 0 |
| Unlinked | 3: `no_closing_deed_and_no_property_field` 2 (refinances with no printed PIN), `acreage_or_survey` 1 |
| Properties written | 97, each with its seed and `property` entity rebuilt from the Atlas tables and verified by dag-json CID |
| Validate | 97 of 97, 0 error rows (Elephant CLI 2, live manifest) |
| Inputs | The enriched `index.json` files read from S3 (`--index-s3`); each link file records the S3 key and the sha256 of the bytes read |
| Determinism | Two runs byte-identical (groups, links, summary) |
| Hash sample | 10 properties: CAR valid, property CIDs equal Atlas `property_cid` 10 of 10, tables `property`, `loan`, `property_has_loan`, `address`, `parcel`, `address_has_parcel`, `properties` |

## Store step (S3)

100 `index.json` enriched in place (every PDF was already stored, so nothing was downloaded).
`verify-store.mjs` read-back: original keys and `sha256` kept 100/100, backups are the
pre-enrichment originals 100/100, `clerk` and `transaction` equal the staged copies 100/100,
no parcel decision in any `index.json`.

## Fixes after review (2026-12-03)

| Problem | Fix | Effect |
|---|---|---|
| Backups were written to `index-backups/documents/FL/duval/…`; the documented key is `index-backups/FL/duval/<year>/<instrument>/index.json` (transaction-harvest.md §4.3) | `s3-keys.mjs`; `relocate-backups.mjs` copied the 100 backups, read back byte for byte | 100 copied, 0 failed. The misplaced copies are still in the bucket |
| The transform read the staged local copies, not the S3 files | `index-source.mjs`, `--index-s3` | Records byte-identical, 100/100 decisions identical; link files now carry the S3 key and its sha256 |
| `parseLegal` missed Duval's unspaced `L31 B2 U806` (it needed `L 31`) | Parser v3 / transform v2 | On the 2,564 harvested legals: lots read 1,714 → 2,216, blocks 754 → 958, 15 lots no longer flagged as acreage. Pilot decisions unchanged (unlinked reasons only use it) |
| No offline replay | `tests/mortgage/` + `fixtures/mortgage/` | `node --test duval/tests/mortgage/*.test.mjs`: 8 tests. A synthetic Atlas county (year 2099, no real names or parcels) with one mortgage per decision path (17), and a captured detail page with party names replaced |

The S3 `index.json` files still carry `clerk.parserVersion` `duval-clerk-v2`, so their
`clerk.legals` has the lot and block misses above. The transform does not read
`clerk.legals` (it parses `legalDescriptions` itself).

## Stages 2–3, pilot group rebuilt under the clerk-parcel-ID rule (2026-12-04)

The 2026-12-03 pilot archive below is superseded: it carried 9 links by the closing deed or
owner names, and the Mortgage schema changed with lexicon PR #220 (`property_has_loan`
one-to-many; Mortgage `bafkreibd5ibdycur6b6n64w2r6y7gzlwpt5fht4bbbnqkbyjaaetlp2squ`). The same
100 staged mortgages were transformed again with `duval-mortgage-transform-v3`
(`clerk_parcel_id_only`) against the live manifest.

| Item | Value |
|---|---|
| Linked | 88 of 100 on 88 properties, 0 held; unlinked: 11 `no_parcel_id_in_clerk_metadata`, 1 `parcel_id_not_in_atlas` |
| `source_payload` | Left off (`--source-payload false`): the live `loan` class is closed (`additionalProperties: false`) and has no `source_payload`, so all 88 failed validation with it. Book/page, doc type, record date, closing and link evidence stay in `links/<instrument>.json`; lexicon gap |
| Loan fields | `lender_name` 88, `loan_amount` 87 (clerk consideration), `borrower_count`, `request_identifier`, `source_http_request` |
| Validate | 88 of 88 (Elephant CLI 2 `ae7937a`, one commit after the Atlas gate's `94db3af`) |
| CAR | Root `baguqeeraduijpyj5qt5yt7atm4lksm3hdhsae64nbwurtmxfu4375phuychq`, 442 blocks, packed; all six checks 0 errors |
| Property identity | 88 of 88 property CIDs equal the Duval County group's `property_cid` |
| Tables | `baguqeeralcb3y43nylli32nxatrikbdlzqgyfkwzt3jomle7jffvsfsqwwwa`: 7 tables, 7 parts, 88 rows each; pinned, every part read back by path (self-contained tables CAR, as below) |
| Archive as one file | `bafybeih6knvb3vxzi7pjxaduonxoudxqikayyeo3mnon2brc5pmzq67evu`, pinned, read back |
| Atlas PR | elephant-xyz/atlas#285 (`counties/FL/duval.json` only, adds `groups.mortgage`); reviewers movsiienko, samandun, mrndacreative. Merged 2026-12-04 17:57 UTC; publish job green; global IPNS index `bafkreihb5ubp4dabzrqom3ci33ehkc3pug4v5iujqn6m5j7r3dpmi5zmqu` lists the group; Console Pipeline (Mortgage) shows Duval 88 in GitHub · Atlas, IPFS and GitHub · IPNS at 19:08 UTC. The 30-record review (`review-sample.csv`) is not done yet |

## Transform v4: the loan hangs off the parcel (`parcel_has_loan`, lexicon PR #224)

Operator request (2026-12-04): link the loan from the parcel, not the property. Lexicon
elephant-xyz/lexicon#224 replaces the Mortgage group's `property_has_loan` (property → loan) with
`parcel_has_loan` (parcel → loan), still one-to-many. `duval-mortgage-transform-v4` writes the
Mortgage root as `parcel_has_loan` → `relationship_parcel_loan_<n>.json` (from `./parcel.json`,
the Seed's parcel, to `./loan_<n>.json`); `property.json` is no longer in the group (the Seed and
property records are still rebuilt and verified against Atlas). Matching is unchanged.

Checked on the same 100 pilot mortgages against PR #224's schemas, built offline with the
lexicon's own `generateAndPinLexicon` (the same build of main reproduces all 172 live manifest
CIDs): Mortgage `bafkreiep2oxujkzqrb6kehbriattw4pddr4wk2lcjeqsephjg6v6i5yv2m`, `parcel_to_loan`
`bafkreiflws5ow53g5urljtwzl6xtszha65o6olj7xacue7ndsc64tpek6y`.

| Check | Result |
|---|---|
| Linked | 88 of 100 on 88 properties (as v3) |
| Validate | 88 of 88 (`--schema-cache` PR #224, `--offline`) |
| CAR | Root `baguqeeralfjv6mp3kxlmiyhzz4tyvpvmwdyintcfqbyijajomriouyuarw3q`, 442 blocks, packed; six checks 0 errors |
| Property identity | 88 of 88 equal the County group's `property_cid` |
| Tables | `properties`, `parcel_has_loan`, `parcel`, `loan`, `address_has_parcel`, `address`: 88 rows each (`property` and `property_has_loan` are gone) |

Not uploaded or registered: until #224 merges the live lexicon rejects `parcel_has_loan`. After it
merges, rebuild with the live manifest and replace the Atlas group (one PR touching
`counties/FL/duval.json`).

## Transform v5: the loan fields of lexicon #223, on top of `parcel_has_loan` (2026-12-04)

Lexicon elephant-xyz/lexicon#223 (merged 2026-12-04 21:53 UTC) added ten required `loan` fields and
an optional `loan_has_deed` edge to the Mortgage group. #224 conflicted with it and now merges main
(commit `d0c076d`). `duval-mortgage-transform-v5` writes:

| Field | Value |
|---|---|
| `loan_identifier` | `12031:<instrument>` (Duval's FIPS code and the clerk's instrument number) |
| `recording_date` | the clerk's record date |
| `mers_mortgage_identification_number`, `loan_term_months`, `interest_rate_type`, `trustee_name`, `property_address_as_written`, `legal_description_as_written`, `condominium_rider_indicator`, `planned_unit_development_rider_indicator` | `null`: they come from the mortgage document itself; this flow reads only the clerk index |

`loan_has_deed` is left out. #223 means one deed per loan, but in the Mortgage group the edge
is single-valued (`loan_has_deed` is not in `one_to_many_relationships`), while a parcel can carry
several loans (`parcel_has_loan` is one-to-many). This is a lexicon gap, and fixing it needs a
lexicon change. Until then the instrument stays in `loan_identifier`.

Checked on the same 100 pilot mortgages against the schemas of #224 merged with main, built
offline as above (main's `loan` CID reproduced): Mortgage
`bafkreic623gqvsuf2xsktprfntmol4rfj6t242yypqb3e7n4ajj473myge`. Elephant CLI 2 build `ae7937a`.

| Check | Result |
|---|---|
| Linked | 88 of 100 on 88 properties (as v3, v4); two runs byte-identical |
| Validate | 88 of 88, 0 error rows |
| CAR | Root `baguqeera5wjeueic24ofqdo4lxw2hd3juqm3gik45ktnvwshy4f72cmxwj6a`, 442 blocks, packed; six checks 0 errors |
| Property identity | 88 of 88 equal the County group's seed CIDs |
| Loans | 88 of 88 carry `loan_identifier` `12031:*` and a `recording_date` |
| Tables | Root `baguqeeragrucxeaxkbxrzinzaw3bsfbjrr6gxpd2iwlxlkr3l4m2m7cydy4q`: `properties`, `parcel_has_loan`, `parcel`, `loan`, `address_has_parcel`, `address` |
| Atlas page | Only `groups.mortgage` changes on `counties/FL/duval.json` |

Not uploaded or registered yet: the live lexicon has #223 but not #224, so it rejects
`parcel_has_loan`. After #224 merges and the lexicon publishes, the group goes through stage 2
and one Atlas PR replaces `groups.mortgage`.

## Transform v6: publication rule, borrowers, PDF link (2026-12-07)

Operator decisions (2026-12-07). Mortgage schema: the live manifest
(`bafkreic623gqvsuf2xsktprfntmol4rfj6t242yypqb3e7n4ajj473myge`); `parcel_has_loan`,
`person_has_loan` (`person_to_loan`), `company_has_loan` (`company_to_loan`) and `loan_has_file`
(`loan_to_file`) are one-to-many. Input: the S3 `index.json` with clerk `duval-detail-v3` and
transaction `duval-tx-v1`; a file without a v3 clerk section is not published
(`clerk_section_not_v3`).

### Publication rule (the only linking method; supersedes the clerk-parcel-ID-only rule above)

A loan is published only when its own clerk metadata gives a parcel:

| Order | Method (`links/<instrument>.json`, `method`) | Source |
|---|---|---|
| 1 | `clerk_pin` | `clerk.parcelIdentifier`: the mortgage's PIN #, or the PIN printed in its own clerk legal |
| 2 | `closing_deed_pin` | `transaction.deedParcels` when it holds exactly one parcel: the PIN of the deed recorded under the same clerk TransactionId |
| 1b (v7, operator 2026-12-08) | `closing_deed_pin_clerk_pin_not_in_atlas` | The clerk PIN names no Atlas property (typo, a parent tract's PIN) and the single closing-deed parcel names exactly one: that parcel |

No other linking: no legal-description or lot/block matching, no address matching, no Atlas deed
lookups, no names, no adjacency (none of it is in the transform). Atlas is read only to find the
property with that parcel number; the loan hangs off that property's Seed parcel. Not published:
`no_parcel_in_metadata` (name-only: no clerk PIN and zero or 2+ closing-deed parcels; the county
archive is keyed by property), `parcel_id_not_in_atlas`, `multiple_parcels` (Atlas has more than
one property with the number), `seed_or_property_not_verified`. They are listed in
`unpublished.jsonl` (instrument, year, reason, detail, grantor count; no names) and counted by year
in `transform-summary.json` (`byYear`). The method is a run-report field, not a lexicon field.

### Borrowers (`person_has_loan`, `company_has_loan`)

Rules (`mortgage/borrowers.mjs`, tested in `tests/mortgage/borrowers.test.mjs`):

| Rule | Detail |
|---|---|
| Source | Only `clerk.grantors` (on a mortgage the grantor is the mortgagor). Never a grantee: the lender stays `loan.lender_name`, MERS and trustees named by the lender are not read |
| Which | Every grantor, in clerk order; a grantor string repeated on the same loan gives one record (`duplicate_on_loan`) |
| Noise | ETAL, ET AL, ETUX, ET UX, ETVIR, ET VIR, DECEASED dropped; AKA/FKA/NKA (also A/K/A) and everything after it dropped |
| Company | A whole word of `BUSINESS_MARKERS` (LLC, PLLC, INC, INCORPORATED, CORP, CORPORATION, COMPANY, LP, LLP, LLLP, LTD, LIMITED, TRUST, TRUSTS, TRUSTEE, TRUSTEES, BANK, ASSOCIATION, ASSN, ASSOC, HOLDINGS, PROPERTIES, PARTNERS, PARTNERSHIP, ENTERPRISES, GROUP, INVESTMENTS, REALTY, VENTURES, CHURCH, MINISTRIES, AUTHORITY, FOUNDATION, UNIVERSITY), a phrase of `BUSINESS_PHRASES` (L L C, CITY OF, COUNTY OF, STATE OF, ESTATE OF), CO after the first word, or ESTATE as the last word. `company.name` = the clerk text minus the noise; `sunbiz_document_number` null (no registry lookup here) |
| Person | Everything else, clerk-indexed LAST FIRST MIDDLE [SUFFIX]: suffix JR → `Jr.`, SR → `Sr.`, II, III, IV (2ND/3RD/4TH → II/III/IV; a final V is read as an initial, the enum has no V); a leading particle (DE, DEL, DELA, DELLA, DA, DAS, DOS, DI, VAN, VON, ST, STE, MC, MAC, with LA/LAS/LOS/DER/DEN/DEL after it) is joined to the next word; last = first word, first = second, middle = the rest; title case to fit the class patterns; `.` and `,` removed. Prefix, birth date, citizenship, veteran status null |
| Not written | `SEALED` (the clerk's placeholder), a single word, nothing left after the noise, or a part that fails the `person` name patterns. The reason is in `links/<instrument>.json` (`borrowers[]`) and `transform-summary.json` |
| Identity | One record per borrower per loan; the same name on two loans is two records (a name is not a verified identity) |
| Provenance | `request_identifier` `duval-or:<instrument>:grantor:<n>` (n = position in `clerk.grantors`); `source_http_request` GET `clerk.detailUrl` (v2 input: the `GetDocumentByInstrumentNumber` page that enrichment read) |
| Files | `person_<loan>_<n>.json` / `company_<loan>_<n>.json`, `relationship_person_loan_<loan>_<n>.json` / `relationship_company_loan_<loan>_<n>.json`; the root lists them under `person_has_loan` / `company_has_loan` only when non-empty. Loan, parcel, Seed and `parcel_has_loan` files are unchanged |

### PDF link (`loan_has_file`)

For each published loan in the `--pdf-cids` map (JSON `{instrument: cid}` or JSONL
`{"instrument","cid"}`, produced by the pin job; the transform pins nothing) the transform
writes `file_<n>.json` (`file_format` `pdf`, `name` `<instrument>.pdf`, `ipfs_url`
`ipfs://<cid>`, `original_url` and `source_http_request` GET
`https://or.duvalclerk.com/Details/GetDocumentByInstrumentNumber/OR/<instrument>`,
`request_identifier` the loan's, `document_type` null) and `relationship_loan_file_<n>.json`
(loan → file). The CID is the UnixFS CID of the stored PDF bytes as
`ipfs add --cid-version=1 --raw-leaves --chunker=size-262144` computes it (174 links per node);
for 2026126435 it is `bafybeign6dzticclokhpzluukgzrhbbi2nfq25j4lx7ywl7fltmoioit44`, recomputed
here from the stored PDF. A loan missing from the map is published without the file link and
counted (`publishedWithoutFile`).

### Measured on 502 real Duval mortgages

Read-only from S3 (72 per year 2020–2025 and 68 of 2026 by seeded draw 20261207 from the
245,034-row worklist, plus the examples 2021066433 and 2026126435), transformed locally against
Atlas tables `baguqeerafgkzz5dw5zrrwruwzp6lbxxqj72jyip2itjbu655ctetgrmrtizq`, `--source-payload
false`. PDF CIDs were computed locally for 21 published loans (20 drawn + 2026126435) to exercise
`loan_has_file`; the full map comes from the pin job.

| Year | Mortgages | Published, clerk PIN | Published, closing-deed PIN | Held name-only | Not in Atlas | With person links | With company links | With file link |
|---|---|---|---|---|---|---|---|---|
| 2020 | 72 | 40 | 2 | 28 | 2 | 42 | 0 | 5 |
| 2021 | 73 | 43 | 2 | 27 | 1 | 44 | 1 | 4 |
| 2022 | 72 | 50 | 7 | 12 | 3 | 48 | 10 | 2 |
| 2023 | 72 | 57 | 5 | 10 | 0 | 55 | 7 | 3 |
| 2024 | 72 | 54 | 4 | 11 | 3 | 54 | 5 | 3 |
| 2025 | 72 | 56 | 9 | 5 | 2 | 54 | 11 | 2 |
| 2026 | 69 | 62 | 0 | 5 | 2 | 57 | 5 | 2 |
| All | 502 | 362 | 29 | 98 | 13 | 354 | 39 | 21 |

391 loans published on 390 properties (0 held), 370 of them without a file link (not in the
21-entry map). Validate (Elephant CLI 2 `ae7937a`): 390 of 390 properties, 0 error rows; the
fixture output 10 of 10, 0 error rows.

Borrowers:

| Measure | All 502 | Published 391 |
|---|---|---|
| Grantors | 823 | 635 |
| Person | 744 (90.4%) | 589 |
| Company | 77 (9.4%): LLC-type 25, TRUSTEE 17, TRUST 9, HOLDINGS 7, PROPERTIES 5, other 14 | 46 |
| Not written | 2: 1 `sealed`, 1 `duplicate_on_loan`; 0 single-word, 0 pattern failures | 0 |
| Person split | 719 confident, 25 ambiguous (3.4%, four or five name words) | 568 / 21 |
| Loans by grantor count | 1: 226, 2: 242, 3: 27, 4: 3, 5: 4 | 1: 179, 2: 187, 3: 20, 4: 3, 5: 2 |
| Loans with 2+ borrower records | 275 (54.8%) | 212 (54.2%) |

On the persons: 176 had ETAL-type noise dropped, 22 a suffix, 7 a hyphenated surname, 1 a joined
particle surname, 1 DECEASED dropped; 295 have no middle name. Marker counts name the first
marker word in the name (HOLDINGS LLC counts as HOLDINGS).

Examples: 2026126435 (an LLC, clerk PIN → `company_has_loan` + `loan_has_file`), 2020014864
(two people, ETAL dropped), 2022181767 (two name variants of one person, two TRUSTEE grantors
and the trust: 2 persons + 3 companies). 2021066433 (one person) has no clerk PIN and no
closing-deed parcel: held name-only.

Ambiguous, recorded rather than guessed:

- Person-shaped trustees (`<LAST> <FIRST> [MIDDLE] TRUSTEE`, 17 of 77 companies in the sample): written as a
  `company` named as printed, per the operator's marker list. The same person can also appear
  as a plain grantor and the trust as a third grantor (2022181767), so one person can give a
  person record and a trustee company on the same loan.
- Name variants on one loan (`X Y` and `X Y R`) are different strings, so both are written.
- Double surnames: four or more name words (`FIXTURA FIXTURA SALVADOR R`) are split last = first
  word, first = second, middle = the rest and recorded `split: "ambiguous"`; three words
  (`FIXTURA FIXTURE AMY`) cannot be told apart from LAST FIRST MIDDLE and count as confident.
- Particles: LE and DU are left out (Vietnamese and Chinese surnames); a leading DE/VAN/ST/MC
  word is always joined to the next word.
- `CO` as the first word is not a marker (it is a surname); `ESTATE` only as the last word or
  in `ESTATE OF`.
- `sunbiz_document_number` stays null: these names are not matched to Sunbiz here.

## Stage 2 (IPFS), pilot group (2026-12-03, superseded)

Filebase bucket `elephant-oracle-county-repair`, Elephant CLI 2 build `ae7937a`:

| | CID | Check |
|---|---|---|
| Archive root | `baguqeeragr3tz45pjg7s37udmnyxzjokyfnxyinegdkw5zp5zkgjt5ou2ema` | 487 blocks; pinned (recursive); root served by the gateway |
| Tables root | `baguqeerabqc7gbox3xbpicixkb5menpeseh23ct4vdjuwakhu3ckzgzj2xaq` | 7 tables, 7 parts, 97 rows each; pinned; every part read back by path; served root block = the CLI's index block |
| Archive as one file | `bafybeicbdi42jyikcqbcsorr3h7lbtab2cmux3rukvukfgyb3gqxdt5uuy` | Pinned; whole file read back byte-identical; written as `groups.mortgage.car` on the local page copy |

`elephant-cli upload <tables-dir>` adds every part, then Filebase's `dag/import` refuses
`tables.car`: "the CAR is missing blocks its DAG requires (8 missing)", although the 7 parts
and the archive root were pinned in the same bucket seconds earlier (same on retry).
`tables.car` holds only the index block. `pipeline/bundle-tables-car.mjs` imports one
self-contained CAR instead (the index block, the parts and the archive blocks, bytes copied
and hash-checked), which gives the same root. Report to the CLI owners: every county will hit
this on Filebase.

## Full history (run started 2026-12-03)

| Item | Value |
|---|---|
| Earliest records | 1987-12-22 (36 mortgages, 45 deeds) and 1987-12-31 (1 each); nothing earlier |
| `TransactionId` | Empty on every mortgage 1987–1998; 15% of 1999 mortgages; 100% from 2000 |
| `PIN #` on detail pages | 0 of 20 sampled 1989–1998 |
| Consequence | Before 1999 neither `P` nor `T` is available; links there need another rule (a deed next to the mortgage whose buyer is the borrower), measured before adoption |
| Grid duplicates | One document can be listed twice (same `TransactionItemId`, only `GUID` differs; 1 in July 2026); `Total` counts listed rows |
| Weekends | Not empty: 1,816 mortgages on 2025 weekend days. The pilot's "weekend 500 = empty" shortcut is withdrawn; a day that fails is a listed gap |
| Known gap | MTG on Saturday 2025-04-26: the grid returns HTTP 500 at every page size (100, 10, 1) and in every window containing the day; 54 deeds were recorded that day. Recovery needs another search route (book/page or instrument range) |
| Window cap | Month windows over the grid limit (deeds most months, mortgages in busy years) are halved |
| Detail route | `/details/JumpToInstrumentNumber/2/<n>` alone returns the record; the two-step route is the fallback. The detail page must match the grid row's Book / Page (old instrument numbers repeat) |
| Throughput ladder (detail pages) | 1 session 2,258/h, 4 sessions 8,892/h, 8 sessions 17,951/h; 0 errors, 0 wrong records |
| Ladder step 12 sessions (2026-12-04 14:18–15:15 UTC, 8 on 2021 + 4 on 2020) | 18,583 mortgages/h in total (8 sessions alone before: 12,832/h, +45%); the 8 slowed 2% (12,543/h); 0 HTTP errors, 0 failures. Passed |
| 2026 | 25,490 mortgages, 33,447 deeds |

### Index result (harvest finished 2026-12-04 02:04 UTC, about 1.5 h)

| Item | Value |
|---|---|
| Rows | 2,844,894 (1,511,648 mortgages, 1,333,246 deeds) in 1,440 ready windows; 488 window splits; 4 duplicate grid rows kept once |
| Busiest years | 2005 86,923 and 2006 87,339 mortgages; lowest 2011 19,740 |
| Gap days | 8, each one doc type that returns HTTP 500 at the grid on every try: mortgage 2010-02-03 (MTGG 112), 2025-04-26 (MTG 110); deed 2009-11-04, 2010-02-03, 2010-03-08, 2010-07-09, 2012-08-21 (DEED 87), 2014-03-05 (CERTDEED 83). Each is listed in its year marker. Recovery route still to build: instrument-range detail pages for the day (after the enrich run, so the clerk load stays at the measured 8 sessions) |
| Effect of deed gaps | Mortgages recorded on those days cannot find their closing deed in the index (`T`); `P` still applies |

### Enrichment, 2026 (sustained step of the ladder)

| Item | Value |
|---|---|
| Result | 25,476 of 25,490 staged in 2 h 12 min at 8 sessions (pass 2 recovered none) |
| Rate | 0.31 s per mortgage, about 11,600 mortgages per hour (about 1.55 detail pages per mortgage) |
| HTTP 403 / 429 | 0 |
| Failed | 14 mortgages, all because 4 detail pages return HTTP 500 on every try: 3 mortgages' own pages, and 11 mortgages whose closing includes one of those pages (10 of them share one 12-mortgage closing on 2026-08-07) |
| Planned handling | After the main pass, retry the 4 pages once more; keep a mortgage whose own page loads with the unavailable related document listed, so `P` can still link it. Until then these 14 count as `clerk_detail_unavailable` |

### Enrichment, 2025–2023, and the clerk's session drops

| Year | Mortgages | Pass 1 | Pass 2 |
|---|---|---|---|
| 2025 | 28,470 | 27,701 staged; 641 HTTP 401, 128 HTTP 500 | 769 staged, 0 failed |
| 2024 | 28,206 | 13,861 staged; 14,345 HTTP 401 | 14,345 staged, 0 failed |
| 2023 | 27,499 | 27,499 staged in 2 h 22 min | nothing left |

HTTP 401 means the clerk dropped the session. In 2024 all 8 sessions got 401 from about
05:53 to 06:41 UTC (about 5 failed requests a second, the paced rate), then pass 2 with new
sessions ran at full speed with no failures. So it is the clerk dropping every session at
once, not a refusal (no 403 or 429). The client now starts a new
session after a 401, accepts the public disclaimer again and retries the page once
(`tests/mortgage/acclaim-reauth.test.mjs`); the summary reports `reauths`. The 128 HTTP 500s
of 2025 were transient (all recovered); the 14 of 2026 failed on both passes.

## Lexicon gaps

- Publication is blocked: `county_publication_has_loan` and `declared_loan_count` are not in
  the live manifest.
- `loan` has no field for instrument, record date, book/page, doc type, execution date, the
  closing (transaction id, related documents) or the link evidence: these are in
  `source_payload`.
- `loan_has_file` is written since v6 for loans in the pin job's PDF CID map (`--pdf-cids`).
- `person_has_loan` / `company_has_loan` are written from the clerk grantor names since v6 (one
  record per loan, no identity resolution); `company.sunbiz_document_number` stays null.

## Tooling notes

- Elephant CLI 2 alpha: `validate` and `hash` on a directory of properties need each property's
  files directly in its folder; `<property>/data/` is accepted only for a single property.
- The lexicon manifest endpoint returned HTTP 502 a few times; retries passed.
