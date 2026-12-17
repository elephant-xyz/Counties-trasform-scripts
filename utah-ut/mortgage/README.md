# utah-ut mortgage: CLI test (2026-12-17)

This tests Utah County's mortgage prepare handler and the shared county-scripts mortgage package through Elephant CLI. It uses the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/) with its `--also-host` option (#934), because the index and the document images are on two hosts. There is no county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-utah-ut-1` (draft PR #142): `utah-ut/handler.js` |
| Mortgage package | county-scripts `origin/main` 9fee3de, `mortgage-1` |
| OCR | Apple Vision on the host (`ocr.swift`), ordered with the package's `orderPage`; receipt `pages` variant |
| CLI | elephant-cli 2.0.0-alpha.0 build 230def2 |

To run it again, use `pipeline/run.sh`. It sends live requests to `www.utahcounty.gov` and `bmiwebdocs.utahcounty.gov`, each under its host lock. PDFs stay in the run directory and are never committed.

## Access check

These were the first requests of the pass, each under its host lock, on 2026-12-17 at 01:41 AKST.

- `www.utahcounty.gov/robots.txt`: `User-agent: *` / `Disallow:`. Nothing is disallowed.
- `recorder.utahcounty.gov/robots.txt`: `User-Agent: *` / `Allow: /`.
- `bmiwebdocs.utahcounty.gov/robots.txt`: none (HTTP 404).
- County terms (`www.utahcounty.gov/disclaimer.html`): "Anyone may view, copy or distribute information found within these web pages (not including the design or layout of the pages or any images thereon) for personal or informational use without owing an obligation to the County if the documents are not modified in any respect". The information is provided as is. Automated access is not banned.
- There is no login, CAPTCHA, cart or accept step. Public copies carry a "COPY" watermark.

## Findings

- **List.** The 2026-12-09 window for KOI `D TR` (deed of trust) returned 60 rows in one request: `DocKoi.asp`, 100 rows a page, starting from that date.
- **Fetch.** All 3 of 3 succeeded: entries 97255, 97258 and 97259 of 2026, with 8, 12 and 8 pages.
  - The chain is `BmiSecureData.asmx/QueryVDocs` → `GetDocumentAsPdfForDownload` → `Download/<guid>/<entry>_1_2026.PDF`.
  - Each first page prints "ENT <entry>: 2026 PG 1 of n" and is a deed of trust.
  - The run made 10 requests, at least 1.5 s apart.
- **Record and seed.** Borrower names are replaced by counts.

| Instrument | PDF pages | Pages read | Loan amount | Maturity | Borrowers | Seed | Review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 97255-2026 | 8 | [1, 2, 3, 4] | 140443.15 | 2066-12-01 | 2 read | held: printed parcel "37-023-003" is not the 2-3-4 serial form | missing note_date |
| 97258-2026 | 12 | [1, 2, 3, 4] | 68217 | 2046-11-28 | 1 read | held: no parcel number on the document | missing note_date |
| 97259-2026 | 8 | [1, 2, 3, 4] | - | - | 1 read | seeded: parcel 431090061 (printed "43-109-0061") | missing loan_amount, note_date, maturity_date (revolving-credit deed of trust) |

- **CLI.** The lane did not run `pipeline.sh`.
  - Its live `validate` uses the default schema cache, which this lane must not touch.
  - The Seedless input fails on CLI 230def2 (needs elephant-cli#299).
  - Run `pipeline/run.sh` with `PRE238=<pinned cache>` on a machine where that is allowed. The one seeded input (`loan-3`) can then go through transform, package and CAR validate.
- **Fixture.** `fixture/receipt.json` holds the two prepared inputs' receipts: per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`, `county`, `sourceUrl` and `pages: [{vision}]`. It contains no PDFs and no OCR text.
