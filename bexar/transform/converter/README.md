# Bexar converter (as used for the final builds)

The converter of the last permits build (Atlas 263, "part 8"), plus the Clerk deed track of the County
build. Elephant CLI 2 build 94db3af (`$ELEPHANT_CLI`, default `$BEXAR_DATA_DIR/bin/elephant-cli`).
Nothing here uploads or publishes; `../../pipeline/` does that.

## Layout

- `runner/convert.py` the parallel transform + validate runner (tracks `tax-office`, `bcad`, `sa-permits`,
  `city-permits`); `runner/build_published_db.py` builds the published seed index it reads (`_work/published.sqlite`).
- `transforms/tax-office/` Tax Office extractor: writes only 2003–2020 `tax_<year>` + seed (no property).
  The BCAD transform is `../../scripts/`; `../county/patch_light.py` packs it into `transforms/bcad.scripts.zip`.
- `tracks/<track>/` `build` (dedupe, scope, link, prepare) and `convert_one` (one property) per permit track:
  `sa-permits`, `buildsa-permits`, `city-permits`, `staged-sources`; `tracks/clerk/` is the Clerk deed track.
- `vendor/` read-only copies the tracks import: `oracle-bexar/` (sa-permits, city-permits, clerk handlers,
  `common/`), `merge/` (County merge, published records and shapes).
- `publish/` `merge_pi.py`, `finalize_pi.py`, `published_from_group.py`, `lexicon_pin.py` (Permits).

## Run

```bash
cd $BEXAR_CONVERT_DIR
nice -n 15 python3 -I runner/convert.py run --workers 4 --batch 100 --exit-when-done
```

Stop: `kill <pid in $BEXAR_DATA_DIR/converted/runner.lock>` (in-flight batches are redone on restart).
Progress: `$BEXAR_DATA_DIR/converted/progress.json`. Permit tracks are also driven one at a time by
`../../pipeline/permits/build.py drive`.

## Data decisions

- Published seeds (`published-seeds.jsonl`) are rebuilt from the published Atlas tables with
  `vendor/merge/published_records.py seeds`; 89 seeds with `{"unnormalized_address": null}` were patched to the
  published form. Sample check: 1000/1000 seed records reproduce the published CIDs.
- Tax Office output = `tax_<year>.json` + `relationship_property_tax_<year>.json` (from BCAD's property at
  merge) + Seed group.
- `transform --offline` reads a private pinned schema cache (`BEXAR_SCHEMA_CACHE`); `validate` stays online.
  A lexicon network failure requeues the batch with a shared backoff (30 s doubling to 600 s) and never
  counts as an error.

## Swapping in a newer converter

Nothing outside `converter/` imports from inside it by relative path, except the tests in `../../tests/`.
Scripts elsewhere reach it through `BEXAR_CONVERT_DIR`, which must point at this folder (or at a newer copy
of it).

Replace this folder with the new bundle's `bexar-convert/` folder, keep only the files listed under Layout,
and copy back what is not in the part-8 bundle: `tracks/clerk/`. Run `../../tests/run_tests.sh`. The bundles
leave out generated files: before a run, build the handler packages (`convert_one` does this for the permit
tracks) and the two scripts packages the runner reads:

```bash
python3 -I ../county/patch_light.py "$BEXAR_CONVERT_DIR"     # transforms/bcad.scripts.zip from ../../scripts/
(cd "$BEXAR_CONVERT_DIR/transforms/tax-office" && zip -qX ../tax-office.scripts.zip data_extractor.js *Mapping.js)
```

Each permit track reads the Seed data-group CID from `BEXAR_SEED_CID` (or a `seed-cid.txt` next to
`convert_one`). Use the Seed CID of the live lexicon manifest at build time.

The part-8 edits are in `tracks/staged-sources/lib/sources.py` (`final_inspection_date` for prestaged rows
and Balcones Heights packets, the DECK/PATIO type words) and `tracks/staged-sources/transform/handler.js`.
Differences between the tracks and the code they vendor are under each track below.

# Tracks

One section per folder under `tracks/` (these were the per-track README.md and CHANGES.md files).

## sa-permits: sa-permits track adapter (San Antonio Legacy Permit Data Portal, issued 1998-01-01..2020-11-29)

Wraps the vendored pipeline in `vendor/oracle-bexar/sa-permits` (read-only) for the parallel
runner. Every difference from the vendored code is listed under "Changes from the vendored code" below.

### Commands

```bash
T=$BEXAR_CONVERT_DIR/tracks/sa-permits
nice -n 15 $T/build $BEXAR_DATA_DIR/sa-permits <work-dir>          # one JSON summary line on stdout
$T/convert_one <work-dir>/prepared/<prop_id>.zip <props>/<prop_id>   # exit 0, or 1 + one stderr line
$BEXAR_DATA_DIR/bin/elephant-cli validate <props> --output-csv errors.csv
```

- `build` runs on `$BEXAR_DATA_DIR/venv/bin/python3 -I` (pyarrow). Single process, ~2.1 GB peak RSS
  and ~150 s for 512k rows on the trial (fixed cost is the situs index; per-row cost is small).
- `convert_one` env: `ELEPHANT_CLI` (default `$BEXAR_DATA_DIR/bin/elephant-cli`), `BEXAR_SEED_CID`
  (default `seed-cid.txt`, the live manifest `Seed.ipfsCid`
  `bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu`), `PYTHON`
  (default `$BEXAR_DATA_DIR/venv/bin/python3`). Transform is `--offline` (schemas from
  `~/.elephant-cli/schema-cache`). Temp files live in `mktemp -d <props>/.convert-<pid>.XXXXXX`
  and the finished dir replaces `<props>/<pid>` with one `mv`, so 8+ parallel calls are safe.
  The handler package `transform-v2.zip` is (re)built atomically from the vendored
  `transform/handler.js` when missing or older.
- Build inputs override env: `BEXAR_ATLAS_DIR` (default `$BEXAR_DATA_DIR/atlas/permits`),
  `BEXAR_SEEDS` (`$BEXAR_DATA_DIR/converted/_work/published-seeds.jsonl`), `BEXAR_LEXICON_DIR`
  (`$BEXAR_DATA_DIR/converted/_work/lexicon`).

### Finished capture

`$BEXAR_DATA_DIR/sa-permits/progress.json` has `"complete": true` (written by `full_capture.py` when
no window is pending, retry or running). Also check `"failed": 0` — a window that failed 5 times
does not block `complete`. `run.sh` then runs `sa_dedupe.py` and logs `dedupe exit 0` to `run.log`
(this adapter does not use that output; it reruns the same rules inside the work dir).
`build` copies the flag into `build-report.json` `summary.capture_complete` (true only when
`complete` is true and `state.json` has no pending/retry/running windows).

### What build reads

- `state.json` (`windows.<start>_<end>.status == "done"` only; split parents, running, pending,
  retry and failed windows are ignored), each done window's `raw/export/issued_*.xlsx` whose
  sha256 equals `raw/export/issued_*.xlsx.receipt.json`.
- `accela/*.csv` (lists Accela copies of Legacy permits, informational; Accela is not ingested).
- `raw/detail/<A/P#>.html` only with a matching `.receipt.json` (none exist: the full capture is
  exports only).
- Read-only: `pi_property_improvement.parquet` (published-permit dedupe), `county_address`,
  `county_address_has_parcel`, `county_parcel` (situs via `common/atlas_index.py`),
  `county_property.parquet` + `published-seeds.jsonl` + `lexicon/class__property.json`
  (published Seed and property records).

### What build writes (`<work-dir>` only)

`prepared/<prop_id>.zip` (`.tmp` + rename; stale ZIPs from an earlier run are removed; fixed ZIP
timestamps so reruns are byte-identical), `build-report.json` (`summary`, `report` counters,
`dedupe`, windows used, `built`), `unlinked.jsonl` (one line per unlinked permit with reason and
candidates), `situs.tsv`, `dedupe/{report.json,kept_ap_numbers.txt,dropped.jsonl,accela_copies_to_drop.json}`.

### Trial (2026-11-26, capture ~24% done: 298 of 1,253 windows, 1998-2003)

512,165 rows; 0 within-capture duplicates; 0 published-number drops (no post-2020 window yet);
0 out of scope; linked 237,604 (213,753 street+zip, 23,851 street-unique-no-zip); ambiguous 6,500;
unmatched 225,640 + 42,421 without a street number; 50,638 linked properties, 434 of them without
a published seed/property (1,988 permits); 50,204 prepared ZIPs holding 235,616 permits.
50 ZIPs converted, `validate`: 50/50 succeeded, 0 errors. Replay fixture `replay-1109099`:
vendored `handler.test.js` passes; through `convert_one` the output equals `expected-output.json`
except `property_improvement_1.request_identifier` = `1632930` (the permit_rid step).

### Blockers / caveats

- Exact-address linking only (vendored rules): ~46% of rows link; the rest stay unlinked.
- No detail pages in the full capture, so every permit is export-only (fewer mapped fields).
- Rows issued 2020-11-30..2021-12-31 are dropped as out of scope (vendored boundary).

### sa-permits: changes from the vendored code (`vendor/oracle-bexar/sa-permits` and `common/`)

Unchanged and used in place: `transform/handler.js`, `scripts/add-seed.py`, `scripts/xlsx_rows.py`,
`common/atlas_index.py` (`write_situs_tsv`), `common/permit_rid.py`.

`build` (replaces `scripts/sa_dedupe.py` + `scripts/build-prepared.py` + `scripts/fetch-published.py`):

1. Reads only `state.json` windows with status `done` whose XLSX sha256 equals its receipt;
   `build-prepared.py` read every `*.xlsx` in a directory, which on a live capture includes
   in-progress and split-parent exports.
2. Dedupe output goes to `<work-dir>/dedupe/`, not `<capture-root>/dedupe/` (capture is read-only).
   Same rules. The dedupe result is now applied: rows whose A/P # is a published permit number are
   not built (the vendored scripts produced `kept_ap_numbers.txt` but `build-prepared.py` never
   read it). Within-capture duplicates: first window in `state.json` key (date) order wins, as in
   `sa_dedupe.py` (`build-prepared.py` used file-name order); 0 duplicates on the trial.
3. Published records come from local files (`lib/published_local.py`) instead of IPFS per account:
   parcel/address from `published-seeds.jsonl`, property from `county_property.parquet` with the
   `published_records.py entity()` null rule, joined on property_cid. Checked against the replay
   fixture: property, parcel and address are equal to the IPFS blocks of 1109099.
4. Linking is done while streaming rows (linked rows kept as JSON text) to bound memory; rules
   unchanged. Unparseable `Iss. Date` is counted as `out_of_scope_no_issue_date` instead of crashing.
5. ZIP entries get a fixed timestamp (1980-01-01) so reruns are byte-identical; written `.tmp` +
   `os.replace`; ZIPs not in the current build are removed. Entry contents unchanged.
6. Detail pages are used only when their `.receipt.json` exists and its sha256 matches.
7. `build-report.json` keeps the vendored counters under `report` plus a `summary`; the unlinked
   list moved to `unlinked.jsonl` (too large for one JSON on the full capture).

`convert_one` (replaces the per-ZIP loop of `scripts/run-transform.sh`): `--offline`, Seed CID
from `seed-cid.txt`/`BEXAR_SEED_CID` instead of a manifest fetch per run, private temp dir +
rename, then `common/permit_rid.py` (README step after transform).

#### 2026-11-27: USPS-normalized and suffix-less street matching

`build` link step (`lib/addr_norm.py`, rules in order; a later rule runs only when the earlier ones found
no candidate, so an ambiguous match is never resolved by a looser rule):

1. `street+zip` / 2. `street-unique-no-zip` on the raw street key (unchanged).
3. `normalized:street+zip` / `normalized:street-unique-no-zip`: the same two rules after USPS Pub 28
   normalization of the street suffix (C1, incl. common variants) and directionals (C2) on both the
   permit key and the situs key. Several candidates -> `ambiguous-normalized`.
4. `bare-street+zip`: normalized key without its suffix, only with a zip and only when exactly one
   property has that bare key in the same zip. Several -> `ambiguous-bare`. Never without a zip.

Every link is written to `links.jsonl` (permit_number, pid, basis, key, zip); the build report has
`summary.linked_by_basis` and `summary.unlinked_by_reason`. `BEXAR_SITUS_TSV` links against an existing
situs index instead of regenerating it from the Atlas county tables; its path and sha256 are recorded in
`summary.situs_tsv`. `BEXAR_SA_MATCH=raw` gives the previous rules (checked: byte-identical prepared ZIPs).

#### 2026-11-27: link rules moved to lib/situs_link.py

The rule cascade above moved unchanged from `build` into `lib/situs_link.py` (`SitusIndex`), which the
buildsa-permits track also uses. Checked by rerunning `build` on the #188 inputs: summary, `links.jsonl`,
`unlinked.jsonl`, `dedupe/report.json` and all 237,744 prepared ZIPs are byte-identical.

## buildsa-permits: buildsa-permits track (City of San Antonio BuildSA, Accela Citizen Access)

San Antonio's current permit system, BuildSA (`aca-prod.accela.com/COSA`). It is captured as
general-search exports, one CSV per module and date window (Building, Fire, LandDevelopment,
PublicWorks), by `capture/permits/buildsa-accela/buildsa.mjs run`, and each CSV has its own `.receipt.json`. The published
open-data records of TX/bexar/property_improvement come from the City's own extract of this system
(building and trade permits). This track adds BuildSA records that extract does not have, in the same
record shape.

### Prepare and transform with Elephant CLI 2 (no Seed)

`prepare/handler.js` is an Elephant CLI 2 prepare workflow; `transform/handler.js` reads only what it
captures. One record is one permit, so one Property Improvement group holds one `property_improvement`
and its `normalized_address` (`property_improvement_has_address`). It needs no Seed, parcel or property.

```bash
T=$BEXAR_CONVERT_DIR/tracks/buildsa-permits
(cd $T/prepare && zip -X /tmp/buildsa-prepare.zip handler.js)
(cd $T/transform && zip -X /tmp/buildsa-transform.zip handler.js)
elephant-cli prepare list --prepare-zip /tmp/buildsa-prepare.zip \
  --from 2026-12-14 --to 2026-12-16 --output-jsonl rows.jsonl --json
sed -n '1p' rows.jsonl > record.json
elephant-cli prepare fetch --prepare-zip /tmp/buildsa-prepare.zip --input record.json --output-zip prepared.zip --json
elephant-cli transform --input-zip prepared.zip --transform-zip /tmp/buildsa-transform.zip \
  --data-group "Property Improvement" --embed-captures --output-zip pi.zip
elephant-cli validate pi.zip
elephant-cli hash pi.zip --output-car pi.car && elephant-cli validate pi.car
```

- **HTTP only.** One export is a cookie session on `Cap/CapHome.aspx?module=<Module>`: GET the form,
  POST the search with the date window (with `Referer` and `Origin`, or the portal refuses it as a
  cross-site request), POST the grid's export button, then GET `Export2CSV.ashx` (the CSV).
- **`list`** exports each module (`--params '{"modules":["Building"]}'`, default Building) one day at a
  time and returns one row per in-scope permit: `{request_identifier: <Record Number>, module, date,
  record_type, status, address}`. Scope as below (Record Types of `RECORD_TYPE`, issued, not Hansen
  copies or TMP records), and the record has an Address. `portal_total` counts every exported record.
- **`fetch`** exports the permit's module and day again and saves it as capture `permits`
  (`captures/permits.csv`, `sourceUrl` `https://aca-prod.accela.com/COSA/Export2CSV.ashx…`, so the
  bundled CLI picks this handler). A search that matches one record redirects to its detail page, so
  there is no single-permit CSV; `fetch` fails when the permit is not in its day's export.
- **transform** reads the row whose Record Number is `captures.json` `request_identifier`, maps it with
  `RECORD_TYPE` as before (no `source_http_request` on the record) and parses its Address into the
  normalized address: number, directions, street name, Pub 28 suffix, unit (a designator, or a number
  after the suffix outside numbered routes), city (the City's spellings and its ETJ as SAN ANTONIO),
  TX, ZIP and ZIP+4, country US. `--embed-captures` writes the CSV as the source document of its request.

`build` and `convert_one` below fed the earlier handler (one ZIP per BCAD property with its County
`property` record, then a Seed added after transform). They do not run with the handler above.

### Commands (per-property build, earlier handler)

```bash
T=$BEXAR_CONVERT_DIR/tracks/buildsa-permits
BEXAR_ATLAS_DIR=<county tables> BEXAR_SEEDS=<seeds.jsonl> BEXAR_SITUS_TSV=<situs.tsv> \
BEXAR_PUBLISHED_PI_DIR=<group appended to> \
  $BEXAR_DATA_DIR/venv/bin/python3 -I $T/build <capture-part> <work-dir>   # one JSON summary line
$T/convert_one <work-dir>/prepared/<prop_id>.zip <props>/<prop_id>      # exit 0, or 1 + one stderr line
```

- `<capture-part>`: window CSVs `<Module>_<start>_<end>.csv` and their receipts, in `buildsa-raw/` or
  at the top level. `state.json` is optional; only its failed windows that never completed are reported.
  A window is read only when its CSV sha256 and row count equal its receipt.
- `BEXAR_ATLAS_DIR`: `county_address`, `county_address_has_parcel`, `county_parcel`, `county_property`
  `.parquet` of the County group on main. `BEXAR_SEEDS`: the seeds built from the same tables
  (`build_seeds.py`, every record CID-checked). Without `BEXAR_SITUS_TSV` the situs index is regenerated
  (`common/atlas_index.py`).
- `BEXAR_PUBLISHED_PI_DIR`: `property_improvement.parquet` + `parcel.parquet` of the group the result is
  appended to. Its numbers decide the dedupe (below).
- `BEXAR_BUILDSA_LINKS_FILE` (optional): `{ap_number, bcad_prop_id, rule}` JSONL(.gz), as sa-permits'
  `BEXAR_SA_LINKS_FILE`. When set, only listed records are linked, each to its listed property, and the
  address rules are not used; scope and the dedupe against `BEXAR_PUBLISHED_PI_DIR` still apply.
- `convert_one`: `elephant-cli transform --offline` with `transform/handler.js` (data group
  "Property Improvement"), then the vendored `sa-permits/scripts/add-seed.py` and `common/permit_rid.py`,
  as `sa-permits/convert_one` does. The runner (or `pipeline/permits/build.py drive`) validates each batch online.

### Rules

- **Dedupe within a part:** one row per Record Number, first window in (module, start, end) order. A
  record that is in both a week window and its month window is read once.
- **Scope:**
  - Record Types in `handler.js` `RECORD_TYPE` (the build reads its keys). Types with published
    open-data records use those records' (improvement_type, improvement_action). Fire systems
    (FireProtectionSystem), Tree Permit (VegetationRemoval), Sidewalk-Curb and Commercial Street
    Improvement (RightOfWayPermit), and Billboard Demolition are added.
  - Out of scope: certificates of occupancy, signs, garage sales, short-term rentals, banners,
    operating and occupancy licences, registrations, plan reviews and studies.
  - Also dropped: TMP records, converted Hansen masters (`<seq>-<A/P#>`, already in sa-permits), and
    statuses of permits that were never issued (`NOT_ISSUED`: Withdrawn, Under Review, Fees Due, ...).
- **Fields:**
  - The export Date becomes `permit_issue_date`, except for status COO Issued, where Date is the
    filing date.
  - `improvement_status`, `completion_date` and `contractor_type` are null and `permit_required` is
    true, as in the published records.
  - `source_http_request` is the window's search postback: POST to `CapHome.aspx`, with
    module/TabName in `multiValueQueryString` and the window dates in the form body.
- **Linking:** the Address (`<street> [unit] <city>, TX <zip>`; state, zip and city optional) becomes a
  street key and zip. It is then matched with the sa-permits rules in `tracks/sa-permits/lib/situs_link.py`:
  raw, then USPS-normalized, then the bare street key with a zip. The Fire and LandDevelopment exports
  have no Address column, so their records are reported as `no_address_in_export`.
- **Dedupe against `BEXAR_PUBLISHED_PI_DIR`:**
  - A BuildSA record of an earlier part (source `aca-prod.accela.com`) is dropped by number, wherever it is.
  - Any other permit is dropped when its number is already published on the same property, or on
    another property (no second copy).

### Parts (a series appended to one pending build)

Each new capture part is built into its own work dir. Its `BEXAR_PUBLISHED_PI_DIR` is the tables of the
pending build (`<finalize out>/tables/{property_improvement,parcel}`), so numbers already in earlier parts
are dropped. Its props are then passed to `finalize_pi.py` together with the earlier parts. The merge base
stays the live Atlas group (`publish/published_from_group.py` on that group's directory).

## city-permits: city-permits track adapter (Converse, Universal City SmartGov; Leon Valley; Balcones Heights; SWQ)

Wraps the vendored pipeline in `vendor/oracle-bexar/city-permits` (read-only) for the
parallel runner. Every difference from the vendored code is under "Changes from the vendored code" below.

### Commands

```bash
T=$BEXAR_CONVERT_DIR/tracks/city-permits
nice -n 15 $T/build $BEXAR_DATA_DIR/city-permits <work-dir>          # one JSON summary line on stdout
$T/convert_one <work-dir>/prepared/<prop_id>.zip <props>/<prop_id>   # exit 0, or 1 + one stderr line
$BEXAR_DATA_DIR/bin/elephant-cli validate <props> --output-csv errors.csv
```

- `build` runs on `$BEXAR_DATA_DIR/permits-venv/bin/python -I` (pdfplumber 0.11.8 + pyarrow 21; Leon
  Valley needs pdfplumber). Single process; trial: 80 s, 2.4 GB peak RSS (Atlas situs index +
  59 PDFs).
- `convert_one`: two offline `elephant-cli transform` runs (`transform/handler.js` as
  "Property Improvement", `transform/seed-handler.js` as Seed), unzipped flat into the property
  dir as `run-samples.sh` does, then `common/permit_rid.py`. Env `ELEPHANT_CLI`, `BEXAR_SEED_CID`
  (default `seed-cid.txt` = live manifest Seed CID; also checked against the Seed root the CLI
  writes), `PYTHON`. Private `mktemp -d <props>/.convert-<pid>.XXXXXX`, one `mv` at the end;
  safe 8-way parallel (tested). Packages `pi.zip`/`seed.zip` are rebuilt atomically from the
  vendored handlers when missing or older. A parcel whose permits are all out of scope exits 1
  with `no property_improvement written (all permits out of scope)`; `build` already skips
  those, so this should not occur.
- Build input env overrides as in sa-permits: `BEXAR_ATLAS_DIR`, `BEXAR_SEEDS`, `BEXAR_LEXICON_DIR`.

### Finished capture

`$BEXAR_DATA_DIR/city-permits/progress.json` `"complete": true`, equivalently `"phase": "complete"`
(set by `capture/permits/smartgov/smartgov.py full` after static sources, SmartGov enumeration of both cities and the 4
SmartGov detail rounds). `"failed"` then counts SmartGov GUIDs still not ready after 4 rounds;
`"remaining"` is null until both cities' `smartgov/ids/<city>/done.json` exist. `run.sh` logs
`capture exit 0` to `run.log`. `build` copies the flag into `build-report.json`
`summary.capture_complete`.

### What build reads (completed items only)

- `smartgov/details/<guid>/receipt.json` with `"ready": true` and sha256 of the gunzipped
  `detail.html.gz` equal to the receipt (ready:false / mid-rewrite pages are skipped and counted).
- `leon-valley/*.pdf` with a `*.receipt.json` of `http_status` 200 and matching sha256; the
  record's `source_http_request.url` is the receipt's URL.
- `cloudpermit/search-applications-skip*.json` and `swq/swq-*.json` pages with 200 receipts and
  matching sha256 (Cloudpermit dedupe by record id across pages; a short total is an extract error).
- Read-only Atlas tables `county_address`, `county_address_has_parcel`, `county_parcel` (linking,
  vendored `link_bcad.py --atlas-tables`), `county_property.parquet` + `published-seeds.jsonl`
  (published Seed and property records).

### What build writes (`<work-dir>` only)

`records.jsonl`, `link/{linked,unlinked,lookups}.jsonl`, `prepared/<prop_id>.zip` (`.tmp` +
rename, fixed ZIP timestamps, stale ZIPs removed), `build-report.json` (`summary`,
`extract_stats`, `extract_errors`, `link_by_source`, skipped lists, `built`).

### Trial (2026-11-26, capture phase `smartgov-enumeration`)

9,920 records: Leon Valley 6,651 (59/59 PDFs, 0 parse errors), SWQ 3,231, Cloudpermit 37 (37/37),
SmartGov 1 (Converse; 74 detail receipts still `ready: false`). Linked 3,821 (LV 3,785,
Cloudpermit 35, SmartGov 1); ambiguous 277 (LV); unmatched 2,596 (LV 2,425 no BCAD match + 164
unparseable address; Cloudpermit 2 prop_id not in BCAD; SWQ 5 without geometry); SWQ 3,226
unlinked by operator default. 1,328 linked parcels: 10 not in the published county group, 156
with only out-of-scope (EXCLUDE) Leon Valley types (794 out-of-scope permits in total), 1,162
prepared ZIPs holding 3,522 permits. 50 converted (every non-LV ZIP + an LV spread):
`validate` 50/50, 0 errors. Parcel/address/property in the ZIPs equal the vendored
`build_inputs.py` output from the county tables (193/193 compared).

### Blockers / caveats

- SmartGov (Converse, Universal City) details are not yet captured: enumeration is running
  (5,390 GUIDs known) and the detail round so far yields `ready: false` (HTTP null/405). Universal
  City has no records yet. Rerun `build` when `complete` is true.
- SWQ is never linked (operator default), so it produces no ZIPs.
- Leon Valley links by exact situs only: 57% of its rows link.

### city-permits: changes from the vendored code (`vendor/oracle-bexar/city-permits` and `common/`)

Unchanged and used in place: `transform/handler.js`, `transform/seed-handler.js`,
`link/link_bcad.py` (run as a subprocess with `--atlas-tables $BEXAR_DATA_DIR/atlas/permits`, no
per-PDF sampling), every parser in `extract/extract_records.py` (imported), `common/atlas_index.py`,
`common/permit_rid.py`.

1. `lib/extract_full.py` replaces the four `*_records()` iterators of `extract_records.py`, which
   read the sample layout (`search-applications.json`, `swq-all.json`, Leon Valley seed CSV). It
   reads the full-capture layout of `capture/full_capture.py` and only completed items (receipt
   ready/200 + sha256 match). Field mapping, PII withholding and record shape are unchanged.
   Differences: the Leon Valley URL comes from each PDF's receipt (not a seed CSV/default URL);
   Cloudpermit pages are unioned and deduped by id (total-count checked over all pages instead of
   one page); SWQ has no OBJECTID sample filter; a SmartGov page failing its readiness check or a
   PDF failing to parse is recorded in `build-report.json extract_errors` instead of aborting.
2. `build` replaces `prepare/build_inputs.py`: parcel/address from `published-seeds.jsonl`,
   property from `county_property.parquet` with the `published_records.py entity()` null rule
   (vendored `record()` dropped every null; identical on all 193 compared parcels). Same ZIP
   entries, names and JSON formatting; fixed ZIP timestamps, `.tmp` + rename, stale ZIPs removed.
3. Parcels whose linked permits are all Leon Valley types the handler maps to `EXCLUDE` (keys read
   from `transform/handler.js`) get no ZIP and are counted (`run-samples.sh` transformed them and
   skipped the empty output). Mixed parcels keep every record in `permits.json`, as before.
4. `convert_one` = the per-ZIP loop of `run-samples.sh` with `--offline`, no exit-2 retry (offline
   needs no manifest), private temp dir + rename, then `common/permit_rid.py`.

## staged-sources: staged-sources track (staged first-permit sources for Bexar permits part 4)

One track for small sources that other threads staged as link sets: TDHCA manufactured-home
installations and TWDB water-well reports (both **secondary state sources**), San Antonio
Demo_Permits and ROW Permitting layers, Olmos Park, Balcones Heights and China Grove council-packet
permit lists, and Universal City SmartGov parcel pages. Each source has a loader in
`tracks/staged-sources/lib/sources.py` that turns it into one record shape; one handler
(`tracks/staged-sources/transform/handler.js`) maps that shape to `property_improvement`.

### Commands

```bash
T=$BEXAR_CONVERT_DIR/tracks/staged-sources
BEXAR_ATLAS_DIR=<county tables> BEXAR_SEEDS=<seeds.jsonl> BEXAR_SITUS_TSV=<situs.tsv> \
BEXAR_PUBLISHED_PI_DIR=<group appended to> \
  $BEXAR_DATA_DIR/venv/bin/python3 -I $T/build <sources.json> <work-dir>   # one JSON summary line
$T/convert_one <work-dir>/prepared/<prop_id>.zip <props>/<prop_id>      # exit 0, or 1 + one stderr line
```

`<sources.json>` maps each loader name (`tdhca`, `twdb`, `sa-demolition`, `sa-row`, `olmos-park`,
`balcones-heights`, `china-grove`, `universal-city`) to its staged files; a source not named is
skipped. `convert_one` is `city-permits/convert_one` with this track's handler and
`lib/set_rid.py` in place of `common/permit_rid.py`.

### Rules

- **Receipts:** a page, packet or yearly ZIP is read only when its sha256 equals its receipt (and,
  where the receipt has one, its HTTP status is 200).
- **Linking:** TDHCA and Olmos Park link by address with `tracks/staged-sources/lib/linker.py` (the
  sa-permits rules, then situs rows that print the city instead of a zip; units, lots and spaces
  removed; exactly one property or unlinked). The other sources carry the sender's BCAD link
  (TWDB: point inside exactly one parcel, at least 5 m from its edge; ROW: address and/or point;
  BH, CG: house number + street within the city's zips; UC: parcel page whose situs has one BCAD
  account). A BCAD account without a published County record is skipped.
- **Scope:** TWDB drops Injection and Test Well. Balcones Heights drops the sender's
  non-construction rows, rows with no printed category and rental registrations (RPRIP). China
  Grove drops food licences, business registrations, temporary signs and plat recordings.
  Universal City drops temporary-use permits and the multi-BCAD situs rule.
- **Dedupe:** a numbered record is dropped when its number is already published on the same
  property; a San Antonio record also when its number is published on any property.
- **Fields:** nothing is inferred. `permit_number` is the jurisdiction's own number, or absent
  (TDHCA, TWDB, China Grove print none); `request_identifier` is that number or the source key.
  Types and actions come only from printed text (Olmos Park: one trade only when every fee name
  that states a trade states the same one). Dates only as printed: TDHCA install date and TWDB
  drilling end date as `completion_date`, Olmos Park only a printed Issued Date. `permit_required`
  is not written for the two state sources.
- **No PII:** names, phones, e-mail addresses and driller/installer/contractor text are not copied;
  no contractor is written.

## clerk: clerk track (Bexar County Clerk deeds -> County group sales_history/deed/file/person/company)

Full-scale run of the pilot converter in `vendor/oracle-bexar/clerk` (handler.js unchanged; its
`node --test handler.test.js` passes 8/8). Link rule, numbers and the merge rule: `docs/bexar-sources.yaml`
`clerk` and `merge`.

```bash
L=tracks/clerk/lib
# 1. BCAD deed-history index + account-list seeds from the BCAD capture tars (zips stay in memory)
python3 -I $L/bcad_deed_index.py <tar|-> <label> parts/<label>.jsonl 12; python3 -I $L/merge_deed_index.py parts/ bcad-index/
python3 -I $L/bcad_seed_index.py <tar|-> bcad-seeds/<label>.jsonl 12
# 2. join every Clerk row to the index (instrument / volume-page only)
python3 -I $L/join.py $BEXAR_DATA_DIR/clerk bcad-index/bcad-deed-index.jsonl clerk-join 16
# 3. one prepared ZIP per linked property, 4. transform + Seed + validate on all cores
python3 -I $L/build_inputs.py $BEXAR_DATA_DIR/clerk clerk-join bcad-index/bcad-deed-index.jsonl bcad-seeds clerk-prepared 12
tracks/clerk/run --prepared clerk-prepared --out clerk-out --workers 16
```

`run` resumes from `ledger.jsonl`. It does not use `runner/convert.py` (macOS binary sha256, max 8 workers,
needs `published.sqlite`, online validate). 2026-11-27 on 16 cores: 607,601 properties in 750 s.
