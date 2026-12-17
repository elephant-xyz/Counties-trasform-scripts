# polk-fl permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs polk-fl` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Winter Haven eSuite Permits | esuite | `elephant-xyz/county-scripts#105 polk-fl/permit/polk-fl-winter-haven-esuite.js` | `polk-fl-winter-haven-esuite.config.json` | skipped |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `polk-fl/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
