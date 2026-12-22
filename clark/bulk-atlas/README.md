# Clark County, NV: County handler (atlas-county-group)

`handler.js` is the County handler Clark runs in Transform: Clark's own copy of the generic `bulk/handler.js` (main at
`62b7710c`), run with the `atlas-county-group` base (mapping 1.0.5, the 1,000-parcel source-pages trial of 17 Dec).
The generic file stays as it is because Florida counties use it too. Clark's mapping registration will point at this
path when Transform moves to the lexicon #238 schema.

What this copy adds to the generic handler:

| Change | What |
|---|---|
| Inline captures | `captures.json` may carry the recipe and the published group inline (`inline: {recipe, atlas-county-group}`), with only the parcel's source pages (`gis`, `accela`) listed as captures. The handler reads the inline values and does not parse the listed pages; `--embed-captures` publishes only the pages. This was in the 1.0.5 trial handler but not in the repo. |
| Lexicon #238 | `address_1` is a `normalized_address` (no township/range/section/block), linked by `property_has_address`. `location` (every parcel, `property_has_location`) holds the township, range, section, block, lot and coordinates the Seed's address carries, null where it has none. Both cite the request the Seed address cites (Clark: the address-point layer). The Seed's `address` is no class of the County group: any relationship to it is dropped and counted (`seed_address_unlinked_<type>`). |
| Option A (18 Dec) | The live `property_to_normalized_address` rule needs a street name on every address, a street number unless the property is a `LandParcel`, and a unit for condo estates. A `LandParcel` whose situs has a street but no house number gets `address_1` with `street_number` null; the street is split by the shared rules with a placeholder number that is dropped; a numbered street name (`0 5TH ST`) is the street, any other leading number is never taken as one. Any other address the rules cannot repair leaves no `property_has_address` (that group does not validate); the reason is counted (`address_repair_reason_*`). |

| Source pages (22 Dec) | The input's listed pages are read: `captures/gis.html` (the parcel's AssessorMapv2 polygon feature) and `captures/accela.html` (its AccelaPoints roll rows), both JSON. They fill what the published group lacks, from the county's own fields only (table below). A page for another parcel is refused. |

### What the source pages add

| Field | From | Rule |
|---|---|---|
| `property.ownership_estate_type` = `Condominium` | polygon `Label_Class` 707 (Residential Condo Unit Parcel) or 805 (Commercial Condo Unit); or a published `property_type` `Condominium` (Atlas took it from 707) | The live address rule then needs a unit, so condo units no longer share one street address |
| `address_1.unit_identifier` | the legal description (published `property_legal_description_text`, else the roll's `legalDesc`) | Only when the situs text has no unit and a unit is required. `UNIT <n>` read after the subdivision name or after `PLAT BOOK <b> PAGE <p>` (a subdivision named `… UNIT 4` is a plat phase). For a condominium unit, `LOT <n>` there is the unit too: older condo plats number units as lots (`SILVER STREAM PLAT BOOK 37 PAGE 38 LOT 1..16 BLOCK 6` are sixteen roll rows at one address, `5845 W ROCHELLE AVE`). The Assessor's own location for `UNIT 2138` is `3125 N BUFFALO DR UT 2138`. No unit found: no address (`UNIT_REQUIRED_NOT_FOUND`) |
| `lot` | roll `parcelArea` (Assessor acres) | Only when the published group has no lot (Atlas wrote one only where the polygon's `ASSR_ACRES` > 0, which is 0 on most parcels). Acres to 4 decimals, sq ft = acres × 43,560; cites the roll page |
| `location` township, range, section, block, lot | roll `township`, `range`, `section_`, `block`, `lot` (trimmed) | Only when the Seed's address carries none (Clark's never does); `location` then cites the roll page |
| `property.subdivision` | roll `subdivision` | trimmed |

Not written from the roll: `ownerFullName` and `mailAddress*` lag the recorded owners by years (479 trial parcels with both:
239 name the owner before the published last sale), so they are not current owners; `landValue`, `improvedValue`,
`exemptValue` are already the published tax row and the layer states no year; `zoning` is `CITY` on every row.

The rest (steps, input zip, sources) is described in `bulk/README.md`; source field layouts are read from
`bulk/sources/`.

## Checks

```bash
node --test clark/bulk-atlas/test/*.test.mjs
node clark/bulk-atlas/sync-address.mjs --check   # after a change to _shared/address-repair: run without --check
```
