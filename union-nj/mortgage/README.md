# union-nj mortgage: CLI test (2026-12-16)

Test of the county's mortgage prepare handler and the shared county-scripts mortgage package
through Elephant CLI, with the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/).
No county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-fetch-nj-1` (draft PR #111): `union-nj/handler.js` with the new `fetch` and `parcelIdentifier` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

Run it again: `pipeline/run.sh` (live requests to `clerk.ucnj.org` under its host lock; PDFs stay in the
run directory and are never committed).

## Findings

- Listed 2026-12-10: 72 mortgages, one page, no Next link.
- Fetched 3 of 3: 1 date search (session), 3 Viewer pages, 3 PDFs (/UCPA/rvi/...pdf); the site's Terms of Use cap searches at 150 an hour.
- `record` and `seed` (county `parcelIdentifier`):

| Instrument | PDF pages | Pages read | Loan amount | Note date | Maturity | Lender | Borrowers | Parcel printed | Property address | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100052 | 4 | [2, 3, 4] | 12700 | 2026-10-21 | - | - | TRANSFER OR ASSIGNMENT | - | - | held: no parcel number on the document | missing maturity_date |
| 100053 | 11 | [2, 3, 4] | 100000 | 2026-12-04 | 2057-01-01 | KIND LENDING, LLC | - | 2006 | 153 WILLOW AVE, GARWOOD, NJ 07027-1324 | held: parcel 2006 is not in union-nj's parcel number form | - |
| 100054 | 9 | [2, 3, 4] | 350854.21 | - | - | LAKEVIEW LOAN SERVICING, LLC BY | NELSON R CASTELLANOS, JOHANNA C CASTELLANOS | - | - | held: no parcel number on the document | missing note_date; missing maturity_date |

- CLI: no seeded loan, so no transform; the Seedless input fails on CLI 230def2 (`cannot read input/address.json`).
- Held back: loans without a Seed need Seedless Mortgage groups (elephant-cli#299); CLI 230def2
  stops without `parcel.json`/`address.json`.
- The receipt held, per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`,
  `county`, `sourceUrl` and `pages: [{vision}]` (the first 4 pages' OCR text captures).
  `fixture/receipt.json` is that receipt (no PDFs, no OCR text).
