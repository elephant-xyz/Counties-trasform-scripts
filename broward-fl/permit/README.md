# broward-fl permits (Property Improvement)

Permit sources for this county from the permit catalog (`access_status: active`), tried by lane P3a. Tested sources are prepared by their county-scripts permit prepare script and turned into the lexicon **Property Improvement** data group by the shared handler `_shared/permit-<vendor>/vendor.js` (built by `node _shared/permit-common/build.mjs broward-fl` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Town of Davie eSuite | esuite | - | `broward-davie-esuite.config.json` | recorded |
| City of Fort Lauderdale Permits | accela | - | `broward-fort-lauderdale-accela.config.json` | recorded |
| City of Hollywood Accela | accela | - | `broward-hollywood-accela.config.json` | recorded |
| City of Pembroke Pines EnerGov | energov | - | `broward-pembroke-pines-energov.config.json` | recorded |
| City of Plantation Accela | accela | - | `broward-plantation-accela.config.json` | recorded |
| Unincorporated Broward County POSSE | custom | - | `broward-unincorporated-posse.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (`parcelPattern`, from county-scripts `<county>/county.js` idPattern), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
