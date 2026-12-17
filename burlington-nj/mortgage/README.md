# burlington-nj mortgage: CLI test (2026-12-17)

Test of the county's mortgage prepare handler and the shared county-scripts mortgage package
through Elephant CLI, with the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/).
No county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-fetch-nj-2` (draft PR #138): `burlington-nj/handler.js` with the new `fetch` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

Run it again: `pipeline/run.sh` (live requests to `press.co.burlington.nj.us` under its host lock; PDFs stay in the
run directory and are never committed).

## Access check (first requests of the run, under the host lock, 2026-12-17 01:29 AKST)

- robots.txt: none (HTTP 404).
- Terms of Use (`/Press/TermsOfUse.aspx`): a Title 18 security notice ("we use software programs to monitor traffic and to identify unauthorized attempts to upload or change information") and an as-is disclaimer; no ban on automated access, no accept step.
- Disclaimer (`/press/clerk/BurlDisclaimer.htm`): information purposes only, "has a limited number of concurrent connections" (the test runs one request at a time).

## Findings

- Listed 2026-12-09 (MTG): 45 mortgages.
- Fetched 3 of 3: whole-document PDFs through the PRESS image chain (Instrument search -> View -> NavigateRecords btnImage -> ViewerNew temp TIFF -> ProcessFile.ashx PDF); each PDF's cover sheet shows its instrument number. 32 requests.
- `record` and `seed`:

| Instrument | PDF pages | Pages read | Loan amount | Note date | Maturity | Lender | Borrowers | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 6057656 | 16 | [2, 3, 4] | 312000 | 2026-08-27 | 2056-09-01 | - | - | held: no parcel number on the document | - |
| 6057651 | 19 | [2, 3, 4] | 350400 | 2026-10-08 | 2056-11-01 | - | - | held: no parcel number on the document | - |
| 6057644 | 11 | [2, 3, 4] | 310000 | 2026-10-09 | - | - | - | held: no parcel number on the document | missing maturity_date |

- CLI: no seeded loan (the cover sheet and mortgage print block and lot with the town's name, never the PAMS_PIN the county group reads), so tested but unlinked and no transform; the Seedless input fails on CLI 230def2 (needs elephant-cli#299).
- The receipt held, per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`,
  `county`, `sourceUrl` and `pages: [{vision}]` (the first 4 pages' OCR text captures).
  `fixture/receipt.json` is that receipt (no PDFs, no OCR text).
