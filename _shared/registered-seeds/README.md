# Registered Seeds

A property's ID is the CID of its Seed (`parcel.json` + `address.json`; elephant-cli `src/hash.rs`). A raw-source
split that rebuilds the Seed from a newer read (another layer, another query window, changed address text) gives the
parcel a new property ID, and every group joined on the published one (permits, mortgages, HOA) no longer joins.

So a split writes the **registered** Seed, byte for byte, for every parcel already in the published Atlas County group,
and builds a new Seed only for a parcel that is not there. The repaired site address stays in the County group's
`address_1`; the Seed is never changed.

| File | What |
|---|---|
| `build.py` | Published County group tables -> `registered-seeds.ndjson.gz` + `receipt.json` (needs `pyarrow`) |
| `seeds.mjs` | What a split uses: `openRegisteredSeeds` (checks the receipt sha256, and the county and group the split expects), `registeredSeeds` (streams the lines, checks their count against the receipt), `chooseSeed`, `seedCid` |
| `sync.mjs` | Writes the copy each split imports (`<county>/bulk/registered-seeds.mjs`); `--check` fails on a stale copy |
| `test/` | `node --test _shared/registered-seeds/test/*.test.mjs` |

Used by `tarrant/bulk`, `wake/bulk`, `mecklenburg/bulk` and `hillsborough/bulk` (`--source registered-seeds=<dir>`); `sync.mjs` writes a
copy for each of them. CI (`.github/workflows/registered-seeds.yml`) runs the
tests, `sync.mjs --check` and the Wake and Mecklenburg split and handler tests.

## Build a lookup

From the county's file on `elephant-xyz/atlas` main (`counties/<ST>/<county>.json`, group `county`): fetch the
`tables` root (`https://ipfs.filebase.io/ipfs/<tables>?format=dag-json`) and the parts of `parcel`, `address`,
`address_has_parcel` (with `--geometry`, which Tarrant needs, also `geometry` and `parcel_has_geometry`) into one
folder, then

```bash
python3 _shared/registered-seeds/build.py --tables <dir> --atlas <county>.json --out out/ [--geometry] [--requests]
aws s3 cp --recursive out/ s3://elephant-oracle-prepare/prepare/<st>/<county>/registered-seeds/<county group cid>/
```

Each line is one published property: `parcel_identifier`, `request_identifier`, `property_cid`, `parcel`, `address`
(and with `--geometry`, the parcel's published `geometry` objects). `--requests` (a lexicon #225 group, whose entities
carry no request) adds `requests`: the published `source_http_request` of the Seed parcel, the Seed address and each
geometry, from `source_http_request` and the `<class>_has_source_http_request` tables (fetch those parts too). Tables cannot tell a null field from an absent
one, so every object is rebuilt and kept only when its CID equals the row's `cid` (trying the explicit-null sets
that give it), and the Seed root rebuilt from the parcel and the address must give the row's `property_cid`.
Anything that does not verify stops the build. `receipt.json` records the Atlas group (cid, tables, car), the counts
and the file's sha256; the split checks that sha256 before it reads a line.
