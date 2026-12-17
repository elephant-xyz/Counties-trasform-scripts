> **kitsap-wa-county-dcd-permits-arcgis: Blocked (terms) 2026-12-17: Washington law, RCW 42.56.070(8), bars agencies from giving out lists of individuals for commercial purposes, and this source's records carry names of individuals: its Project_Name field holds owners' surnames. The source is removed from this PR; its config and handler are deleted in this commit.**

# kitsap-wa permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| kitsap-wa-county-dcd-permits-arcgis | arcgis | removed (blocked_terms, RCW 42.56.070(8)) | 0/3 (1/3 before removal) | Partial 1/3, unchanged by cfg.addressLookup (WA statewide Current_Parcels, the layer kitsap-wa county.js reads): addressLookup needs a county-format parcel, and the 2 unlinked TCO records print 352501-1-104-2008 (no '035-' county prefix), so they still go the address route, and '6101 STATE HWY 303 NE' matches no SITUS_ADDRESS exactly. Composing 035-<parcel> is not done (no guessed ids). |
