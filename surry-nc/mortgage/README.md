# surry-nc mortgage: CLI test (2026-12-17)

Test of the county's mortgage prepare handler and the shared county-scripts mortgage package
through Elephant CLI, with the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/).
No county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-fetch-nc-2` (draft PR #140): `surry-nc/handler.js` with the new `fetch` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

Run it again: `pipeline/run.sh` (live requests to `rod.co.surry.nc.us` under its host lock; PDFs stay in the
run directory and are never committed).

## Access check (first requests of the run, under the host lock, 2026-12-17 01:29 AKST)

- robots.txt: none (HTTP 404).
- No terms or disclaimer page on the records host (the app's menu: Consolidated Land Index, Old Index Books, Vital Records, View Images, Help); no login, CAPTCHA or accept step.
- The vendor, Courthouse Computer Systems, bans ClaudeBot in robots.txt on its own hosted site (courthousecomputersystems.com); this county-hosted install has no such rule.

## Findings

- Listed 2026-12-09 (DT): 11 deeds of trust.
- Fetched 3 of 3: whole-document PDFs from viewimageframe.asp (tif2pdf) -> ProcessedImages; each first page shows the row's BK/PG and DOC#. 10 requests.
- `record` and `seed`:

| Instrument | PDF pages | Pages read | Loan amount | Note date | Maturity | Lender | Borrowers | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 739125 | 6 | [1, 2, 3, 4] | 15000 | - | - | - | - | held: no parcel number on the document | missing note_date; missing maturity_date |
| 739126 | 20 | [1, 2, 3, 4] | 224000 | 2026-12-03 | 2042-01-01 | STATE EMPLOYEES' CREDIT UNION | 2 read | held: no parcel number on the document | - |
| 739127 | 6 | [1, 2, 3, 4] | 275000 | - | - | - | - | held: no parcel number on the document | missing note_date; missing maturity_date |

- CLI: no seeded loan (no Surry parcel rule in county-scripts yet), so no transform; the Seedless input fails on CLI 230def2 (needs elephant-cli#299).
- The receipt held, per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`,
  `county`, `sourceUrl` and `pages: [{vision}]` (the first 4 pages' OCR text captures).
  `fixture/receipt.json` is that receipt (no PDFs, no OCR text).
