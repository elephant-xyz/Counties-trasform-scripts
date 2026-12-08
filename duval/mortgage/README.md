# Duval mortgages (Mortgage data group)

Flow per `mortgage-index-harvest` (team kit 0.219.2). Node 22.15+ (zstd), `ORACLE_RUNTIME` =
the team kit's `skills/use-oracle/runtime` with `npm ci` done. Findings and measurements:
`../docs/duval-mortgage-findings.md`.

Environment: `ORACLE_RUNTIME` (above); `MORTGAGE_DOCUMENTS_BUCKET` (the team's private
mortgage documents bucket, us-east-2) and `AWS_PROFILE` for step 2b; `ATLAS_GATEWAY`
(optional, default `https://ipfs.filebase.io`) for step 3.

| Step | Script | Output |
|---|---|---|
| 1. Index | `harvest-closings.mjs --from YYYYMMDD --to YYYYMMDD --out <run> [--window month]` | `windows/{mortgage,deed}/<from>-<to>.jsonl` + `.ready.json` (listed rows = portal Total, duplicates kept once, sha256); `.split.json` for halved windows; `years/<year>.ready.json` |
| 2a. Enrich (clerk) | `enrich-index.mjs --run <run> --sample N --seed S`, `--instruments a,b` or `--year YYYY [--workers N]` | `stage/documents/FL/duval/<year>/<instrument>/index.json` (`clerk` + `transaction`), `raw/detail/<year>/*.html.gz`, `enrich/<selection>.summary.json`, `enrich-failures.jsonl` (with reason) |
| 2b. Store (S3) | `store-index.mjs --run <run> [--dry-run]` | Back up the stored `index.json` to `index-backups/FL/duval/<year>/<instrument>/index.json`, then add `clerk` + `transaction`; download the PDF when none is stored |
| 2c. Read back | `verify-store.mjs --run <run>` | Counts: original keys kept, backups are originals, sections equal the staged copies |
| 3. Transform (clerk PIN, else one closing-deed PIN) | `transform-mortgages.mjs --index-s3 [--instruments <run>/sample.json] --tables <Atlas tables CID> --cache <dir> --manifest <manifest.json> [--pdf-cids <map.json|jsonl>] --out <run>/transform` | `groups/mortgage/<parcel>/data/…` (v6, current lexicon: `parcel_has_loan` from the Seed parcel; every clerk grantor as `person` / `company` with `person_has_loan` / `company_has_loan`, `borrowers.mjs`; `file` + `loan_has_file` for loans in the PDF CID map; `loan_identifier` `12031:<instrument>`, `recording_date`), `links/<instrument>.json` (decision, method `clerk_pin` / `closing_deed_pin`, S3 key + sha256 of each input), `unpublished.jsonl` (name-only and other unpublished, no names), `transform-summary.json` (counts by year), `review-sample.csv` |
| 4. Validate | `elephant-cli validate <run>/transform/groups/mortgage/<parcel>` | 0 error rows |

Full history: `../pipeline/run-mortgage-full.sh <job dir> [from] [to]` runs step 1 in the
background and step 2a year by year, newest first, as each year's windows are ready (env
`WORKERS`, default 8 measured sessions; on HTTP 403/429 it pauses and halves them). Steps
2b–4 run per year afterwards.

Stage 2 (IPFS) of a packed group: `../pipeline/upload_small_group.sh <pack dir>` (Filebase;
falls back to `bundle-tables-car.mjs` when Filebase refuses `tables.car`).

Publication rule (the only linking method): a mortgage is published only when its own clerk
metadata gives a parcel: `clerk.parcelIdentifier` (its PIN #, or the PIN in its clerk legal), else
`transaction.deedParcels` when it holds exactly one parcel (the closing deed under the same clerk
TransactionId). No legal-text, lot/block, address, Atlas-deed or name matching. Atlas is read only
to find the property with that `parcel_identifier`. Name-only mortgages are not published
(`no_parcel_in_metadata`). Input needs clerk `duval-detail-v3`. See the findings doc.

Field inventory for the findings: `inventory-fields.mjs --run <run>` (offline).
One-time repair: `relocate-backups.mjs --run <run>` moved backups written under the wrong
key before 2026-12-03 (copies only; nothing deleted).

Tests (offline, no `ORACLE_RUNTIME` needed):

```bash
node --test duval/tests/mortgage/*.test.mjs
```

`tests/mortgage/make-replay-fixture.mjs` rebuilds `fixtures/mortgage/replay/` (synthetic
Atlas tables and `index.json` files, one per decision path, plus the expected output) and
`make-detail-fixture.mjs` the parser fixture from one captured detail page.

Modules: `borrowers.mjs` (grantor → person/company, marker list, name split), `acclaim-client.mjs` (paced session, stops on 403/429, new session and one retry after 401), `clerk-parse.mjs`,
`atlas-tables.mjs` (Parquet + zstd; `fixture-tables.mjs` is its offline stand-in),
`atlas-records.mjs` + `dag-json.mjs` (seed and property rebuilt from tables, verified by CID),
`index-source.mjs` (transform inputs from S3 or a folder), `s3-keys.mjs` (bucket key layout). `atlas-archive.mjs` reads single archive blocks through
a gateway (not used by the transform).
