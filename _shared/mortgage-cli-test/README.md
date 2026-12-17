# Mortgage CLI test (test tooling, not product code)

Runs one county's mortgage prepare handler from elephant-xyz/county-scripts and the shared
county-scripts **mortgage package** through the Elephant CLI on a Mac, for three recorded
mortgages: `list` one window, `fetch` three documents, OCR them on the host, build the prepared
input the package's `mortgage/transform.ts` header describes, then
`elephant-cli transform --data-group Mortgage --embed-captures`, `validate`, and on a pass (with a Seed)
`package` (hash + self-verified CAR) and `validate` the CAR. Nothing is uploaded or published. The transform is never forked:
every county uses the same `dist/mortgage.zip`.

## Versions

| Part | Version |
| --- | --- |
| Mortgage package | county-scripts `origin/main` 9fee3de (`mortgage/`, `version` `mortgage-1`, `pagesToRead` 4), built with `npm ci --ignore-scripts && npm run build` in a separate worktree (`~/oracle-jobs/tx/wt/cs-mortgage`) -> `dist/mortgage.zip`, `dist/mortgage/handler.js` |
| Elephant CLI | 2.6.0 (`~/oracle-jobs/elephant-cli-2-v2.6.0/elephant-cli`, default of `pipeline.sh`); 230def2 still works with `prepare.mjs --variant pages` and the old pipeline (git history) |
| OCR | Apple Vision `VNRecognizeTextRequest` (accurate, language correction), page rendered at ~200 dpi |

## Files

| File | What it does |
| --- | --- |
| `host.mjs` | Local host for a county `handler.js` (`open`/`list`/`fetch`). `tools.http.request` reaches one locked host (plus any `--also-host a,b`, for a recorder whose images sit on a second host; each keeps its own cookie jar and all share the one queue and pacing; hold every listed host's lock), one request at a time, paced >= 1.5 s, plain browser UA with "elephant-oracle open-data", redirects not followed, only cookies that host set in this run. `tools.cheerio` from the county-scripts checkout, `tools.session = {}`, `tools.store.saveDocument` to `<run>/docs/<n>/`. `tools.browser` refuses, and `params.disclaimerApproved` is always `false`: a handler that needs the operator's browser, a login, a CAPTCHA or a disclaimer approval stops and is recorded, not run. |
| `ocr.swift` | PDF -> per-page Vision boxes `[text, left, top, height, width, confidence]` (top-left origin), the `OcrItem` the package's `orderPage` reads. |
| `prepare.mjs` | Saved documents -> prepared input ZIPs. Uses the package's own exported `orderPage`, `record` and `seed`. Writes `captures.json`, `captures/receipt.json` with each loan's `pages: [{vision}]` (text captures; the CLI build here has no `ocr()`/`readCaptureBytes`, so the `document` variant cannot run), `captures/<loan>-page-<p>-vision.txt`, and `parcel.json` + `address.json` only with a Seed. |
| `pipeline.sh` | transform -> validate -> (with a Seed) `package` -> validate CAR, for every prepared input. |
| `selftest/` | Offline check of the tooling: a synthetic page (`sample-page-1.txt`, made-up names, marked as not a recorded instrument) rendered to PDF with `cupsfilter`, then OCR, prepare and pipeline. |

Per county (`<slug>/mortgage/pipeline/run.sh`):

```sh
H=recorder.example.gov
lockf -k ~/oracle-jobs/tx/work/locks/$H.lock node host.mjs list  --handler <county>/handler.js --host $H --from D --to D --out run/
lockf -k ~/oracle-jobs/tx/work/locks/$H.lock node host.mjs fetch --handler <county>/handler.js --host $H --rows run/rows.json --take 3 --out run/
# images on a second host H2: lockf -k .../locks/$H.lock lockf -k .../locks/$H2.lock node host.mjs fetch ... --host $H --also-host $H2
node prepare.mjs --run run/ --package ~/oracle-jobs/tx/wt/cs-mortgage/dist/mortgage/handler.js --fips <fips> --source-url https://$H/ [--seed document]
./pipeline.sh run/
```

## Seeds: CLI 230def2 cannot write a Seedless Mortgage group

`elephant-cli transform` 230def2 reads `input/parcel.json` and `input/address.json` for a
Transform v2 package and stops without them (`cannot read .../input/address.json`), so the
package's Seedless path (elephant-cli#299) does not run here. No county-scripts handler exports a
`parcelIdentifier` yet, so the package's `seed()` holds every loan ("no parcel rule for this
county"). `prepare.mjs --seed document` is a **test-only** stand-in: a loan whose document prints
both a parcel number and a property address gets its own input with the printed parcel (no county
normalization) and address as its Seed, so the transform, validate and hash steps can be
exercised. Output made that way is not publishable.

## Self-test result (2026-12-16)

`selftest/run.sh` on the synthetic page: Vision OCR -> `orderPage` -> `record` read
`loan_amount`/`note_amount` 250000, `parcel_id`, `property_address` and `lender_name`; it left
`note_date`, `end_date` and `borrower_names` blank on this made-up wording (review: "missing
note_date", "missing maturity_date").

- Seedless input: `transform` fails (`cannot read .../input/address.json`), as above.
- `--seed document`: `transform` writes `loan_1`, `address`, `parcel`, `parcel_has_loan_1`,
  `loan_has_address_1`, the embedded source documents and `source_http_request`; `validate` passes.
  `hash` on the transform output fails ("the property has no Seed data group": `transform` leaves
  the Seed to the handler), so `pipeline.sh` runs `elephant-cli package` (writes the Seed, hashes
  packed, self-validates) and then `validate property.car`: 0 errors, "CAR passed every check".
- The CLI loads the schema manifest from the Elephant Network on each run; it answered HTTP 502
  several times tonight and passed on retry.

## County status (Opendoor-500, mortgage_access active, 2026-12-16)

No county in scope could be run with this host: every county-scripts mortgage handler on the
named branches either needs the operator's browser, a disclaimer approval, or a login, or does not
implement `fetch` (index only), or there is no handler. The per-county reasons are in the PR
description and the lane log. No per-county folders were added, because no county produced three
documents to transform.

## Elephant CLI 2.6.0 (lane V2, 2026-12-17)

- `prepare.mjs --variant document` (default): each loan's PDF is a capture and the package OCRs it with the
  CLI's `readCaptureBytes()` + `ocr()`; one prepared input per Seedless loan. `--variant pages` keeps the old
  text-capture input for CLI builds without `ocr()`.
- `pipeline.sh`: `package` is gone (elephant-cli#312), so transform -> validate -> hash (`--output-car`) ->
  validate the CAR, seeded or Seedless. `SCHEMA_CACHE=<dir>` and `OFFLINE=1` pass `--schema-cache`/`--offline`
  as flags (v2.6.0 `prepare` ignores `ELEPHANT_OFFLINE`; this pipeline never runs `prepare`).
- Seedless loan with no borrower and no property address read: the package writes `loan_1` with no
  relationship and `validate` fails ("Unused data JSON file"). Package behaviour, recorded, not changed here.
