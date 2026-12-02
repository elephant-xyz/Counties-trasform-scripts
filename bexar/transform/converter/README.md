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
`../../pipeline/permits/drive.py`.

## Data decisions

- Published seeds (`published-seeds.jsonl`) are rebuilt from the published Atlas tables with
  `vendor/merge/published_records.py seeds`; 89 seeds with `{"unnormalized_address": null}` were patched to the
  published form. Sample check: 1000/1000 seed records reproduce the published CIDs.
- Tax Office output = `tax_<year>.json` + `relationship_property_tax_<year>.json` (from BCAD's property at
  merge) + Seed group.
- `transform --offline` reads a private pinned schema cache (`BEXAR_SCHEMA_CACHE`); `validate` stays online.
  A lexicon network failure requeues the batch with a shared backoff (30 s doubling to 600 s) and never
  counts as an error.
