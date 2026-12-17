# burlington-nj permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs burlington-nj` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| NJ DCA Construction Permit Data (Burlington County rows) | socrata | `elephant-xyz/county-scripts#116 burlington-nj/permit/burlington-nj-dca-socrata.js` | `burlington-nj-dca-socrata.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `burlington-nj/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
