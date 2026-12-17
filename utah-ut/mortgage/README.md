# utah-ut mortgage: CLI test (2026-12-17)

This tests Utah County's mortgage prepare handler and the shared county-scripts mortgage package through Elephant CLI. It uses the test host in [`_shared/mortgage-cli-test`](../../_shared/mortgage-cli-test/) with its `--also-host` option (#934), because the index and the document images are on two hosts. There is no county-specific transform: every county runs the same `dist/mortgage.zip`.

| Part | Version |
| --- | --- |
| Prepare handler | elephant-xyz/county-scripts `scripts/mortgage-utah-ut-1` (draft PR #142): `utah-ut/handler.js` (commit 2402793) |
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

Two runs on 2026-12-17, both on the 2026-12-09 window for KOI `D TR` (deed of trust). The second (01:51 AKST, `--seed index`) is current; the first (01:45, `--seed county`, printed parcel) is kept for comparison.

- **List.** 60 rows in one request: `DocKoi.asp`, 100 rows a page, starting from that date.
- **Fetch.** All 3 of 3 succeeded: entries 97255, 97258 and 97259 of 2026, with 8, 12 and 8 pages.
  - Per entry, the handler first reads the county index page `document.asp?avEntry=<entry>&avYear=<year>` (on www.utahcounty.gov, under its lock and pacing) and saves its "Serial Number(s)" on the row (`source.serials`).
  - Then `BmiSecureData.asmx/QueryVDocs` → `GetDocumentAsPdfForDownload` → `Download/<guid>/<entry>_1_2026.PDF`.
  - Each first page prints "ENT <entry>: 2026 PG 1 of n" and is a deed of trust.
  - The second run made 13 requests, at least 1.5 s apart.
- **Seed, before → after.** Before: the parcel came from the page text (`parcelIdentifier`). After: the parcel comes from the county index (`indexParcel`), where one `NN:NNN:NNNN` serial maps to the nine-digit `PARCEL_ID` by concatenation and several serials are held. The package's `seed()` still requires the document's property address. Borrower names are replaced by counts.

| Instrument | Borrowers | Index serial | Before (printed parcel) | After (index parcel) |
| --- | --- | --- | --- | --- |
| 97255-2026 | 2 read | 37:023:0003 | held: printed "37-023-003" is not the 2-3-4 form | seeded: 370230003 |
| 97258-2026 | 1 read | 34:061:0040 | held: no parcel number on the document | held: no property address on the document |
| 97259-2026 | 1 read | 43:109:0061 | seeded: 431090061 | seeded: 431090061 |

- **Node gap.** The node's `seed(record, parcelIdentifier)` sees only the OCR'd parcel, and holds a loan before calling the county rule when none is printed. So the node seeds 1/3 today. `--seed index` in `prepare.mjs` (#934) is a TEST ONLY mode that shows what an index-based seed gives (2/3). It needs a node/package change before it takes effect.
- **CLI.** Both seeded inputs went through the CLI offline against the pinned pre-lexicon-#238 cache, with every step under `ELEPHANT_OFFLINE=1 ELEPHANT_SCHEMA_CACHE_DIR=~/oracle-jobs/tx/work/schema-cache-pre238`. Result: transform 2/3 and validate 2/3, each with 0 errors; package and CAR validate both pass.
  - `loan-1` (97255, parcel 370230003): Property CID `baguqeeragzbligwc6b3wflaueomm2wzhgur2x5liztni5vfsahcsfgjw7wba`.
  - `loan-3` (97259, parcel 431090061): Property CID `baguqeera6fabv7ywjxbdzqjcin47n7hwvm5qihp5f2qdfupsjkfsqzcqntgq`.
  - Nothing was uploaded. `pipeline/run.sh` now runs these steps itself, offline (`PRE238` required), instead of `pipeline.sh`, whose first validate uses the live default cache. The Seedless loan (97258) was not run (CLI 230def2 needs elephant-cli#299).
- **Fixture.** `fixture/receipt.json` holds the second run's prepared inputs' receipts: per loan, `instrumentNumber`, `requestIdentifier`, `recordDate`, `state`, `county`, `sourceUrl` and `pages: [{vision}]`. It contains no PDFs and no OCR text.
