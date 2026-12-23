# Collin city permit portals: harvest summary (2026-11-27)

Nothing here is published yet. Raw data stays outside Git in `run/data/permits-portals/`.

## Result

Parcels with at least one permit: **93,998 → 161,104** (+67,106), i.e. 20.4% → **34.9%** of 461,216 official parcels.
(The 93,998 come from the appraisal district's permit copy already published. Weston's 10 parcels all already had appraisal-district permits, so they add no new parcels. Dallas without-ZIP linking added 1,916 parcels.)

| City | Vendor | Permits harvested | Linked to one Collin parcel | Parcels | Link rule |
|---|---|---|---|---|---|
| Frisco | eTRAKiT | 577,239 | 231,626 | 36,101 | unique situs address in Frisco |
| Allen | EnerGov | 84,771 | 75,182 | 25,730 | unique address + ZIP (portal ids are city ids, not CAD) |
| Princeton | EnerGov | 48,910 | 10,872 | 6,531 | CAD propid on the portal |
| Prosper | EnerGov | 30,559 | 9,099 | 4,647 | unique address + ZIP |
| Celina | MyGov | 27,447 | 26,323 | 13,673 | looked up per parcel address |
| Dallas | open data, all five sets (2010-10 onward), downloaded in full | 707,142 citywide (302,553 have no site address) | 7,155 | 3,912 | with ZIP: unique address + ZIP; without ZIP: address unique among Collin parcels in Dallas |
| Melissa | MyGov | 14,847 | 14,613 | 6,296 | per parcel address |
| Lavon | MyGov | 9,416 | 8,938 | 4,099 | per parcel address |
| Royse City | MyGov | 2,118 | 2,095 | 1,188 | per parcel address |
| Josephine | MyGov | 1,559 | 1,523 | 650 | per parcel address |
| Nevada | MyGov | 285 | 280 | 142 | per parcel address |
| Weston | CivicGov | 18 (portal total; went live 2026-09) | 18 | 10 | CAD propid on the portal, address must agree |
| **Total** | | **1,504,311** (Dallas is citywide) | **387,724** | | |

- Unlinked: 10,946 ambiguous (address fits more than one parcel, e.g. condos), 302,553 older Dallas rows with no site address, and 803,088 with no Collin match (Dallas rows are citywide, so most of its rows are Dallas County): permits in the Denton County parts of Frisco and Prosper, Dallas County parts of Dallas, right-of-way permits on street segments, and permits without an address or parcel (garage sales, utility franchise, etc.).
- Spot checks: sampled linked permits in Frisco, Celina, Dallas and Melissa all carry the same street address as the parcel they link to.
- Frisco has contractor names (CSV export) but no dates (the export has none; permit numbers carry the year). EnerGov and MyGov have dates and status but hide contractors.

## Dallas history

History boundary is "all available" (user, 2026-11-27). Dallas publishes permits from 2010-10-01 on. The four fiscal-year sets (2010-10 to 2018-09, 344,605 rows) have no site address on about 98% of rows (only permit number, type, date, map-grid cell and the contractor's own address), so none of their permits can be tied to a Collin parcel. All Dallas links come from the 2018+ set; 3,916 of them are rows with no ZIP, linked by an address that fits exactly one Collin parcel in Dallas (spot-checked).

## Not harvested

| City | Why | What unblocks it |
|---|---|---|
| McKinney, Collin County (unincorporated), Carrollton, Lucas | Connection timeouts: this machine exits from Canada and these portals block non-US traffic | A US VPN, then re-run |
| Plano | Search needs a public account | User signs up and signs in |
| Anna, Sachse | SmartGov public search returns no results | Records request |
| Farmersville | Cloudflare Turnstile | Records request |
| Richardson | Google reCAPTCHA | Records request |
| Garland, Wylie | No working public portal found | Records request |

## Next steps (not started)

1. Turn linked permits into lexicon `property_improvement` records, drop duplicates against the appraisal district's copy (same permit number and parcel), validate.
2. Rebuild the permits group CAR, hash, upload, and open a new Atlas PR (needs the user's go-ahead).
3. With a US VPN: McKinney (largest missing city), the county, Carrollton, Lucas.

## Code

- `portals/energov.py`, `portals/harvest-energov-lists.py`
- `portals/etrakit.py`, `portals/harvest-etrakit.py`
- `portals/harvest-mygov.py`, `run/mygov-lane.sh`
- `portals/harvest-dallas-opendata.py` (all rows of the five Dallas permit datasets, no filter)
- `portals/harvest-civicgov.py` (anonymous `r=permits/index` list + `r=permits/view` detail)
- `portals/link-city-permits.py` → `run/data/permits-portals/linked.jsonl`, `link-stats.json`
- Notes: `portals/PROBE-NOTES.md`
