# Duval raw-source bulk handler: findings (8 Dec 2026)

`duval/bulk/` (split.mjs + handler.js) turns the DCPAO certified rolls and sales file into one County group per
parcel. This records how it was checked. Validation used elephant-cli `build-7b80b9b` (the release Transform pins,
x86_64-apple-darwin asset, sha256-checked), with the schema manifest loaded from https://lexicon.elephant.xyz/api/manifest.

## Sample and validation

2,500 parcels chosen across use codes (every DCPAO use code at least min(count, 5) times, the rest by frequency),
plus condos with and without units, mobile homes, multi-family, commercial, industrial, vacant, agricultural,
government, many-building and many-sale parcels and the 30 largest by record count; plus the 2 parcels with the most
output files in the county.

| | Parcels |
|---|---|
| Split, with the published Seed (seed anchor) | 2,471 |
| Split, raw Seed (no published zip) | 29 (+2 large ones split without the anchor) |
| `elephant-cli package` ok (handler, lexicon validation, hash, CAR self-check) | **2,501 / 2,501** |
| Parcel boundaries: published parcels whose `parcel_has_geometry` CIDs equal the published ones | **2,472 / 2,472** (2,555 polygons); the 29 parcels with no published zip get none |
| Property CID equal to the published one (parcels with an anchor) | **2,472 / 2,472** (final run, with geometry; the 2 largest-output parcels included) |

Property types in the sample: SingleFamily 952, LandParcel 872 (commercial, industrial, agricultural, institutional and
government DOR classes), Condominium 217, VacantLand 186, MultiFamily <10 74, MultiFamily >10 70, ManufacturedHousing 68,
ResidentialCommonElementsAreas 47, Cooperative 7, Retirement 6, MiscellaneousResidential 1; 89 DOR classes.

The only failures seen during the runs were the lexicon manifest answering HTTP 502 (1,401 parcels in one run, 4 after
eight retries in the next). All of them passed when the manifest answered. Symlinked input zips are refused by
`package` (`invalid_input`), so copy zips, do not link them.

## Timing (largest parcels, one at a time, whole `package` run)

| Parcel | What | Files | Wall |
|---|---|---|---|
| 1425040100R | 622 recorded transfers with deeds (master parcel) | 2,509 (CAR 718 KB) | 3.8 s |
| 1693970200R | 176 buildings | 1,096 (CAR 445 KB) | 2.4 s |
| 1207390030R | 177 buildings | 1,086 (CAR 376 KB) | 2.3 s |
| 1485210030R | 118 buildings, 4,770 roll records | 752 (CAR 500 KB) | 1.9 s |

Median 1.2 s over the 34 largest. This includes validation, hashing and the CAR write, so the handler alone is well
inside Transform's 25 s handler and 30 s Lambda limits. `buildGroup` itself (Node) takes at most 0.9 s on any parcel
of the county.

## Whole county

`split.mjs` over the full files: 405,725 zips (1.35 GB), 48 min on a laptop (disk-bound), 218 MB peak RSS. 5,208 RE
numbers only in the 2025 roll or the sales file were counted and not written.

`buildGroup` over all 405,725 zips: **0 errors.** At most 2,507 entities + relationships on one parcel (1425040100R, 622 transfers; its CAR is 716 KB,
under the 1 MiB packed-block limit); 1 parcel over 1,500 files; 47 parcels keep Building layouts only (46) or one
parcel structure (1) to stay within the 1,500-file building budget.

Relationships: tax 804,054, sales 2,056,434, deeds 2,038,172, person 477,713, company 147,007, lot 405,725, layout
393,030 (+ 2,719,807 child links), structure 390,535, utility 361,066.

| Address outcome | Parcels |
|---|---|
| Structured `address_1` linked | 375,299 (92.5%) |
| No house number (`0 …`, road-only situs) | 28,730 |
| The split disagrees with the roll's own parts (left unlinked) | 1,016 |
| Unparseable / schema pattern / no address text | 78 / 109 / 10 |
| Unit required but none in the site address (condo-like, or one of 2+ homes at the same street address: 1,010 such addresses) | 472 |
| Confidential parcel (00001 field 6 = Y), withheld | 11 |

Owner lines: 493,700 people and 147,217 companies parsed; 4,997 lines not parsed (masked `** CONFIDENTIAL **` lines and
names the shared parser cannot split safely) are left in the captures. 11,417 parcels have owners but no dated
transfer: their owners go on one undated transfer.

## Parcel boundaries

The DCPAO files have no geometry, so the boundaries are carried over from the published County group (a decision,
8 Dec): `registered-geometry.py` joins the `parcel`, `parcel_has_geometry` and `geometry` parts of its CountyTables.
403,777 parcels and 407,488 polygons, every published parcel has at least one; the capture is 69 MB
(`duval-registered-geometry.ndjson.gz`, sha256 `1eacc5df…c054`). On the sample, every published parcel's
`parcel_has_geometry` targets in the packed County block are the published geometry CIDs (checked against the
12-06 zips, not against the lookup). Of the 405,725 roll parcels, the 2,081 new since the statewide capture get none.

## Compared with Atlas (50 parcels)

The 50 parcels were compared class by class with the published group in the 12-06 zips (values without provenance;
identical objects counted once, as their CID is one).

| Class | Atlas | Here | Equal | Parcels identical |
|---|---|---|---|---|
| lot | 50 | 50 | 50 | 50/50 |
| deed | 245 | 243 | 243 | 43/45 |
| sales_history | 286 | 240 | 240 | 5/50 |
| mailing_address | 50 | 50 | 48 | 48/50 |
| company | 38 | 46 | 25 | 23/40 |
| person | 12 | 18 | 11 | 5/13 |
| tax | 96 | 96 | 37 | 3/50 |
| property | 50 | 50 | 0 | 0/50 |
| structure | 36 | 230 | 1 | 1/36 |
| geometry | 68 | 68 | 68 | 50/50 |
| utility, layout | 0 | 51, 720 | | |

Every difference has one of these causes:

- **property**: `property_type` and `property_usage_type` are equal on all 50. The legal text is the full 00002 text
  (Atlas had the statewide `S_LEGAL`, which is the first line); `subdivision` and `zoning` are new; `livable_floor_area`
  is the heated area of the buildings (Atlas: DOR's `TOT_LVG_AR`, the effective area); `number_of_units` is DCPAO's
  Rooms / Units (Atlas: DOR's residential units).
- **sales_history**: every dated Atlas transfer is here. Atlas also had one undated transfer per parcel, made by the
  statewide conversion to carry the owner; here the owner goes on the newest dated transfer.
- **deed**: 2 Atlas deeds came from the statewide base for plat-book (PB) recordings, which are not transfers.
- **tax**: 2025 rows are equal except the land amount, which is now written (sum of the land lines). 2026: Atlas kept
  the statewide base row (DOR values) wherever the certified roll differed, including agricultural parcels; here the
  2026 row is the certified roll.
- **company / person / mailing**: DOR cut owner names at 30 characters (`… OWNER L`, `… LIVING TR`); here they are
  whole. Co-owners on further owner lines are written (Atlas kept one owner). Two parcels changed owner (and mailing
  address) on the 2026 roll.
- **structure, utility, layout**: per building from the roll (page-handler rules). Atlas had one structure with
  `number_of_buildings` only.
- **geometry**: carried over from the published group (`registered-geometry`): identical on all 50.

## Address repair

Structured `address_1` from the roll's own site-address parts, written only when the shared rules give back the same
house number, street and unit; condo-like properties need their unit (`unitRequired`). Counts over the whole county are
in the section above.

## Lexicon gaps and unmapped codes

- Deed instrument codes with no lexicon deed type: CT Certificate of Title, CE Conservation Easement, RD and blank (deed
  written with book and page only). PB rows are not transfers.
- DOR classes 90, 93, 94, 98, 99 (leasehold, subsurface rights, right of way, centrally assessed, non-ag acreage) have
  no usage in the statewide map: `property_usage_type` null, as on Atlas (93 and 94 do set `ownership_estate_type`).
- Building element texts the page rules do not map (counts over the 2026 roll): `8 Sheet Vinyl` 95,220 and
  `7 Cork/Vnyl Tile` 9,202 floors, `3 Concrete Fin` 11,867, `9 Pine/Soft Wood` 10,691, `3 Frcd Not Ductd` heating 13,280,
  `25 Modular Metal` 8,772, `7 Cem Fib Shing` 7,378, `4 Single Siding` 7,345 and `11 Board & Batt` 6,205 walls, and
  smaller ones. They stay in the captures; the fields are null.
- 00015 exemptions and the SJRWMD taxable value (00001 field 27) have no place in the published tax shape.
