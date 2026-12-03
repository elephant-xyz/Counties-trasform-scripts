# Carrollton (DCAD C02), CityView: discovery and benchmark (2026-11-28)

The main session saved this from the research agent's report. The probe scripts, `benchmark.json`, `probe-run-1/`, `issuer-attribution.json` and `issuer-attribution.md` are in this folder.

## Access
Anonymous access, with no login and no CAPTCHA. Every request returned 200 except one detail-page timeout, which a retry fixed (1 failure in 126 requests). There is no record-level open data (no Socrata, no ArcGIS permit layer, no CSV). The city only publishes aggregate quarterly PDFs, and it sends requests for permit copies to Open Records. No request was sent.

## Route: the property page
`/Property/PropertyReview?searchKey=desc&searchValue=<DCAD pID>`
- The page is keyed by DCAD pID. It lists every permit on the parcel back to about 1990 on one page, with no paging; one commercial parcel had 617 permits.
- Each row has the permit number, type, work class, status, issued date, sub-type and description.
- Detail page: `/Permit/StatusReference?referenceNumber=<number>`.
- Search has a single free-text box that accepts a parcel, an address or a permit number. Partial numbers return about 19 rows at most, and anonymous users cannot search by date.

## Coverage against DCAD (62 samples, 2006–2026; 60 have a number)
- 56 were found on the requested parcel's own page.
- 3 were found only by searching the number, because the portal files them under another parcel (pID 959853 instead of 959854, an address with no parcel for pID 984925, and pID 99133 for account 991162). These stay **unlinked, with a reason**.
- 1 (`23-1838`) was not found. DCAD's date for it, `0023-12-12`, is invalid, so it is quarantined.

**Number rules.** Numbers from 2019 on (`PRPL202005780`) are the same in both systems. An older DCAD number like `15-00003953` becomes `PR15-3953`; this held for all 24 tested. A converted number is accepted only when it appears on the requested parcel's own page.

**Dates.** DCAD's issued date matched the portal's issued date for only 24 of 56 permits. Keep the portal's application, issued, finaled and expiration dates as separate fields.

## Fields (anonymous)

| Field | Available |
|---|---|
| Number, type, status | yes |
| Application, issued, expiration dates | yes |
| Finaled date | 23 of 58 |
| Work class | 28 of 58 |
| Description | yes (blank on some old permits) |
| Address, owner name | yes |
| Parcel | from the property page |
| Occupancy code | 9 of 58 |
| Valuation | not shown |
| Contractor, licence | **not shown (unavailable)** |
| Inspections, fees | login only |

**Linking.** A permit is linked to a parcel only when it is listed on the requested parcel's own property page. The detail page's location is not trusted: one showed a land ID and another a neighbouring parcel.

## Benchmark (concurrency 1, at least 1.1 s between requests)
Average request time: property page 3.4 s, detail page 3.6 s, search 1.45 s. There are 24,366 Denton parcels inside Carrollton.

| Pass | Concurrency 1 | Concurrency 2 |
|---|---|---|
| Property pages only | 30.5 h | 15.2 h |
| Plus every detail page, 5 permits per parcel | 191 h | 95 h |
| Plus every detail page, 8 permits per parcel | 287 h | 143 h |

**Plan.** A property-page pass at concurrency 2, then detail pages only for the permits a decision depends on. A full detail pass would take more than 48 h, so it needs the user's approval first.

## Harvester design
A `cityview` vendor module driven by county config, with no per-county branch. For each parcel:
1. Fetch the property page and store its hash.
2. Check that the page's parcel number equals the requested pID.
3. Extract the permit list, linked to that parcel, with the page hash kept as evidence.
4. Write a status file marking every permit as linked, or unlinked with a reason.

Retry timeouts and 5xx errors with backoff. A parcel with no page completes with zero permits and a reason. Quarantine impossible DCAD years. Write no contractor, company or licence edges. Dallas and Collin parcels are out of scope.

## Task 2: who issued permits with water-district codes or no issuer (28,591 DCAD rows)
A permit is attributed only when its number format is distinctive (at least 90% of uses and at least 20 uses, with matching years) **and** the parcel's current city in the DCAD nightly export agrees. **2,868 were attributed; 25,723 stay unresolved.**

| Authority | Attributed |
|---|---|
| Frisco | 1,540 |
| Fort Worth | 580 |
| Flower Mound | 561 |
| Sanger | 88 |
| Northlake | 23 |
| Little Elm | 19 |
| Denton County | 16 |
| Cross Roads | 14 |
| Prosper | 11 |
| Trophy Club | 7 |
| Carrollton | 3 |
| Coppell | 3 |
| Corinth | 2 |
| Plano | 1 |

The unresolved groups, and why:
- **W14 (Lantana, 4,276):** numbered by a single Lantana program, not by any city or the county.
- **W09 (Castle Hills, 3,788):** the number formats match Celina's or Trophy Club's, which points to a shared third-party inspection firm; 1,359 are only Lewisville candidates.
- **W39 (Harvest, 4,041):** a vendor style of numbering.
- **PV (389):** 92 are only Providence Village candidates.
- **W16, W17, W18:** mostly DCAD date stamps standing in for permit numbers.

The location test uses each parcel's city today, not its city at the time of issue, so the number-format test is the guard.
