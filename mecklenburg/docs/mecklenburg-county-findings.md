# Mecklenburg County, NC: findings

Mined 2026-11-26 to 2026-11-27. Sources are listed in `mecklenburg-sources.yaml`.

## Parcels

- 430,369 properties in the county group after the follow-up run: 455 parcels new in the county layer added, 14 withdrawn parcels removed.
- 107 Assessor parcels have no row in `TaxParcel_camadata` (0.02%).
- Published base recovered from the published tables: 429,913 of 429,928 properties and 15,427,048 blocks proven by CID in 153 s; 15 properties and 1,838 address blocks read from the gateway by CID instead.

## Sales

Source: county GIS layer `TaxParcelSales/FeatureServer/0` (1,605,719 rows), joined on `parcelid`.

| | Before | After |
|---|---|---|
| `sales_history` | one per property (latest transfer) | 1,518,487 |
| `deed` | one per property | 1,522,617 |
| Properties with a sale | | 430,342 |

- The parcel layer and the transfer layer described the same transfer twice on 33,717 properties (same date and price, different deed reference). One sale per transfer is kept: the parcel-layer sale with the transfer layer's deed (Atlas PR 185).
- 301 properties with two or more same-day, same-price transfers and 2,221 with a same-day transfer at a different price were left as they are: which transfer is the same cannot be shown.
- Blank disqualification reason maps to `TypicallyMotivated`, `PROBATE` to `ProbateSale`; other reasons get no sale type. The grantee is written as the buyer; the grantor is not written.
- Not used: property record cards (vendor terms forbid robots and scraping), Register of Deeds web access (`robots.txt` disallows all).

## Tax

- Unchanged. The GIS has no bill amount, taxable value or prior-year field. The tax bill search (`taxbill.co.mecklenburg.nc.us`) was measured on 25 parcels (`capture/probes/taxbill_pilot.py`) and not harvested.

## Permits

Issuer: Mecklenburg County LUESA Code Enforcement for Charlotte, Cornelius, Davidson, Huntersville, Matthews, Mint Hill, Pineville and the unincorporated county.

| | Records |
|---|---|
| Registered before PR 200 | 698,273 permits on 276,502 properties |
| WebPermit portal, added | 605,919 (issue dates 2016-10-04 to 2026-11-25) |
| Legacy GIS layer, retired parcels re-joined | 13,933 |
| `AccelaAllPermits`, re-joined by exact address | 1,566 |
| GWS wells | 3,043 |
| Published | 1,322,734 permits on 310,752 properties (72.21% of county-group properties) |

- WebPermit join: listing address text to the county master address table (679,544 rows), exactly one parcel; then canonical street-type, directional and unit forms; then the parcel printed for the same permit number in the Certificate of Occupancy layer. 97.5% of listed permits join to exactly one parcel; 60 of 60 sampled permit pages print the same parcel; 98.4% of canonical-form joins agree with the Certificate of Occupancy layer (`transform/analysis/`).
- A permit-number prefix that matched exactly one permit returns that permit's own page instead of a list; for 1,701 such permits the parcel number printed on the page is used (`capture/single_hits.py`).
- WebPermit pacing: 1, 2 and 4 parallel requests gave 0.98, 1.77 and 3.0 requests per second with no errors; the harvest ran at 5 workers, about 3.7 requests per second.
- Not joined: 9,486 portal permits with no or several matching parcels; 10,630 permits on parcels outside the county group.
- The portal holds no permits before October 2016 and the listing has no status, so portal permits have no `improvement_status`.
- `M3601280` cannot be read: the portal returns a database error for it.
- Zoning (Z) and sign (S) permits are not harvested: no lexicon type. Septic permits: no lexicon type.
- No contractor, person or licence is written: no North Carolina licensing baseline is loaded, and the Secretary of State site answered HTTP 403 from this egress.
- Three properties stay linked in the packed archive: their permits block is over the packed block size limit.

## Blocked

- Accela Citizen Access (`aca-prod.accela.com/MECKLENBURG`, records from 2024-01): its terms of use prohibit commercial use without written permission. Probes: `capture/probes/accela_probe.py`, `accela_volume.py`. The same permits are published through the county GIS copy `AccelaAllPermits`; what the portal adds is the licensed professional, licence number, fees and inspections. A public records request is the route.
