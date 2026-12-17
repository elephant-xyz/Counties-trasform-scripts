# allegheny-pa permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs allegheny-pa` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Pittsburgh PLI Permits (WPRDC) | ckan | `elephant-xyz/county-scripts#107 allegheny-pa/permit/allegheny-pa-pittsburgh-wprdc-ckan.js` | `allegheny-pa-pittsburgh-wprdc-ckan.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.
