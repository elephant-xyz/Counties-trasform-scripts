# Collin County, TX: Atlas publication plan

Status: draft, not started. Nothing has been hashed, uploaded or registered.

## What gets published

| Group | Archive | Source of the inputs | Properties |
| --- | --- | --- | --- |
| `county` | `collin-county.car` | the 101 county chunk archives (validated CLI 2 output) | 463,809 |
| `property_improvement` | `collin-property_improvement.car` | the 25 permit chunk archives | 93,998 parcels / 113,745 permits |

These groups are not published:
- corporate registry: skipped, and the lexicon has no group for it;
- HOA: not mined;
- the Query DB: it is never a publication source.

Each group gets one archive, in the packed layout (`hash` with no `--linked`). The Seed group travels inside each archive, so a property gets the same property CID in both groups.

## Preconditions

| Item | State | Needed |
| --- | --- | --- |
| CLI | Elephant CLI 2, build 94db3af | Matches the build the Atlas `validate` check pins. Do not change it. |
| Lexicon manifest | `https://lexicon.elephant.xyz/api/manifest` | None |
| Atlas access | `gh` as a code owner with admin rights | None. No `counties/TX/collin.json` page exists yet. |
| Upload node | **missing** | Filebase (or another public pinning node) credentials, exported in the shell only. Your approval. |
| Disk | **25 GB free** (it was 32 GB earlier today) | About 20 GB of working space for `county`. See below. |

### Disk

- Unpacked, the `county` inputs as one directory of folders would take about 65 GB. Most of that is filesystem block overhead on about 34 small files per property.
- `hash` also accepts one `.zip` per property. The pipeline would repack each chunk archive into per-property zips, hash one group, then delete the zips.

Estimate for `county`:

| Item | Size |
| --- | --- |
| Per-property zips | about 5–7 GB |
| Hashed zips | about 5–7 GB |
| CAR | about 3–5 GB |
| Tables | about 1–2 GB |
| Peak | about 15–20 GB |

- Permits are small, about 2 GB.
- Docker's disk file is allocated at 26.6 GB, against about 12 GB of volumes and images. Compacting it, or pruning the 0.76 GB of unused images, would give more headroom.
- The guard stays on: stop at 3 GB free.

## Steps, per group (`county` first, then `property_improvement`)

1. **Build the inputs:** stream the chunk archives into a group directory of per-property zips. Check the count against the ledger.
2. **Validate:** `validate <group-dir> --output-csv`. Pass: exit 0, 0 error rows. The data was validated before, so this is a re-check.
3. **Hash:** `hash <group-dir> --output-zip --output-csv --output-car collin-<group>.car`. Record the CAR root and the `not_packed` count.
4. **Validate the CAR:** `validate collin-<group>.car --output-csv`. Pass: 0 error rows and all six checks.
5. **Export tables and write the Atlas page:** `export-tables collin-<group>.car --output <tables> --part-size 1g --output-json ... --atlas-page atlas/counties/TX/collin.json --county collin --state TX --fips 48085`.
6. **Upload, after approval and credentials:**
   - `upload collin-<group>.car --api https://rpc.filebase.io --output-json`;
   - then `upload <tables> --api ...`.
   - Both need the root read back from the gateway.
7. **Free disk:** delete the per-property zips and the hashed zips once the CAR and tables are uploaded and read back. Keep the CAR until after the merge.

## Register and verify (once, after both groups)

8. In an Atlas clone, branch `publish/tx-collin`. Confirm the diff touches only `counties/TX/collin.json`.
9. Open one PR titled "Publish TX collin county property_improvement", then wait for the `validate` check.
10. **A different code owner merges.** I will not merge, even though the account has admin rights. If the merge is reverted automatically, treat publication as failed: re-upload, then open a new PR.
11. Resolve the global Atlas IPNS (`elephant-atlas`) and record the accepted index CID. Confirm both Collin group entries are present.
12. Run `npx -y @elephant-xyz/mcp@2 sync`, then call `listAtlasCounties` and `getAtlasDatasetInfo` for TX / collin / each group.

Publication counts as done only after step 12. A green PR is not enough.

## Evidence kept per group

- validate CSV;
- hash CSV and the `CAR written` line;
- CAR-validate CSV and its six check counts;
- tables export JSON and the tables root;
- both upload summaries and the gateway URLs;
- the Atlas page values (`cid`, `schema`, `tables`);
- the PR URL, its check state and the merge;
- the IPNS index CID and the MCP results;
- the CLI build, the packed layout and the manifest URL.

## Decisions needed from you

1. Approve the upload to Filebase or another public pinning node, and supply its credentials as shell variables. They never go in a file or in output.
2. Free space or compact Docker if needed, so about 20 GB of working space is available.
3. Name the code owner who will review and merge.

## Known caveats to state in the PR

- **No sale prices:** Texas non-disclosure law keeps them private.
- **Parcels without a polygon:** 7.5% of Collin parcels have none, under the approved parcel exception.
- **Permit data left out:**
  - the 4 special districts are excluded (approved);
  - 13 permits without a permit number are in the archive but not in the Query DB;
  - 3,094 permits matched no parcel and are not in the archive;
  - job value, area and description have no lexicon field.
- **Tax data:** tax jurisdictions and exemptions are in the `county` archive. The Query DB has no table for them, so they are not loaded there.
