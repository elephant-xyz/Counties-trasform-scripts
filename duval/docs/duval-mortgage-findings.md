# Duval FL mortgages: findings (pilot, 2026-12-03)

Pilot of the mortgage flow in `mortgage-index-harvest` (team kit 0.219.2): index → store/enrich
→ transform → validate, on 100 mortgages. Code: `duval/mortgage/`. Nothing published, nothing
loaded to Persist.

## Sample

| Item | Value |
|---|---|
| Clerk window | 2026-06-01 .. 2026-06-14, day windows, every window equal to the portal's Total |
| Harvested | 1,072 mortgages (7 doc types) and 1,492 deeds (DEED, DEED DOC STAMP, CERTDEED, A/CDEED) |
| Pilot | 100 mortgages, seeded shuffle (seed 20261203) of the 1,072 |
| Detail pages | 180 (100 mortgages + 80 documents sharing their `TransactionId`), 0 failures, 1.6 s pacing |
| Atlas | Duval `county` group, tables `baguqeerafgkzz5dw5zrrwruwzp6lbxxqj72jyip2itjbu655ctetgrmrtizq`, county root `baguqeerax3vysuouxcvudkzxi57zjqablakcg37hrscxj2iokmkzdlo7z46q`, last sale 2026-10-28 (sales thin after August) |
| Lexicon | Mortgage `bafkreihjhyr4r7h23yu6a6oyatvnupblcgbhby73iwiphbpgc4ezmhclhy`, Seed `bafkreigquj5dtculoggaejynrbqfoz7hwt4gzf3fkpxzdpipeutgqtxcju` (live manifest) |
| CLI | Elephant CLI 2 `2.0.0-alpha.0`, build `ae7937ad638cf316ae961ee6b3d8a06355d5985c` |

## Field inventory (or.duvalclerk.com, Acclaim)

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
| Book / Page, Doc Type, Number Of Pages, # of AUX Pages, Secondary Sequence Number | 100% | |

Not available from the clerk: property address, recording time. Not used: document images
(never read for matching).

## Matching rules (measured on the 100)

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
| Determinism | Two runs byte-identical (groups, links, summary) |
| Hash sample | 10 properties: CAR valid, property CIDs equal Atlas `property_cid` 10 of 10, tables `property`, `loan`, `property_has_loan`, `address`, `parcel`, `address_has_parcel`, `properties` |

## Lexicon gaps

- Publication is blocked: `county_publication_has_loan` and `declared_loan_count` are not in
  the live manifest.
- `loan` has no field for instrument, record date, book/page, doc type, execution date, the
  closing (transaction id, related documents) or the link evidence: these are in
  `source_payload`.
- `loan_has_file` is live (lexicon #219) but needs the PDF stored first.
- `person_has_loan` / `company_has_loan` wait for identity resolution.

## Tooling notes

- Elephant CLI 2 alpha: `validate` and `hash` on a directory of properties need each property's
  files directly in its folder; `<property>/data/` is accepted only for a single property.
- The lexicon manifest endpoint returned HTTP 502 a few times; retries passed.
