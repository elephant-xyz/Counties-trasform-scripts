# coryell-tx mortgage: CLI test (2026-12-16)

Test of the county's mortgage prepare handler and the shared county-scripts mortgage package
through Elephant CLI, with the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/).
No county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-fetch-tx-1` (draft PR #112): `coryell-tx/handler.js` with the new `fetch` and `parcelIdentifier` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

Run it again: `pipeline/run.sh` (live requests to `24.173.220.132` under its host lock; PDFs stay in the
run directory and are never committed).

## Findings

- Listed 2026-12-08..2026-12-10: 21 security instruments kept by type name.
- Fetched 3 of 3: 3 detail pages + 3 free preview PDFs (Document/View); certified copies are sold per page through the site cart, never used.
- `record` and `seed` (county `parcelIdentifier`):

| Instrument | PDF pages | Pages read | Loan amount | Note date | Maturity | Lender | Borrowers | Parcel printed | Property address | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 399433 | 9 | [1, 2, 3, 4] | 8593.64 | - | 2052-08-01 | Secretary of Housing and Urban Development | - | - | 840 CACTUS LN, COPPERAS COVE, TX 76522 | held: no parcel number on the document | missing note_date |
| 399409 | 15 | [1, 2, 3, 4] | 98855 | - | - | - | - | - | - | held: no parcel number on the document | missing note_date; missing maturity_date |
| 399402 | 6 | [1, 2, 3, 4] | 500000 | - | - | - | - | - | - | held: no parcel number on the document | missing note_date; missing maturity_date |

- CLI: no seeded loan (Texas deeds of trust print a legal description, no CAD id), so no transform; the Seedless input fails on CLI 230def2.
- Held back: loans without a Seed need Seedless Mortgage groups (elephant-cli#299); CLI 230def2
  stops without `parcel.json`/`address.json`.
- The receipt held, per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`,
  `county`, `sourceUrl` and `pages: [{vision}]` (the first 4 pages' OCR text captures).
  `fixture/receipt.json` is that receipt (no PDFs, no OCR text).
