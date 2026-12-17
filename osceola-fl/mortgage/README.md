# osceola-fl mortgage: CLI test (2026-12-16)

Test of the county's mortgage prepare handler and the shared county-scripts mortgage package
through Elephant CLI, with the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/).
No county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-fetch-fl-1` (draft PR #110): `osceola-fl/handler.js` with the new `fetch` and `parcelIdentifier` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

Run it again: `pipeline/run.sh` (live requests to `officialrecords.osceolaclerk.org` under its host lock; PDFs stay in the
run directory and are never committed).

## Findings

- Listed 2026-12-10: 38 mortgages (MTG, MTG1-3), portalTotal 38, complete.
- Fetched 3 of 3: 3 PDFs from BrowserView api/pdf (anonymous), 5 requests.
- `record` and `seed` (county `parcelIdentifier`):

| Instrument | PDF pages | Pages read | Loan amount | Note date | Maturity | Lender | Borrowers | Parcel printed | Property address | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026155721 | 24 | [1, 2, 3, 4] | 387850 | 2026-12-04 | 2053-01-01 | United Wholesale Mortgage, LLC | ADRIANA JOSE URDANETA BORREGO, KEITH CLARK ARSENAULT | - | 4402 Sagefield Drive St. Cloud , Florida 34773 | held: no parcel number on the document | - |
| 2026155955 | 20 | [1, 2, 3, 4] | 392744 | 2026-12-08 | 2057-01-01 | Trailblazer Mortgage L,L,C | JESSICA VANESSA CARRION | - | 4818 Toho Shores Drive, Saint Cloud Florida 34772 | held: no parcel number on the document | - |
| 2026155798 | 17 | [1, 2, 3, 4] | 466969 | 2026-12-09 | - | STG MORTGAGE INC | - | 29-25-31-0945-0001-3490 | 5073 Lost Key Pl Saint Cloud , Floriaa 34771 | `292531094500013490` | missing maturity_date |

- CLI: seeded loan 2026155798: transform ok; validate against the live lexicon fails (15 findings: lexicon #238, merged 2026-12-16 23:11 AKST, replaced `address` with `normalized_address` + `location` and removed `loan.legal_description_as_written`; the package and CLI 230def2 still write the old shape: a package/CLI gap, lexicon unchanged); against the pinned pre-#238 schema cache validate ok, `package` ok (property CID baguqeeraxbr75kcczlg4stvqxkz5mmxpmrj54uqfi3b7yjaz2nbcmsz6rb7q), CAR validate ok. The two Seedless loans: transform fails (`cannot read input/address.json`).
- Held back: loans without a Seed need Seedless Mortgage groups (elephant-cli#299); CLI 230def2
  stops without `parcel.json`/`address.json`.
- The receipt held, per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`,
  `county`, `sourceUrl` and `pages: [{vision}]` (the first 4 pages' OCR text captures).
  `fixture/receipt.json` is that receipt (no PDFs, no OCR text).
