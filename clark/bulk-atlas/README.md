# Clark County, NV: County handler (atlas-county-group)

`handler.js` is the County handler Clark runs in Transform: Clark's own copy of the generic `bulk/handler.js` (main at
`62b7710c`), run with the `atlas-county-group` base (mapping 1.0.5, the 1,000-parcel source-pages trial of 17 Dec).
The generic file stays as it is because Florida counties use it too. Clark's mapping registration will point at this
path when Transform moves to the lexicon #238 schema.

What this copy adds to the generic handler:

| Change | What |
|---|---|
| Inline captures | `captures.json` may carry the recipe and the published group inline (`inline: {recipe, atlas-county-group}`), with only the parcel's source pages (`gis`, `accela`, `xapo`, `assessor`) listed as captures. The handler reads the inline values and the listed pages (see Source pages); `--embed-captures` publishes only the pages. This was in the 1.0.5 trial handler but not in the repo. |
| Lexicon #238 | `address_1` is a `normalized_address` (no township/range/section/block), linked by `property_has_address`. `location` (every parcel, `property_has_location`) holds the township, range, section, block, lot and coordinates the Seed's address carries, null where it has none. Both cite the request the Seed address cites (Clark: the address-point layer). The Seed's `address` is no class of the County group: any relationship to it is dropped and counted (`seed_address_unlinked_<type>`). |
| Option A (18 Dec) | The live `property_to_normalized_address` rule needs a street name on every address, a street number unless the property is a `LandParcel`, and a unit for condo estates. A `LandParcel` whose situs has a street but no house number gets `address_1` with `street_number` null; the street is split by the shared rules with a placeholder number that is dropped; a numbered street name (`0 5TH ST`) is the street, any other leading number is never taken as one. Any other address the rules cannot repair leaves no `property_has_address` (that group does not validate); the reason is counted (`address_repair_reason_*`). |

| Source pages (22 Dec) | The input's listed pages are read, inline input or not: `captures/gis.html` (the parcel's AssessorMapv2 polygon feature), `captures/accela.html` (its AccelaPoints roll rows), `captures/xapo.html` (its address points, `Accela/ACCELA_XAPO_POINTS/MapServer/0`) and `captures/assessor.html` (its Assessor extract row, `GISMO/Address/MapServer/2`, layer `AOEXT_V`: the layer Atlas took Clark's sales and owners from). All JSON. They fill what the published group lacks, from the county's own fields only (table below). A page for another parcel is refused. |

### What the source pages add

| Field | From | Rule |
|---|---|---|
| `address_1.unit_identifier` | address point `unitStart`, else extract `strunit` (`UT 2138` -> `2138`) | When the situs text has no unit: the one unit of the parcel's address points (else of the extract row) whose house number and street name are the situs's; several units at that street address give none (`situs_units_several`). This is the Assessor's own situs unit (parcel page location `3125 N BUFFALO DR UT 2138`, `5845 W ROCHELLE AVE 103`). The legal description's `UNIT n` is not: `OWENS CONDO UNIT 4 … UNIT 5 BLDG 170` is `1441 LINNBAKER LN UT 202`, `WESTWOOD POINT … UNIT 370` is `5440 RIVER GLEN DR 382` |
| `property.ownership_estate_type` = `Condominium` | extract `STATELANDUSE` ending `.C` ("Condo Ownership", e.g. `21.170.C`, `24.160.C`); polygon `Label_Class` 707 (Residential Condo Unit Parcel) or 805 (Commercial Condo Unit); a published `property_type` `Condominium` (Atlas took it from 707) | The live address rule needs a unit for a condo, so the estate is written when the site address has its unit, or when the parcel has no site address. A condo whose unit is in no capture (e.g. a townhouse condo with its own house number, `strunit` blank) keeps its address and goes without the estate (`condo_estate_held_no_unit`) |
| `tax` (one row per fiscal year) | extract `FISCALYEAR` and `LYFISCALYEAR` (the year before) | Replaces the published row (the roll's values, no year). `tax_year` = `FISCALYEAR` (2028 = July 2027 to June 2028; `period_start_date` / `period_end_date` 1 July / 30 June); land `LANDVAL`; building `IMPVAL + CEVAL` (the common-element share; the Assessor's page shows the sum as Improvements); assessed `TOTVAL`; exemption `EXMPTVAL`; taxable `TOTVAL − EXMPTVAL` (the lexicon's definition). These are the Assessor's assessed values (35% of Nevada taxable value; checked against the parcel page on 274 values). No market value: Clark publishes none |
| owners (`person` / `company`) | extract `owner`, `owner2` | Only when the published group has none. One owner per line, co-owners kept: `SCHROEDL ANTHONY B & NANCY` is Anthony B Schroedl and Nancy Schroedl (the roll writes a shared last name once); a trustee line `LAKE NORA ELIZABETH TRS` is the person; a line naming an organization is one company. Linked to the published sale whose deed is the current owner's document (`DOCNO`), else to a new transfer dated `DOCDATE` with that deed, priced (`SALEPRICE`) only when `SALEDATE` is `DOCDATE`'s month |
| `property.property_structure_built_year` | extract `CONSTYR` | a year from 1700 to next year |
| `lot` | extract `LANDACRES`, else roll `parcelArea` | Only when the published group has none (Atlas wrote one only where the polygon's `ASSR_ACRES` > 0, which is 0 on most parcels). Acres to 4 decimals, sq ft = acres × 43,560 |
| `location` township, range, section, block, lot | roll `township`, `range`, `section_`, `block`, `lot` (trimmed) | Only when the Seed's address carries none (Clark's never does); `location` then cites the roll page |
| `property.subdivision` | roll `subdivision`, else extract `subname` | trimmed |

An entity that takes fields from a page also links that page's request (`<class>_has_source_http_request`).

Not written: the roll's `ownerFullName` and `mailAddress*` lag the recorded owners by years (of 479 trial parcels with
both, 239 name the owner before the published last sale); the extract's `MAIL_ADDRESS1..3` carry no city, state or
ZIP on many rows; the roll's `zoning` is `CITY` on every row. Building characteristics (floor area, bedrooms, baths,
stories, roof, construction, garage, pool) are only on the Assessor's parcel page
(`maps.clarkcountynv.gov/assessor/AssessorParcelDetail/ParcelDetail.aspx?hdnParcel=<APN>&hdnInstance=pcl7`), which
is not captured.

### Building the input

`split.mjs` builds every parcel's input zip from the sources, as a Transform split (county-pipeline
`split.splitter`: `{type: github, repository: elephant-xyz/Counties-trasform-scripts, ref: <commit>, dir:
clark/bulk-atlas, entry: split.mjs}`) or locally (Node 20+, no dependencies):

```bash
node clark/bulk-atlas/split.mjs \
  --source split=<runs/elephant-splits/spl-81d8dc79…/outputs/zips/> \
  --source pages=<prepare/nv/clark/appraisal/properties/> \
  --source xapo=<prepare/nv/clark/gis-accela-xapo-points/bulk/5665a0ec…/> \
  --source assessor=<prepare/nv/clark/assessor-extract/bulk/64497e3b…/> \
  --out zips/ [--parcels list.txt] [--limit N]
```

Each zip is the 17 Dec trial's form (`runs/elephant-splits/trial-clark-pages-20261217/`): the split zip's Seed and
request byte for byte, the recipe and published group inline in `captures.json`, and the listed captures `gis`,
`accela` (the last capture id under `pages/<APN>/`), `xapo` and `assessor` (the parcel's rows, each with its page's
request from the capture's `receipts.ndjson`; none when the parcel has no row). The layers are bucketed on disk by
the first three APN digits first, so memory holds one bucket. `add_pages.py` does the layer step alone on zips that
already carry `gis` and `accela`.

### The Assessor extract

`captures/assessor.html` is the parcel's row(s) of `GISMO/Address/MapServer/2` (`AOEXT_V`), captured 22 Dec 2026 in the
`arcgis-layer` form (`raw/<page>.json.gz` + `receipts.ndjson` + `receipt.json`):
`s3://elephant-oracle-prepare/prepare/nv/clark/assessor-extract/bulk/64497e3beab755af81e243b73aaff3789e260754a02dab5ea33db5f498141c6b/`
(874 OBJECTID pages, 868,533 rows: the layer's count that day; 122 MB). Without it the handler writes everything
else above (units then come from the address points only).

The rest (steps, input zip, sources) is described in `bulk/README.md`; source field layouts are read from
`bulk/sources/`.

## Checks

```bash
node --test clark/bulk-atlas/test/*.test.mjs
node clark/bulk-atlas/sync-address.mjs --check   # after a change to _shared/address-repair: run without --check
```
