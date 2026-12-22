# Duval County, FL (`duval-fl`): raw DCPAO files through the per-parcel pipeline

One `elephant-cli package` run per parcel, from one input zip per parcel, built from the raw Duval County Property
Appraiser (DCPAO) files archived in Oracle prepare. Two things come from what is already published, by decision: the Seed identity
(see "Seed") and the parcel boundaries (see "Parcel boundaries"); everything else is mapped from the raw files.

| File | What |
|---|---|
| `split.mjs` | Raw files -> one input zip per parcel (one streaming merge of the parcel-sorted files; no temp files, no dependencies) |
| `handler.js` | Per-parcel County handler for `elephant-cli package` (self-contained ES module, about 115 KB) |
| `sync-address.mjs` | Writes / checks the GENERATED `_shared/address-repair` block in `handler.js` (never edit it by hand) |
| `zip.mjs` | Deterministic zip writer (copy of `bulk/zip.mjs`) |
| `test/` | `node --test duval/bulk/test/*.test.mjs`: synthetic fixtures only |

The rules are ported from what is published and what Duval already runs: `duval/transform/rebuild_county.py` and the
statewide base of `bulk/handler.js` (Atlas FL/duval 4c04533: property classes, owners, lot, sales, deeds, tax), and the
page handler `duval/scripts/` (structure, utility, layout, owner-line clean-up), which reads the same DCPAO data from
the property page. Findings, coverage and comparisons: `duval/docs/duval-bulk-findings.md`.

## Raw sources

All under `s3://elephant-oracle-prepare/prepare/fl/duval/`. `split.mjs` takes `--source appraiser-roll=<dir>`,
`--source appraiser-sales=<dir>` and optionally `--source seed-anchor=<dir>` and `--source registered-geometry=<dir>`,
each a local copy of the prefix below.

| Source | Capture | File | What | Parcels |
|---|---|---|---|---|
| `appraiser-roll` | `bulk/c77f588b…` | `DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-26.zip` | 2026 certified roll, pipe-delimited, record types 00001-00017 per parcel | 405,725 |
| `appraiser-roll` | `bulk/53dc3db1…` | `…CERTIFIED-AS-OF-10-13-25.zip` | 2025 certified roll, same layout (tax year 2025 only) | 399,911 |
| `appraiser-sales` | `bulk/413ca953…` | `DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-11-02-2026.zip` | Sales file, fixed width; 00003 = one recorded instrument | 408,857 |
| `seed-anchor` | `parcels/2026-12-06/` | `<RE>.zip` | The published per-parcel input zips; only `parcel.json` / `address.json` are read | 403,777 |
| `registered-geometry` | `bulk/1eacc5df…` | `duval-registered-geometry.ndjson.gz` | The parcel boundaries of the published County group (one line per parcel, sorted), built by `registered-geometry.py` | 403,777 parcels, 407,488 polygons |

Every raw file is checked against its capture's `receipt.json` sha256, and its download request comes from that
receipt. Not used: `appraiser-sales/bulk/40b104bf…` (sales at certification, 10-13-26; its receipt records
only the data-offerings page, not the file URL; 331 roll parcels have sales there and none in the newer 11-02 file:
see "Known gaps"), `permits-jacksonville` (a separate data group).

### Layouts

DCPAO publishes the roll layout at jacksonville.gov (data offerings, "layouts"); the data has more fields than it
lists for 00015 and 00017. Field numbers are 0-based after splitting on `|`.

- **00001 parcel** (`R1`): section 2, township 3, range 4, mailing 7-11, use code 12 (DOR code x 100 + local code),
  subdivision 14, assessed 22, building 23, just/market 24, school taxable 25, county taxable 26, land sq ft 29.
- **00002** legal lines, **00003** owner lines, **00004** site address (`R4`: number 2, direction 3, street 4, type 5,
  unit 6, city 7, zip 8, building 9; the first one is the parcel's own address), **00005** building (`R5`),
  **00006/00007/00008** elements / attributes / sub-areas, **00009** condo unit, **00011** extra features,
  **00012** land lines (value 10), **00013/14** agricultural lines, **00015** exemptions, **00017** recent sales.
- **Sales file 00003** (`SALE`, 0-based columns, end excluded): parcel 5-17, grantor 22-72, book 72-80, page 80-88,
  qualification 88-90, V/I 90, instrument 91-93, date 95-120, recording date 120-145, price 145-. Eleven records hold
  a line break inside the name; the split keeps the continuation line with its parcel and the handler joins it back.

### Join keys

The RE number (`0000060030R`) in every file. All three files are sorted by it, so `split.mjs` merges them in one pass
and checks the order as it goes (an unsorted file is an error, not a silent mis-join). A parcel is a parcel of the 2026
roll: 5,208 RE numbers that are only in the 2025 roll or the sales file (retired, split or merged before the 2026
certification) are counted in `split-summary.json` and get no zip.

## Seed and property CIDs

Duval's published Seeds came from the Florida statewide cadastral layer (Atlas #167): `parcel_identifier` = RE
number, `source_http_request` = the ArcGIS page (`OBJECTID>=… AND OBJECTID<…`) the row was read from, and the address
text `PHY_ADDR1, CITY, FL ZIP`. The DCPAO files cannot rebuild that request, so:

- **With `seed-anchor`** the split copies `parcel.json` and `address.json` from the published zip of the same RE number
  (only when it names the same parcel), without `request_identifier` and `source_http_request` since lexicon #225 (the
  published request goes to `source_http_request.json`). Measured before #225: 403,644 of 405,725 roll parcels have
  one, and every packaged parcel with an anchor (see findings) had the published property CID.
- **Without one** (2,081 parcels new since the statewide capture) the Seed is built from the 2026 roll: the RE number,
  the roll download request, the first 00004 address in the statewide form and section/township/range of 00001.
  These are new properties.

Whether a production run uses the anchor is a person's decision; without it every Duval property gets a new id.

Lexicon #225 (9 Dec 2026) removed `request_identifier` and the inline `source_http_request` from every class, so every
property ID changes (intended), anchor or not. Each zip holds the Seed's request as `source_http_request.json`; every
County entity is linked to the request it came from by `<class>_has_source_http_request` (one
`source_http_request_<n>` entity per distinct request, the Seed's `parcel` and `address` included). The building file
budget does not count those links, so the building tiers are unchanged; the largest sample parcels (about 177
buildings) still pack into a 390-450 KB block.

## County group (`handler.js`)

| Class | From | Rule |
|---|---|---|
| property | 00001, 00002, 00005, 00007, 00012 | DOR class of the use code (statewide maps): `property_type` (vacant land, DOR 00/10/40/70, and residential common areas, DOR 09, are `LandParcel`: lexicon #238 deprecated `VacantLand` and `ResidentialCommonElementsAreas`; vacancy stays in `build_status`, the use in `property_usage_type`), `property_usage_type`, `ownership_estate_type`, `build_status`; built / effective year of building 1; `livable_floor_area` = heated area of all buildings; `number_of_units` (Rooms / Units); full legal text; subdivision; zoning |
| address_1 (lexicon `normalized_address`) | 00004 (first) | The roll's own site-address parts (the unit given as `UNIT <u>`), split by the shared `_shared/address-repair` rules, written only when the split gives back the same house number, street and unit. A unit is required exactly where the lexicon's `property_has_address` rule requires one (property_type `Unit`, a condo-like `ownership_estate_type`, structure_form `ApartmentUnit`/`Loft`); homes that share a street address (counted county-wide by `split.mjs`, passed as `homes_at_street_address`) need none and are written as the roll gives them (`address_street_address_shared_by_homes`). Confidential parcels (00001 field 6) get none A `LandParcel` whose 00004 names a street but no house number (or `0`) is written with `street_number` null, which the lexicon allows only for a `LandParcel` (option A, 18 Dec; `address_repaired_land_street_only`). Otherwise an unrepairable or confidential address is not written (`address_repair_reason_*`, `property_has_address_not_linked[_confidential]`): since lexicon #238 `property_has_address` is required, so that County group does not validate. The Seed's address is not linked from the County group (lexicon #238 has no class for it) |
| location | 00001 | section / township / range as the Seed writes them (lexicon #238 moved them off the address); `block` null |
| lot | 00001 land sq ft | As published (`lot_area_sqft`, `lot_size_acre`, `lot_type`) |
| tax | 00001 of the 2025 and 2026 rolls | `rebuild_county.py`: assessed, building, market, school / county taxable; land = sum of 00012 (none for agricultural parcels) |
| sales_history + deed | Sales file 00003 | `rebuild_county.py`: plat-book rows and exact duplicates skipped; dates after the file date or before 1900 are null; book/page `99999` (unknown) writes no deed; 7 instrument codes map to a lexicon deed type (CT, CE and blanks have none) |
| geometry | registered-geometry | The published boundaries, verbatim but for `request_identifier` (dropped) and `source_http_request` (a link) since lexicon #225, so new geometry CIDs; linked by `parcel_has_geometry` from the Seed parcel. Parcels the published group did not have (new on the 2026 roll) get none |
| person / company + mailing_address | 00003, 00001 | Statewide `owner()` on each owner line, after removing tenancy designations (R/S, T/C, B/E, J/T); linked to the newest dated transfer (or to one undated transfer when there is none); mailing address (a lexicon `normalized_address`): the mailing lines split by the shared address-repair rules (street parts null for a PO box, care-of line or foreign address), city / state / ZIP from their fields when they pass the lexicon patterns, `country_code` null (the roll has no country) |
| structure, utility, layout | 00005-00011 | Page handler rules per building (`buildingGroup`): one Building layout per building with floors, rooms and extra-feature spaces; its structure and utility linked by `layout_has_structure` / `layout_has_utility`. A parcel whose records would pass 1,500 files keeps Building layouts only, then one parcel structure |

## Mapped work (`package --record-work`)

The handler tells elephant-cli where each written field was read (`ctx.map(capture, keys, {entity, field})`), so
`package --embed-captures --record-work` writes one `work` record (stage `mapped`) per source unit and field.
Without `--record-work` nothing is recorded and the output is byte-identical.

- A roll or sales line is one source unit (`$.roll_2026[i]`, `$.roll_2025[i]`, `$.sales[i]`; a sales record whose
  grantor holds a line break maps to both lines). Each field maps to the lines it is computed from: property from
  00001 (use, subdivision), the 00005 buildings (years, heated area), the 00007 `RM` units, the 00002 legal lines and
  the first zoned 00012; address_1 from the primary 00004; each tax row from that roll's 00001 and 00012 lines; sales
  and deeds from their sales record; owners from their 00003 lines; the building records (structure, utility,
  layout) from the building's 00005, 00006 elements, 00007 attributes, 00008 areas and 00011 extra features, field
  by field. `number_of_buildings` (the count of 00005 records) is mapped from every 00005 line on `structure_1`
  only, so a parcel with n buildings records n links, not n x n.
- Not mapped: fixed values, the tax year, the Seed, the published boundaries (`registered-geometry`, the registered
  Seeds lookup) and the `source_http_request` entities (the lexicon has no `source_http_request_has_work`).

## Run

```bash
aws s3 cp --recursive s3://elephant-oracle-prepare/prepare/fl/duval/appraiser-roll/bulk/ raw/roll/
aws s3 cp --recursive s3://elephant-oracle-prepare/prepare/fl/duval/appraiser-sales/bulk/ raw/sales/ --exclude '40b104bf*'
aws s3 sync s3://elephant-oracle-prepare/prepare/fl/duval/parcels/2026-12-06/ raw/seed-anchor/     # optional, 2 GB, 403,777 objects
aws s3 cp --recursive s3://elephant-oracle-prepare/prepare/fl/duval/registered-geometry/bulk/ raw/registered-geometry/   # optional, 69 MB
node duval/bulk/split.mjs --source appraiser-roll=raw/roll --source appraiser-sales=raw/sales \
  --source seed-anchor=raw/seed-anchor --source registered-geometry=raw/registered-geometry --out zips/ [--parcels list.txt] [--shard i/n] [--limit N]
elephant-cli package --input-zip zips/<RE>.zip --handler duval/bulk/handler.js --data-group County \
  --timeout-ms 120000 --output-dir out/<RE> --json
node --test duval/bulk/test/*.test.mjs
node duval/bulk/sync-address.mjs --check     # after a change to _shared/address-repair: run without --check
```

Node 22. The raw files are about 360 MB zipped (2.3 GB of text). The whole county took 48 min and 218 MB peak RSS on a
laptop, almost all of it writing 405,725 zips (1.35 GB).

### County pipeline (Transform split)

```json
"split": {
  "county": "duval-fl",
  "sources": {
    "appraiser-roll": "s3://elephant-oracle-prepare/prepare/fl/duval/appraiser-roll/bulk/",
    "appraiser-sales": "s3://elephant-oracle-prepare/prepare/fl/duval/appraiser-sales/bulk/",
    "seed-anchor": "s3://elephant-oracle-prepare/prepare/fl/duval/parcels/2026-12-06/",
    "registered-geometry": "s3://elephant-oracle-prepare/prepare/fl/duval/registered-geometry/bulk/"
  },
  "splitter": { "type": "github", "repository": "elephant-xyz/Counties-trasform-scripts", "ref": "<merged commit>", "dir": "duval/bulk" },
  "upload_concurrency": 64,
  "timeout_minutes": 240
}
```

The `seed-anchor` prefix is 403,777 small objects; Transform downloads them 16 at a time. Zips land under
`runs/elephant-splits/` and use the `county-archive-duval-fl-bulk` mapping (`duval/bulk/handler.js`).

## Parcel boundaries (`registered-geometry`)

`registered-geometry.py` builds the capture from the published County group's tables (Atlas `counties/FL/duval.json`,
county root `baguqeerax3v…`, CountyTables `baguqeerafgk…`): it joins the `parcel`, `parcel_has_geometry` and
`geometry` parquet parts and writes one line per parcel `{parcel_identifier, geometries: [{cid, entity}]}`, sorted, with
an Oracle receipt (`captureId` = the file's sha256). The entity is the published object (polygon, request_identifier,
the statewide `source_http_request`); since lexicon #225 the handler drops `request_identifier` and links the request,
so the geometry CIDs are new ones.

```bash
for t in geometry:bafybeihp4ebemgy2emtzjy76bnusvqb3ae7ae3uksj6ho6vsl2gxgmid6m parcel_has_geometry:bafybeigwxtkbtfol6xs2cwx3epzoshwijpszscw4k764s2b76vx2za2ptu parcel:bafybeigt4vidpav5xgeyaciglimkxdzkdyzewfrwx6pqr3utvgwcybffx4; do
  curl -sSf -o tables/${t%%:*}.parquet https://ipfs.filebase.io/ipfs/${t#*:}; done
python3 duval/bulk/registered-geometry.py --tables tables --out geo/ --atlas-commit <atlas sha>
aws s3 cp --recursive geo/ s3://elephant-oracle-prepare/prepare/fl/duval/registered-geometry/bulk/<captureId>/
```

## Known gaps

- **Parcel boundaries are carried over, not re-derived.** The DCPAO files have no geometry and the statewide layer is not
  archived for Duval, so the boundaries come from the published County group (`registered-geometry`). The 2,081
  parcels new on the 2026 roll have no published boundary and get none.
- **Seed anchor.** See "Seed". The 133 published parcels that are no longer on the 2026 roll get no zip.
- **331 parcels with sales only in the at-certification file** get no sales: that file has no recorded download URL.
  Re-archive it with its asset URL to add it as a second sales source.
- **Deed types.** CT (Certificate of Title, about 83,000 deeds), CE (Conservation Easement) and blank instrument codes
  have no lexicon deed type; their deeds carry book and page only.
- **Building detail the page rules do not map.** Sheet vinyl and concrete floors, several wall and roof codes and
  "Frcd Not Ductd" heating have no rule in the page handler; those fields stay null (counts in the findings).
- **Exemptions (00015)** and the SJRWMD taxable value have no field in the published tax shape; they stay in the
  captures.
