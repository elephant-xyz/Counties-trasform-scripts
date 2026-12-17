# somerset-nj permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs somerset-nj` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| NJ DCA Construction Permit Data (Somerset County) | socrata | `elephant-xyz/county-scripts#116 somerset-nj/permit/somerset-nj-dca-socrata.js` | `somerset-nj-dca-socrata.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `somerset-nj/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
