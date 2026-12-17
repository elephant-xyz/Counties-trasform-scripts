# orange-fl permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs orange-fl` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Orlando Permit Applications (Socrata) | socrata | `elephant-xyz/county-scripts#102 orange-fl/permit/orange-fl-orlando-socrata.js` | `orange-fl-orlando-socrata.config.json` | skipped |
| City of Winter Park EnerGov Self Service | energov | `elephant-xyz/county-scripts#103 orange-fl/permit/orange-fl-winter-park-energov.js` | `orange-fl-winter-park-energov.config.json` | skipped |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `orange-fl/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
