# Transform

Raw captures to lexicon records, and the linking of permits to BCAD properties.

| Folder | Holds |
|---|---|
| `converter/` | The Bexar converter as used for the last permits build (Atlas PR 263, "part 8"), plus the County build and the Clerk deed track. One self-contained folder |
| `county/` | County-group helpers: Tax Office levy index, the patch that packs `../scripts/` into the converter and attaches the levy text |
| `sales/` | Sales gap levers: Clerk deeds joined by legal description or grantee name, TDHCA manufactured-home transfers, the merge into published properties |
| `permits/<source>/` | The final linker and stager per permit source. Their output is a staged link file that `converter/tracks/staged-sources` (or the SA tracks) turns into records |
| `permits/common/` | `addrmatch.py`, the unique number-and-street matcher shared by the OSSF, Fair Oaks Ranch and TCEQ PST linkers |
| `permits/rulings/` | The cross-method conflict sweep and the shared-campus removal applied before the last build |

## The converter

```
converter/
  runner/convert.py         parallel transform + validate runner (tracks: tax-office, bcad, sa-permits, city-permits)
  transforms/tax-office/    Tax Office 2003-2020 tax transform (the BCAD transform is ../scripts/)
  tracks/<track>/           build (prepare + link) and convert_one (one property) per permit track, and the Clerk track
  vendor/                   read-only copies the tracks import: oracle-bexar (sa-permits, city-permits, clerk, common), merge
  publish/                  merge and finalize (validate, hash, export tables) for Permits
```

Nothing outside `converter/` imports from inside it by relative path, except the tests in `../tests/`.
Scripts elsewhere reach it through `BEXAR_CONVERT_DIR`, which must point at this `converter/` folder (or at a
newer copy of it).

**Swapping in a newer converter.** Replace `converter/` with the new bundle's `bexar-convert/` folder, keep
only the files listed above, and copy back what is not in the part-8 bundle: `tracks/clerk/`. Run `../tests/run_tests.sh`. The bundles leave out
generated files: before a run, build the handler packages (`convert_one` does this for the permit tracks)
and the two scripts packages the runner reads:

```bash
python3 -I ../county/patch_light.py "$BEXAR_CONVERT_DIR"     # transforms/bcad.scripts.zip from ../scripts/
(cd "$BEXAR_CONVERT_DIR/transforms/tax-office" && zip -qX ../tax-office.scripts.zip data_extractor.js *Mapping.js)
```

Each permit track reads the Seed data-group CID from `BEXAR_SEED_CID` (or a `seed-cid.txt` next to
`convert_one`). Use the Seed CID of the live lexicon manifest at build time.

Differences between the tracks and the code they vendor are listed in `tracks/sa-permits/CHANGES.md` and
`tracks/city-permits/CHANGES.md`. The part-8 edits are in `tracks/staged-sources/lib/sources.py`
(`final_inspection_date` for prestaged rows and Balcones Heights packets, the DECK/PATIO type words) and
`tracks/staged-sources/transform/handler.js`.
