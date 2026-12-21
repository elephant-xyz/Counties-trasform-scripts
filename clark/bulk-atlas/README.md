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

The rest (steps, input zip, sources) is described in `bulk/README.md`; source field layouts are read from
`bulk/sources/`.

## Checks

```bash
node --test clark/bulk-atlas/test/*.test.mjs
node clark/bulk-atlas/sync-address.mjs --check   # after a change to _shared/address-repair: run without --check
```
