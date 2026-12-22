# adams-co permit sources (P3c, 2026-12-17)

Tested with the local test host (3 newest permits) and `_shared/permit-common/pipeline.mjs` (Elephant CLI 2 230def2, pinned schemas). Nothing published.

| source_key | vendor | result | transformed | note |
|---|---|---|---|---|
| adams-co-county-eyeonadams-arcgis | arcgis | passed | 3/3 | Unincorporated Adams County permits; date is CaseOpened (application). |
| adams-co-aurora-open-data | arcgis | unlinked | 0/3 | Unlinked: the Aurora layer prints no parcel number and covers Aurora in Adams, Arapahoe and Douglas counties; the 3 newest permits' street lines match no Adams parcel situs (situsAdd) in the Colorado public parcels layer exactly (Arapahoe-side or differently written addresses). Same layer is already built for Arapahoe (arapahoe-co-aurora-open-data). |
