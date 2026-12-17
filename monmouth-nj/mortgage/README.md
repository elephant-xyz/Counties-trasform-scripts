# monmouth-nj mortgage: CLI test (2026-12-17)

Test of the county's mortgage prepare handler and the shared county-scripts mortgage package
through Elephant CLI, with the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/).
No county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-fetch-nj-3` (draft PR #139): `monmouth-nj/handler.js` with the new `fetch` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

Run it again: `pipeline/run.sh` (live requests to `oprs.co.monmouth.nj.us` under its host lock; PDFs stay in the
run directory and are never committed).

## Access check (first requests of the run, under the host lock, 2026-12-17 01:29 AKST)

- robots.txt: none (HTTP 404).
- Terms of Use (`/oprs/TermsOfUse.aspx`): a Title 18 security notice and an as-is disclaimer; no ban on automated access, no accept step.
- The search page's own disclaimer: data "strictly for informational purposes only", not a title search.

## Findings

- Listed 2026-12-09 (MTG): 64 mortgages.
- Fetched 3 of 3: whole-document PDFs through the same OPRS image chain as Burlington; each PDF shows its instrument number. 33 requests.
- `record` and `seed`:

| Instrument | PDF pages | Pages read | Loan amount | Note date | Maturity | Lender | Borrowers | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026099340 | 14 | [2, 3, 4] | 442000 | 2026-11-16 | 2056-12-01 | Atlantis Mortgage Co., Inc | 2 read | held: no parcel number on the document | - |
| 2026099346 | 22 | [2, 3, 4] | 708000 | 2026-11-20 | 2056-12-01 | Reliant Home Funding, Inc | 2 read | held: no parcel number on the document | - |
| 2026099347 | 10 | [2, 3, 4] | 150000 | - | - | - | - | held: no parcel number on the document | missing note_date; missing maturity_date |

- CLI: no seeded loan (the cover sheet and mortgage print block and lot with the town's name, never the PAMS_PIN the county group reads), so tested but unlinked and no transform; the Seedless input fails on CLI 230def2 (needs elephant-cli#299).
- The receipt held, per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`,
  `county`, `sourceUrl` and `pages: [{vision}]` (the first 4 pages' OCR text captures).
  `fixture/receipt.json` is that receipt (no PDFs, no OCR text).
