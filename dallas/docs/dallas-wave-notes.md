# Dallas wave 3 build notes

Wave 3 adds only sources not yet in Atlas PR elephant-xyz/atlas#198 (wave 2):

- MyGov: `wilmer`, `university-park`, `rowlett`, `lancaster` (harvest: `scripts/mygov_harvest.py`)
- Carrollton CityView (`scripts/cityview_harvest.py status`, then `parse`)
- City of Dallas pre-2018 fiscal-year datasets with an address (`dallas-historical`, 6,889 captured;
  dry run linked 5,215 new permits on 4,987 properties)
- Richardson monthly Building Permits PDFs (`richardson`; 166 reports 2014-01..2026-10, captured through
  the browser because www.cor.net returns an Akamai 403 to plain HTTP; dry run linked 64,774 new permits
  on 16,382 properties). Re-run `scripts/richardson_parse.py` only if reports are added.
- Sachse SmartGov parcel pages (`scripts/smartgov_harvest.py`, then `smartgov_harvest.py parse`; ~1,500
  permits, 2023-07 onward, linked by the DCAD account printed as the parcel number). Reader `sachse`
  is in `wave_normalize.py`; re-run `smartgov_harvest.py parse` after the harvest finishes. Dry run on the
  first 2,093 parcels: 445 applications, 15 planning cases excluded, 430 linked by account (0 conflicts).
- Irving MGO Connect search grid (`irving-mgo`; `scripts/mgo_harvest.py`, own Chromium with a saved sign-in in
  `work/mgo-profile`; 1,015 windows, 176,512 rows; 5 windows short by ~140 rows in total). Linked 97,313 new
  permits on 28,269 properties; 26,072 dropped as already published (Irving open data, services3.arcgis.com).
- Carrollton is NOT in wave 3 (decided 2026-11-27: ship without it). Its harvest continues for a later wave:
  `scripts/cityview_harvest.py status 0 1` (resumable), then `parse`.

## Published 2026-11-28 (Atlas PR elephant-xyz/atlas#218, merged 13:33 UTC)

- 297,825 properties; 817,519 published (byte-identical) + 242,859 new permits.
- Archive (`cid`) `baguqeera23vph3x27k67dzqh2pkz6kkaqha5ywbhvags5a2ef4646juuafba`,
  tables `baguqeeranlx343mmg7g4jjvnktbazzemxe64d26rgefoug33e4edniep5l6q`.
- Upload: VM i-05063476eb97742f7 (terminated), Filebase keys `dallas-tx/dallas-property_improvement-wave3{,-tables-full}.car`.
  The tables `aws s3 cp` hung after the data was live, so the archive went up in parallel
  (`vm/41b_wave3_archive.sh`, `vm/42b_start_archive.sh`).
- Readback via ipfs.filebase.io: archive root + 12 random data blocks 200; all 7 table parts 200 at exact byte size.
- Coverage file pushed to `county-coverage-inputs` (9181c445b3); workflow run 46136612629.
- Global Atlas IPNS resolves to index bafkreidh4rzatprmtpyyghsv7mqlv6ql7gh5solt3x64xyhg6q3kaoh4ca (from merge c01f0912f7), which carries both wave 3 CIDs.
- Published tables: 297,825 properties, 1,060,012 permits (817,519 wave 2 + 242,493 distinct new; 366 new records were content-identical to another and hash to one CID).
- MCP 2.0 sync not run: `@elephant-xyz/mcp@2` is not on npm (latest 1.6.0), and running the GitHub main build was blocked in this session. The plugin MCP snapshot is from 2026-09-25.
- Carrollton harvest continues for a later wave (`cityview_harvest.py status 0 1`).

Before building:

1. Run normalize with an explicit source list and a separate output folder, so wave-2 sources are
   not normalized again:
   `WAVE=wave3 .venv/bin/python scripts/wave_normalize.py wilmer university-park rowlett lancaster carrollton dallas-historical richardson sachse`
2. `wave_normalize.py` dedupes against `PIT` (currently `out/full/...`, the wave-1 tables). Point it
   at `out/wave2/dallas-property_improvement-tables` for wave 3, or wave-2 permits with the same
   number could be counted as new.
3. Build on top of the wave-2 group (`work/wave2/property_improvement`), keeping every published
   record byte-identical, as `build_wave.py` did for wave 2.

Upload: Filebase S3 CAR import (`x-amz-meta-import=car`). The import call can hang for a long time
after the data is already live; check readback through `ipfs.filebase.io` instead of waiting for it.
Wave 2 went through a temporary EC2 instance (`vm/30_wave2_upload.sh`, `vm/ssm.sh` with `IID=`).

## Wave 4 (2026-11-29): Sunnyvale + Grapevine, latest schemas

- Atlas PR elephant-xyz/atlas#225 (branch `publish/tx-dallas-wave4`), merged 2026-11-30T06:05Z as 0c5f94e8. `npm run verify` passed before the merge (0 errors, 300,380 properties), and upload VM i-0845a622421b36ccb was terminated. The "Dallas - Grapevine" session opened it, and its commit message still describes the Grapevine-only build. The title and body were corrected, and the repo squash-merges.
- Archive `baguqeerautppq6naaddvw7s56phnhuqootvc3f6eiydesjn5jm5ftkongqva`, tables `baguqeerazqr6aegza5q3nnf2d6fesujbodfizuquf65aiq7fgsvvkvrj5psa`,
  PI schema `bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq`.
- 300,380 properties, 1,066,757 permits (1,060,012 + 6,244 Sunnyvale + 501 Grapevine). The Richardson double links from wave 3 (366 permits, 234 properties) are now linked once.
- Latest manifest (atlas#223): `build_wave.py` writes under `OUT_SEED_SCHEMA` / `OUT_PI_SCHEMA` and reads the published tables with the old keys (`published/manifest.json`). The new manifest copy is `published/manifest-2026-11-29.json`. Only enum values were added, so CIDs did not change.
- Upload: transfer bucket `wave4b/`, Filebase keys `dallas-tx/dallas-property_improvement-wave4b{,-tables-full}.car`. The first VM (i-0dd7cd44cc9152f74) was terminated by the Grapevine session in the middle of the archive upload. The archive was re-uploaded from i-0845a622421b36ccb (`vm/42b_start_wave4b_archive.sh`, self-shutdown after 6 h).
- Superseded and not published: the Grapevine-only build in `out/wave4-grapevine-only`, with Filebase keys `dallas-tx/dallas-property_improvement-wave4{,-tables-full}.car` (possibly partial) and transfer bucket `wave4/`.

## Wave 5 (2026-11-30): Highland Park, built locally, not published

- Source: Highland Park OpenGov location pages (`captures/permits/highland-park`), normalized with `WAVE=wave5 BASE_PI_TABLES=out/wave4/dallas-property_improvement-tables wave_normalize.py highland-park`.
- Build: `WAVE=wave5 BASE_PI_TABLES=out/wave4/dallas-property_improvement-tables BASE_PI_KEY=bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq OUT_SEED_SCHEMA=bafkreie6gaath3j4a74vq3hrdmsye52lx5tcbgb4tebzggiu7pmpbabpoa OUT_PI_SCHEMA=bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq build_wave.py property_improvement`.
  `BASE_PI_KEY` is new: the wave 4 tables were exported under the new PI key, so the old default (`P.PI_SCHEMA`) no longer finds the root column.
- Stage 1: `WAVE=wave5 stage1_wave.sh out/wave5/atlas-base/dallas.json` (page fetched from atlas main after #225 merged). Validate, hash, CAR validate and export all exit 0 with 0 errors; 101 groups stay linked, same as wave 4.
- 303,398 properties (300,380 + 3,018), 1,127,651 permits (1,066,757 + 60,894), 0 rebuild mismatches.
- Archive `baguqeeraa2eayvbsimf47yk5ye2mrxvdajulg4qcy3xkf6v6u7kjwurlsjga` (4.3 GB), tables `baguqeera5webzqnnmwqcilgrgx4kuavzbybxxp6lwx6lddlajkrtaz6c6evq`. Staged page: `out/wave5/atlas/counties/TX/dallas.json`.
- Freed disk for the build: deleted `out/wave2`, `out/wave3`, `out/wave4-grapevine-only` (with the user's OK).
- Published 2026-11-30: Atlas PR elephant-xyz/atlas#232 (branch `publish/tx-dallas-wave5`). Transfer bucket `wave5/`, Filebase keys `dallas-tx/dallas-property_improvement-wave5.car` and `dallas-tx/dallas-property_improvement-wave5-tables-full.car`, VM i-0797a6fcb538e2f77 (terminated).
- **Filebase change:** S3 CAR import now refuses a CAR with a link to a block outside it ("the CAR is missing blocks its DAG requires"), even if that block is already pinned. The tables root links to the archive root (`county_root`), so the tables CAR alone is refused. Fix (`vm/49_tables_combined_wave5.sh`): upload the archive first, then one combined CAR = the tables CAR (its header, root = tables root) followed by every block section of the archive CAR.
- Atlas `npm run verify` needs `elephant-cli` on PATH (`elephant-cli-2/`) and ~5 GB free in `$TMPDIR`. A failed run leaves `$TMPDIR/atlas-verify-*` behind; delete it.

## Wave 6 (2026-11-30): Dallas re-link + Balch Springs, current lexicon schemas

- Sources: Dallas OpenData full dataset (`scripts/dallas_socrata_full.py`, 398,710 rows; reader `dallas-full`, addr_std now strips `Ste:238`) and Balch Springs CivicGov 4.0 public list/detail pages (`scripts/civicgov_harvest.py`, 2,079 applications, 2026 only).
- Normalize: `WAVE=wave6 BASE_PI_TABLES=out/wave5/dallas-property_improvement-tables wave_normalize.py dallas-full balch-springs` (peak 2.7 GB; DuckDB now capped at 2 threads / 3 GB). 7,057 new permits: Dallas 5,226 on 3,219 properties (all by situs), Balch Springs 1,831 on 962 (1,799 by DCAD account).
- Lexicon manifest changed after wave 5 merged: Property_Improvement back to `bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu`, Seed back to `bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu` (the 11-29 set was withdrawn). A first build under the 11-29 schemas (archive `baguqeera7knm…`, tables `baguqeerany3p…`, Filebase keys `…-wave6{,-tables-full}.car`) failed `npm run verify` on the schema check and is superseded.
- Build: `WAVE=wave6b BASE_PI_TABLES=out/wave5/dallas-property_improvement-tables BASE_PI_KEY=bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq OUT_SEED_SCHEMA=bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu OUT_PI_SCHEMA=bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu build_wave.py property_improvement` (linked.parquet copied from work/wave6). Stage 1 all exit 0; 101 groups stay linked.
- 307,264 properties, 1,134,708 permits. Archive `baguqeerabsmtes2wwessyhwfqyxjao6nkrgczeqhvz7o3fdumhioleum27pa`, tables `baguqeeraxl3nfh3iwrk6427gwmb6dljzdnnbtuvhw3nvmatigfb3akzv3iga`.
- Upload: transfer bucket `wave6b/`, Filebase keys `dallas-tx/dallas-property_improvement-wave6b{,-tables-full}.car` (tables = combined CAR), VM i-02339afbbbdb6a3e5 (terminated). `npm run verify` passed (0 errors, 307,264 properties, 62 shards).
- stage1_wave.sh fix: the base page path is made absolute before `cd $OUT`; with a relative path the copy failed silently and the export dropped the `county` group from the staged page.
- Atlas PR elephant-xyz/atlas#233 (branch `publish/tx-dallas-wave6`).

## Wave 7 (2026-12-01): Dallas address re-match + Cockrell Hill

- Sources:
  - Dallas re-match dry run (`work/wave7dry-dallas-rematch`, by another session). Kept rows with link_basis in address_point_unique / street_alias_unique / unit_normalized_unique, dup null and acct not null.
  - Cockrell Hill iWorQ export (`captures/permits/cockrell-hill/bundles/cockrell_hill_iworq_full.json`): 19 user-run street searches, then paged in-page; 5,601 unique permits.
- Cockrell Hill reader (`wave_normalize.py cockrell-hill`):
  - Excludes garage sale, event, food, alcohol, animal control, fire marshal and CO records (566).
  - `ch_addr` cleans the free-text address. CH_ALIAS then maps (house number, core street) to the single DCAD street in Cockrell Hill.
  - Result: 3,969 linked on 766 properties, 102 ambiguous, 964 unmatched (W Jefferson numbers not in DCAD, "BLOCK OF JEFFERSON", small streets never searched).
- `work/wave7/linked.parquet`:
  - It is the union of the two inputs above: 30,027 Dallas permits on 6,810 properties and 3,969 Cockrell Hill permits on 766.
  - No overlap with wave 6.
- Lexicon manifest changed again after wave 6. The changes are additive: optional EnerGov headers, county enum values and a "Sale Availability" label.
  - Seed `bafkreidrj3bayv35p4fyn6ccazncqdngomt76dvvq3m3r37j7qz3qmtqpq`
  - Property_Improvement `bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy`
- Build command:
  `WAVE=wave7 BASE_PI_TABLES=out/wave6b/dallas-property_improvement-tables BASE_PI_KEY=bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu OUT_SEED_SCHEMA=bafkreidrj3bayv35p4fyn6ccazncqdngomt76dvvq3m3r37j7qz3qmtqpq OUT_PI_SCHEMA=bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy build_wave.py property_improvement`
  - Stage 1 exits 0 at every step; 101 groups stay linked.
- Totals:
  - 311,996 properties, 1,168,704 permits (1,134,708 + 33,996).
  - Archive `baguqeerapdf3k4z664e2tkspowbefroiif3fhthto3vtfhtfbxhwp7p4ooha` (4.6 GB), tables `baguqeeraf2yk6phzktmndoimmhjoe646ukj45ahfj7pvqizi76lole3774iq`.
- Upload:
  - Transfer bucket `wave7/`.
  - Filebase keys `dallas-tx/dallas-property_improvement-wave7{,-tables-full}.car` (tables = combined CAR).
  - VM i-00d2d0a3f7c033e15.
- Freed disk: deleted `out/wave5` and `work/wave6b` (with the user's OK).
- Known shared bug, not fixed: in `addr_std.py`, `UNIT` has no leading word boundary, so "DEMPSTER" becomes "DEMP" ("STER" is read as a suite).

## Wave 8 (2026-12-01): re-match of non-Dallas unlinked permits

- **Source:** the unlinked rows of `work/wave2/linked.parquet`, re-matched with `scripts/city_rematch.py <jur>`, one city at a time (`OUTDIR=wave8dry-rematch/<jur>`). Report: `work/wave8dry-rematch/report.md`.
- **Methods:** a permit links only when exactly one DCAD account in that city's DCAD jurisdiction fits. Directions given on both sides must agree.
  - `core_alias_unique`: house number + core street. The core street is the name with direction, suffix and JR dropped, highway names folded and spaces removed.
  - `core_alias_dir`: the same key, settled by matching direction when several accounts fit.
  - `street_fuzzy_unique`: one edit apart, letters-only names with the same first letter.
  - `unit_normalized_unique`: for ambiguous addresses, the normalized unit picks one account.
  - `dcad_account_core_agree`: the city's printed account, whose situs agrees with the permit on the core key.
- **Result:** 2,140 new permits on 608 properties, 114 of them new to Atlas.
  - Coppell 963, Grand Prairie 567, Cedar Hill 336, Duncanville 112, Mesquite 69, DeSoto 57, Addison 23, Glenn Heights 12, Farmers Branch 1.
- **Held back:**
  - 626 permits at 2030 S FORUM DR, Grand Prairie: a developer's master address with 280 new-home permits on one account.
  - 12 Grand Prairie legacy duplicates.
- **Build:** `WAVE=wave8 BASE_PI_TABLES=out/wave7/dallas-property_improvement-tables BASE_PI_KEY=bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy OUT_SEED_SCHEMA=bafkreidrj3bayv35p4fyn6ccazncqdngomt76dvvq3m3r37j7qz3qmtqpq OUT_PI_SCHEMA=bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy build_wave.py property_improvement`
  - Stage 1 exits 0 at every step.
  - Schemas unchanged from wave 7.
- **Totals:** 312,110 properties, 1,170,844 permits (1,168,704 + 2,140).
- **CIDs:** archive `baguqeerantwtrvw5jlv4kx3dcg7oeixbp5bzionxyvqwmjrzlh277fi7patq`, tables `baguqeerae4vnh75i5hwafxkj63tijsbg2lfajoc2jltax3nxuj2sf7lc4yrq`.
- **Upload:**
  - Transfer bucket `wave8/`.
  - Filebase keys `dallas-tx/dallas-property_improvement-wave8{,-tables-full}.car`.
  - VM i-0d5ba7fa668974ceb.
- **Not linkable, and why:**
  - Grand Prairie (~184k): addresses in Tarrant and Ellis counties.
  - Mesquite: Kaufman County accounts (K...).
  - ~11k "parcel/address conflict": the city printed the parent tract from before the land was subdivided.
  - Addison: the address field is just "AV".
- `docs/dallas-sources.yaml` is out of date: received_count 21–25 for Mesquite, Coppell, Cedar Hill, Duncanville, DeSoto, Addison, Rowlett, University Park, Lancaster and Wilmer, but those were fully harvested and published in waves 2 and 3.

## Lewisville and Seagoville (2026-12-01): captured, not yet published

**Lewisville (MGO Connect, JID 212)**
- **Capture:**
  - Signed-in customer-portal search in the user's Chrome. One address search per street DCAD lists in Lewisville's Dallas County part (18 streets, 310 accounts); SH 121 under three spellings.
  - Rows were read from the result table, because the page's XHR is not hookable.
  - Bundle: `captures/permits/lewisville-mgo/lewisville_mgo_streets.json` (21 searches, 4,121 projects; sha256 in `manifest.jsonl`). It reached disk through a clipboard copy; read it with `LANG=en_US.UTF-8 pbpaste`.
- **Reader** `lewisville` in `wave_normalize.py`:
  - Applies the MGO exclusions plus contractor registrations and garage sales.
  - `TRLR n` at 4000 ACE LN (mobile-home park) is read as the unit; DCAD UNIT_ID is the lot number.
- **Dry run** (`work/wave9dry-lewisville`):
  - 82 permits on about 60 properties.
  - The other 2,373 unmatched rows are Denton County addresses (Lake Vista, Vista Ridge Mall, Milano, …).
  - Publish with the next wave (Carrollton).

**Seagoville (GOGov)**
- A signed-in resident account does not open a city-wide search.
- My Dashboard calls `api.govoutreach.com/core/permits/public?creator_id=me`, which returns only the account's own permits; city-wide queries return 401.
- Still needs a staff account or a records request.

## Wave 9 (2026-12-01): Lewisville
- 82 permits on 60 properties, all new to Atlas (`work/wave9/linked.parquet` = `work/wave9dry-lewisville`).
- Build on `out/wave8` tables; schemas unchanged. Stage 1 exit 0; `npm run verify` 0 errors.
- Totals: 312,170 properties, 1,170,926 permits.
- CIDs: archive `baguqeera6pkuw7i4ucq732y7liac5m7otankuz64zk443r75crbog5rpjpwa`, tables `baguqeerazo6ghnkuuxxsxkcbeme7p2fj4vgalwmkcaredhjflzfzjom65qhq`.
- Upload: transfer bucket `wave9/`, VM i-0b8f09eed67fe22a7 (terminated). Atlas PR elephant-xyz/atlas#253.
