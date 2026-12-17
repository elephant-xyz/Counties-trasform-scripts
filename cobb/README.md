# Cobb County, GA

What was mined for Cobb County, Georgia (FIPS 13067, county key `cobb`), from which sources, and
the code that did it. The full detail is in [`docs/cobb-county-findings.md`](docs/cobb-county-findings.md)
and [`docs/cobb-sources.yaml`](docs/cobb-sources.yaml).

| Data group | Source | Result |
|---|---|---|
| County | Schneider qPublic (AppID 1051) parcel reports, one per tax account | 266,246 properties (Atlas #186) |
| Permits | Accela, the county GIS Accela extract, Cloudpermit, CivicPlus xlsx, OpenGov, Smyrna ArcGIS | 46,543 permits on 31,017 properties (Atlas #234, which includes #191, #219 and #231) |
| Mortgage records | Superior Court Clerk, Landmark Web | None yet: the site returned HTTP 500 for the whole run |

Atlas PRs (elephant-xyz/atlas), all merged:

| PR | Data | Date |
|---|---|---|
| #186 | `county` group | 2026-11-27 |
| #191 | 9,763 permits | 2026-11-27 |
| #219 | 31,167 permits | 2026-11-28 |
| #231 | 45,157 permits | 2026-11-30 |
| #234 | 46,543 permits | 2026-11-30 |

## Sources and counts

| Source | Platform | Rows | Linked | Published | Code |
|---|---|---:|---:|---:|---|
| Appraiser | qPublic | 266,553 accounts | 266,246 ready | #186 | `workflows/runtime/src/counties/cobb/capture.mjs`, `scripts/`, `capture/appraiser/` |
| Unincorporated Cobb | Accela Citizen Access `COBBCO` (logged in) | 47,510 so far | 43,007 | 23,583 | `capture/permits/permit-browser-harvest.mjs`, `capture/permits/permit-browser/accela.mjs` |
| Unincorporated Cobb, 2025 to 2026 | County GIS Accela dashboard layers | 11,144 | 10,585 | 6,733 | `workflows/runtime/src/permits/adapters/accela-gis-extract.mjs` |
| Mableton | Cloudpermit | 2,028 | 1,750 | 1,733 | `workflows/runtime/src/permits/adapters/cloudpermit.mjs` |
| Powder Springs | CivicPlus monthly xlsx reports | 2,343 | 2,103 | 1,297 | `workflows/runtime/src/permits/adapters/civicplus-xlsx-reports.mjs` |
| Smyrna | OpenGov (ViewpointCloud) | 11,174 | 10,944 | 8,594 | `capture/permits/opengov-harvest.mjs`, `capture/permits/permit-browser/opengov.mjs` |
| Smyrna, 2015 to 2020 | ArcGIS Online layers | 3,864 | 3,752 | 1,271 | `capture/permits/fetch-smyrna-legacy-arcgis.sh` |
| Austell | OpenGov (ViewpointCloud) | 4,084 | 3,752 | 3,332 | same as Smyrna |
| Marietta | SagesGov (a person ticks each reCAPTCHA) | 0 | 0 | 0 | `capture/permits/permit-browser/marietta.mjs` |
| Kennesaw, building permits | iWorQ module 600: blocked by a contractor access code | 0 | 0 | 0 | probe only (`capture/probes/`) |
| Kennesaw, Planning & Zoning | iWorQ module 601 | 487 | 476 | 0 (not permits) | `capture/permits/kennesaw-harvest.mjs` |
| Kennesaw, from qPublic pages | the Permits table of captured appraiser pages | 9,081 | 9,081 | 0 | `capture/permits/permit-browser/kennesaw-qpublic.mjs` |
| Recorder | Landmark Web | 0 | | | `capture/recorder/` |

Acworth has no portal: its permits are paper forms, and only a records request would get them.

## Layout

| Folder | Holds |
|---|---|
| `scripts/` | The qPublic appraiser transform (five scripts, a synthetic test, and its README on how to zip and run it). It is the `6efc0ca` state the full run used, saved here for the first time |
| `capture/appraiser/` | qPublic recapture on a US desktop Chrome, plus two counters for its output |
| `capture/permits/` | The browser harvesters: Accela and Marietta, OpenGov, Kennesaw, the Accela account helper, the challenge helper, the browser launcher, and the Smyrna ArcGIS fetch |
| `capture/probes/` | The portal probes run from the US desktop on 2026-11-27 |
| `capture/recorder/` | The Landmark Web recorder harvester (`cobb/`) and its shared engine (`wc-lib/`) |
| `transform/appraiser/` | Builds prepare-shaped inputs from captures, and measures field coverage |
| `transform/permits/` | The superset builders behind Atlas #219, #231, #234 and #265, with their shared source mapping |
| `pipeline/` | Publish-when-ready for the county group, the permit enqueue tick, the CAR tools, the raw-capture backup, and example systemd units |
| `ops/` | The qPublic flow-control ramp, the capture benchmark, a run monitor, and per-source permit progress |
| `workflows/` | Oracle runtime files added or changed for Cobb, on top of team-kit 0.198.0. See [`workflows/README.md`](workflows/README.md) |
| `docs/` | Sources catalog, findings, and the assessor roll request draft (not sent) |
| `tests/`, `fixtures/` | Harvester and recorder tests. One sample per source, about 106 KB in all |

## Settings

Nothing here holds a credential. The scripts read locations from the environment, and
`pipeline/systemd/cobb.env.example` lists them for the units.

| Variable | Used by | Meaning |
|---|---|---|
| `ORACLE_RUNTIME_DIR` | most scripts | The Oracle runtime with `workflows/runtime/` copied over it. Its `data/` folder is the DATA_DIR |
| `COBB_CODE_DIR` | units, `publish-when-ready.sh` | This `cobb/` folder |
| `COBB_CDP_URL` / `COBB_CDP_PORT` | harvesters / `permit-browser.sh` | CDP endpoint of the permit browser (default `http://127.0.0.1:9333`) |
| `COBB_BROWSER_PROFILE_DIR` | `permit-browser.sh`, `real-chrome-search.mjs` | A browser profile folder used only for this work, outside any repository |
| `COBB_SOCKS` | `permit-browser.sh`, `fetch-smyrna-legacy-arcgis.sh` | US SOCKS tunnel (default `127.0.0.1:1080`) |
| `COBB_EGRESS_SSH` | `cobb-us-socks.service` | SSH target of that tunnel |
| `COBB_EXPECTED_EXIT_IP` | `opengov.mjs` | The tunnel's exit IP. OpenGov pauses on any other. Unset means no check |
| `COBB_ACCELA_LOGIN_FILE`, `COBB_ACCELA_ACCOUNT_FILE` | `accela.mjs`, `accela-account.mjs` | Two JSON files outside the repository with the Accela citizen login (see `capture/permits/accela-credentials.mjs`). Never commit or log them |
| `COBB_ACCELA_INTERLEAVE` | `accela.mjs` | List:detail ratio, default `1:1`. `off` means the list first, then details |
| `COBB_ACCELA_TRIM` | `accela.mjs` | Calls the tab answers locally: default all five groups, `off` for none, or a comma list of rule names |
| `COBB_ACCELA_DETAIL_EXTRAS` | `accela.mjs` | Extra per-record calls (`workflow`). Off by default |
| `COBB_RECORDER_DIR` / `RECORDER_CDP_URL` | `capture/recorder/` | Recorder state folder (default: next to the code) and CDP endpoint |
| `CHROME_PATH`, `COBB_PROBE_DIR`, `COBB_QPUBLIC_OUT_DIR` | probes, qPublic recapture | Chrome binary, probe output folder, recapture output folder |
| `FILEBASE_ENV_FILE` | `publish-when-ready.sh` | A file that exports the Filebase keys and bucket. Never commit it |
| `ATLAS_CLONE_DIR`, `PUBLISH_APPROVER` | `publish-when-ready.sh` | Atlas checkout, and the person who authorized the publish |
| `ELEPHANT_CLI`, `NODE`, `NPM` | pipeline | Binaries (default: the ones on `PATH`) |
| `COUNTY_COVERAGE_AUTOPUSH` | `publish-when-ready.sh`, `ops/permit-progress-push.sh` | The county-coverage autopush script of prismteam-ai/meet-backfill-progress-report |
| `RESTATE_ADMIN_URL`, `COBB_JOB`, `COBB_BROWSER_JOB` | pipeline, ops | Restate admin URL (default `:19070`), appraisal job (`full-20261126`), browser harvest job (`permits-browser-20261127`) |
| `HARVEST_STATUS_FILE`, `HARVEST_WATCHDOG_LOG` | `ops/permit-progress.py` | The status and log files written by the machine's harvest watchdog |
| `AWS_PROFILE`, `AWS_REGION`, `AWS_CLI` | `pipeline/backup/` | AWS profile, region and CLI for the raw-capture backup |
| `RESTATE_DIR` | `cobb-restate.service` | Folder holding `restate-server` and its `data/` |

These runtime `.env` keys were set for Cobb:

- `CONCURRENCY_PREPARE_COBB=6`
- `PROPERTY_FIRST_PERMIT_ELIGIBLE_USAGE_TYPES_COBB=__ALL__`
- `PERMIT_BULK_DIR_COBB` set to the bulk snapshot folder
- `TRANSFORM_SCRIPTS_DIR_COBB` set to a pinned copy of `scripts/`

## Runs

Every Node script needs Node 22.18 or later and `playwright-core` (`npm install` in `capture/permits/`,
`capture/recorder/wc-lib/` and `pipeline/publish-tools/`).

**Setup.**

1. Check out the team kit at `9441b07` (0.198.0). Copy `workflows/runtime/` over
   `skills/use-oracle/runtime/`, and set `ORACLE_RUNTIME_DIR` to that runtime.
2. Start the stack: `cobb-restate`, `cobb-services` and `cobb-permits-services` from
   `pipeline/systemd/`, then `npm run register`.
3. Start the tunnel (`cobb-us-socks`). Then start the permit browser with `systemd-run` (the
   command is in `pipeline/systemd/cobb-permit-browser.service.d-selfheal.conf`).

**County group (appraiser), run `full-20261126`.**

1. Seed: `seeds/cobb.csv` from the assessor's daily tax layer (266,553 tax accounts).
   For the pilot: `node scripts/cobb-pilot-seed.mjs` in the runtime.
2. Capture and transform: `bin/enqueue-parcels.ts --county cobb --job full-20261126` in the
   runtime.
   - Restate scope `qpublic` holds the backlog.
   - `ops/fc-ramp-monitor.py` raises the cap from 6 to 12 to 18 on clean samples, and steps back on
     a challenge or error.
   - Capture uses `src/counties/cobb/capture.mjs`; transform uses `scripts/`.
3. Recapture incomplete reports on a US desktop:
   `node capture/appraiser/qpublic-recapture.mjs <parcels.txt> --out <dir>`.
   `count_sales.py` and `summarize.py` check the result.

**Slow pages filed as dead (run `full-20261126`).** 298 parcels got `dead.json` with
`qpublic-not-a-report: qPublic - Cobb County, GA - Report`. Each one loaded 403 then 200 and was still
the generic page when the 15 s ready wait ended, on both attempts. The plug-in now waits 45 s, makes
3 attempts with a 5 s then 15 s backoff, keeps the last page as `page.not-ready.html.gz`, and throws.
The runtime retries the error and pauses the invocation at its retry limit. Only an invalid PARID or a
blank report (`qpublic-blank-report`) is dead. To redrive those parcels on the mining host:

1. Copy the fixed `src/counties/cobb/capture.mjs` into the runtime and restart `cobb-services`.
2. Move each parcel's `dead.json` aside (`dead.superseded-<date>.json`) in
   `data/artifacts/appraisal/cobb/full-20261126/<PARID>/`, because the enqueuer skips a parcel that has one.
3. Write a seed with only those rows, then run
   `bin/enqueue-parcels.ts --county cobb --job full-20261126 --seed seeds/<subset>.csv`.
   Use the same job, so the parcels join the job's group. Their enqueue keys are past Restate's retention,
   so the summary must count them as accepted, not `PreviouslyAccepted`.
4. Archive with `npm run archive -- backfill --county cobb --job full-20261126 --areas appraisal`
   (team kit `use-oracle/reference/prepare-archive.md`).
   - The new captures land beside the old ones under
     `prepare/ga/cobb/appraisal/properties/<PARID>/<captureId>/`.
   - The new markers land under `appraisal/derived/properties/<PARID>/<captureId>/`.
   - The archive is append-only, so the old `dead.json` stays. The newest `capturedAt` wins.
5. Any parcel still paused goes through step 3 of the run on the US desktop, then
   `transform/appraiser/build_prepared_inputs.py`.
4. Publish: `pipeline/publish-when-ready.sh`, run every 15 minutes by `cobb-publish-when-ready.timer`.
   - It runs a strict reconcile, then PublishGroup.
   - It uploads to Filebase, with a fallback to S3 `import=car`, then reads back from the
     gateway and opens the Atlas PR.
   - It still carries Cobb's job id and seed count.
5. Back up the raw captures: run `pipeline/backup/plan.py`, `build.sh`, `upload.sh`, `verify.sh`,
   then `readme.py`, with the stage folder, bucket and prefix as arguments.

**Seed and property CIDs (county-pipeline re-runs).** A property's ID is the CID of its Seed (`parcel.json` +
`address.json`). `elephant-cli package` takes the Seed from the input zip as it is; the scripts cannot change it. The
published Seeds are the ones run `full-20261126` registered: the address is the one `scripts/` wrote in scripts mode
(`unnormalized_address`, `state_code` GA, `country_code` US, `municipality_name` null). The Seeds Oracle prepared on
2026-12-06 carry another address (`county_name` Cobb, `latitude` / `longitude` null), so a re-run on those zips gives
every parcel a new property ID (all 266,236; the 40,590 permits and the HOA records stay on the old ones). Before a
re-run, put the registered Seed back into each prepared zip with `registered-seeds/`:

```bash
# lookup from the County group in counties/GA/cobb.json: the parcel, address and address_has_parcel table parts
python3 cobb/registered-seeds/build.py --tables <tables dir> --atlas cobb.json --out <lookup dir>
aws s3 cp --recursive <lookup dir>/ \
  s3://elephant-oracle-prepare/prepare/ga/cobb/registered-seeds/baguqeeragaqgpeix2i3l4z7x3iockpich72gkgio5h6vc5pi435i5hws4ifa/
node cobb/registered-seeds/reseed.mjs --source parcels=<prepared zips> --source registered-seeds=<lookup dir> --out <dir>
node --test cobb/registered-seeds/test/*.test.mjs
```

`build.py` rebuilds every object from its table row and keeps it only when its CID is the row's; the Seed must give
the row's `property_cid`. `reseed.mjs` changes only `parcel.json`, `address.json` and `captures.json` (`seed`:
registered, property CID of the Seed written, lookup source) and adds `source_http_request.json`; a parcel not in the
lookup keeps its prepared Seed. Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline
`source_http_request` from every class, so the Seed is written without them (registered or prepared) and its request
goes to `source_http_request.json`: every property ID changes (intended). The run stops on a zip whose
`parcel.json` names another parcel or another request than the published Seed, on more new parcels than `--max-new`
(2026-12-06: 8), and on a published parcel with no prepared zip unless `--allow-missing <file>` lists it (2026-12-06:
none; all 266,246 published parcels have a zip). Cobb publishes no
parcel geometry. As a county-pipeline split (the zips land under `runs/elephant-splits/` and use the
`county-archive-cobb-ga` mapping, as there is no `-bulk` one):

```json
"split": {
  "county": "cobb-ga",
  "sources": {
    "parcels": "s3://elephant-oracle-prepare/prepare/ga/cobb/parcels/2026-12-06/",
    "registered-seeds": "s3://elephant-oracle-prepare/prepare/ga/cobb/registered-seeds/baguqeeragaqgpeix2i3l4z7x3iockpich72gkgio5h6vc5pi435i5hws4ifa/"
  },
  "splitter": { "type": "github", "repository": "elephant-xyz/Counties-trasform-scripts", "ref": "<merged commit>", "dir": "cobb/registered-seeds", "entry": "reseed.mjs" },
  "extra_args": ["--max-new", "8"],
  "upload_concurrency": 64,
  "timeout_minutes": 360
}
```

**Permits, first pass (Atlas #191).**

1. Bulk sources with no browser: run `bin/permit-bulk-snapshot.mjs --county cobb --jurisdiction <mableton|powder-springs>`
   in the runtime.
   - The county GIS Accela extract is downloaded by hand from the county GIS FeatureServer.
     That host accepts only an approved egress.
   - The `accela-gis-extract` adapter reads the downloaded file.
2. Harvest: `pipeline/permits-enqueue-tick.sh`, run by `cobb-permits-enqueue.timer`.
   - It sends `PermitHarvest` for each ready parcel through scope `permits`, capped at 2.
   - The harvest reads the linked bulk snapshots (`PERMIT_BULK_DIR_COBB`).
3. Build: `node bin/build-permit-group.mjs --county cobb --job full-20261126` in the runtime.
4. Run `elephant-cli validate` and `hash`, then export the tables.
5. Upload the archive with `elephant-cli upload` (`IPFS_API=https://rpc.filebase.io`).
6. Upload the tables:
   - Build the CAR: `pipeline/publish-tools/parts-car.mjs write <tables> kubo-256k-174 parts.car`,
     then `car-tool.mjs concat` with the archive CAR.
   - Upload that CAR through Filebase S3 with `import=car`.
7. Open the Atlas PR.

**Browser harvests.** Each runs under its own unit, checkpoints in `data/permit-browser/<portal>/`,
and writes a linked bulk snapshot every 20 minutes to
`data/artifacts/permits/cobb/permits-browser-20261127/bulk/<jurisdiction>/`.

| Unit | Script | Pacing |
|---|---|---|
| `cobb-permit-browser-harvest` | `permit-browser-harvest.mjs --portals accela,marietta` | Accela 40 s floor. Marietta waits for a person's tick |
| `cobb-opengov-harvest` | `opengov-harvest.mjs --portals austell,smyrna` | Paced in-tab API calls; `--new-pass 1` refreshes |
| `cobb-kennesaw-harvest` | `kennesaw-harvest.mjs` | Jittered pacing; the page runs its own invisible reCAPTCHA |
| (by hand) | `fetch-smyrna-legacy-arcgis.sh` | 5 layers, 2 s apart |
| (by hand, offline) | `permit-browser/kennesaw-qpublic.mjs`, `accela-list-hints.mjs`, `accela-reparse.mjs` | No source traffic |

Accela needs a logged-in session. Run `accela-account.mjs` (`--login-only`, or `--reuse-tab` to log
in again in the harvester's tab).

**Permit supersets (Atlas #219, #231, #234, #265, #283, #321).**

1. Freeze a snapshot. Copy the bulk folders into `data/publish/cobb/<run>/snapshot/` right after a
   `snapshot_written` log line; do not run `--snapshot-only` while a harvester is running.
2. Run the builder from the runtime, first with `--measure-only 1`, then for real:
   `cd "$ORACLE_RUNTIME_DIR" && node "$COBB_CODE_DIR/transform/permits/build-superset-<run>.mjs"`.
   - The builder keeps every record of the base group byte for byte.
   - It adds a permit only if its number, its parcel, and its date and type are all new.
   - `superset-check.mjs` confirms the base is kept. `accela-detail.mjs` maps a held CapDetail page.
   - From `permits-20261202` (#265) on, use `build-superset-20261202.mjs`, `accela-detail-20261202.mjs`
     and `superset-check-20261202.mjs`. A CapDetail-mapped Accela record keeps its list row's application
     date (#234 had dropped it on 69 records, now restored). The page's processing status fills
     `permit_issue_date` (Permit Issuance, Issued) and `completion_date` (Certificate of Occupancy or
     Completion) only. Copy `permit-browser/accela/raw/workflow/<capID>.html` into
     `snapshot/accela-workflow-html/` beside `accela-detail-html/` when freezing.
   - From `permits-20261204` (#283) on, use `build-superset-20261204.mjs` and `superset-check-20261204.mjs`
     (same rules, mapper `accela-detail-20261202.mjs`). The base is the previous Atlas group. A base
     Accela record counts as CapDetail-mapped (null fields filled only) when it came from a page in an
     earlier PR: #231 snapshot details, #265 enriched records, and #265-added rows that had a page in
     the #265 snapshot. Every other base Accela record is list-mapped and is rebuilt from its page once
     the page is held. A page whose parcel contradicts the base placement never changes the record.
   - From `permits-20261209` (#321) on, use `build-superset-20261209.mjs` and `superset-check-20261209.mjs`
     (base #283, same rules). The County group is Atlas #308 (Enact republish, 266,254 parcels; every
     #186 property CID kept). Its inputs live in `<run>/work/county308/`, built from #308's tables:
     `parcels.csv` (parcel, property CID) and `seed-308-recon.json` (property/address/parcel of the
     8 parcels new in #308 and the 7 whose `property` record #308 changed, each rebuilt so its
     sorted dag-json CID equals #308's record CID). `work/county-permits-index.json` comes from #308's
     `property_improvement` table joined to `parcel` on `property_cid`.
3. Validate, hash, export and upload as for #191. Check that `hash` used the latest lexicon schema
   CIDs. The lexicon changed between #219 and #234.

**Recorder.** `capture/recorder/cobb/main.mjs` runs under `recorder-cobb-harvest`.

**Monitoring.**

- `ops/monitor.sh`: samples of the appraisal run.
- `ops/permit-progress.py`: per-source `progress.json` for the Console. Update its `ATLAS`
  table after each Atlas permits PR.
- `ops/permit-progress-push.sh`: pushes that progress every hour.

## Real browser and CAPTCHA rules

- The permit portals run in the operator's own visible browser on a dedicated profile.
  Automation attaches over CDP and uses exactly one tab per portal, reused across restarts.
  All traffic goes through the US SOCKS tunnel, and the browser refuses to start without it.
- **A person ticks every CAPTCHA. Automation never does.**
  - Marietta's reCAPTCHA checkbox and any visible reCAPTCHA, hCaptcha or Turnstile: the
    harvester brings the tab to the front, sends a desktop notification, and waits without
    reloading.
  - Invisible challenges that a page runs by itself (Kennesaw's search, OpenGov's Turnstile)
    are left to the page. The scripts never click, solve or replay a token.
  - Tokens are redacted before anything is saved.
- A block is a stop signal, never something to retry around. A Cloudflare page, an HTTP 403 or
  429, or an error, maintenance or login page served as 200 each trigger a 15-minute back-off.
  Three in a row pause the portal until the operator resumes it.
- Never go below 40 s per request on Accela. Keep detail pages at two pacer slots.
- The qPublic capture's context rotation was approved for qPublic only. It is not a pattern for
  other sites.

## Reuse notes

- **OpenGov or ViewpointCloud tenants:**
  - Call the API through the portal's own Ember adapter in a real tab, so Turnstile clears itself.
  - Paging past page 1 is empty. Read each record type with one hint call and a page-1 window
    with a large `page[size]`.
  - `/docs?recordID=` gives the issued-permit document without a login.
- **Accela on Cloudflare:**
  - Use one pacer for list and detail pages, with a detail at two slots.
  - Load details in a hidden same-origin iframe.
  - Answer fees, attachments, planroom and announcement calls locally with CDP `Fetch`, not
    `page.route`, which turns off the cache.
  - The adapter's login-gate and denial checks apply to every Accela county.
- **Permit linking:** link only on explicit evidence (`seed-link.mjs`, `situs-match.mjs`). Keep the
  unlinked rows and their reasons in the snapshot.
- **Superset publishing:** a new permits PR keeps the previous group byte for byte and only adds,
  so the property CIDs never move.
- **Filebase:**
  - Large CARs go through S3 `import=car`.
  - A tables CAR needs every Parquet part's DAG (`parts-car.mjs`) plus the archive.
  - Record the `car` field as CIDv1.
- **Cobb's runtime changes:** `workflows/README.md` lists the ones that would help every county,
  as candidates for a team-kit PR.

## State of this code

The scripts are as they ran. The only changes:

- Machine paths, user names, the exit IP and the credential file paths are replaced by the
  settings above.
- Runtime imports go through `capture/permits/oracle-runtime.mjs` (`ORACLE_RUNTIME_DIR`).
- The Accela login is read through `capture/permits/accela-credentials.mjs`.
- The account status file is renamed `accela-account-status.json`.
- The usage lines name the new folders.

`fetch-smyrna-legacy-arcgis.sh` is new. The original fetch was run by hand, so the script was
rewritten from the request recorded with the capture. It has not been run.

Checked after the move:

| Check | Result |
|---|---|
| `node --check`, `python3 -m py_compile`, `bash -n` on every script | All pass |
| `tests/permit-browser/*.test.mjs` (`node --test`, `ORACLE_RUNTIME_DIR` set to the overlay) | 53 of 53 |
| `tests/recorder/*.test.mjs` | 18 of 19. The failing `phases` image-walk test fails the same way in the original folder |
| `scripts/cobb_transform.test.js` (`NODE_PATH` with cheerio) | 15 of 15 |
| `workflows/` overlay on kit `9441b07`: `tsc` and the Cobb and services vitest files | Clean, and 63 of 63 |
| Builders and harvester modules | They import and resolve through `ORACLE_RUNTIME_DIR`. They were not run again, because that needs the frozen snapshots and live portals |

The fixtures in `fixtures/` are one sample per source. Owner, applicant, contact, qualifier and
inspector names, phone numbers, emails and mailing addresses are blanked, and so are the owner
and sale-party fields of the qPublic page.

The samples are:

- qPublic: a trimmed page;
- Accela: a record with its detail;
- OpenGov: an Austell record and a Smyrna record;
- Smyrna ArcGIS: 3 features;
- county GIS Accela extract: 2 linked records;
- Cloudpermit: 3 results;
- Powder Springs: one month's xlsx;
- Kennesaw: a 601 record and a qPublic permit.

There is no Marietta or recorder sample, because nothing was harvested from either.
