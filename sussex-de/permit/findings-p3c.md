# sussex-de permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| sussex-de-delaware-firstmap-permits | arcgis | passed_partial | 2/3 | Partial 2/3 with cfg.addressLookup (#871) on the Sussex 911 Address layer (map.sussexcountyde.gov, TaxID, PrimaryAddress=1; same layer as the Sussex seed, DE #908). Before: unlinked 0/3. Parcel 231-12.00-245.00 has no site address in that layer. No permit number (OBJECTID stands in), year-only dates. |
