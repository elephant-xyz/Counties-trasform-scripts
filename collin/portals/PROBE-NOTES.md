# Collin city permit portals: probe notes (2026-11-26)

## Tyler EnerGov (Allen, Prosper, Princeton)
- Anonymous JSON API: `GET /apps/selfservice/api/energov/search/criteria`, then `POST /apps/selfservice/api/energov/search/search`.
- Headers: `tenantId: 1`, `tenantName`/`Tyler-TenantUrl` = tenant (AllenTXProd, ProsperTXProd, "Princeton Tx"), `Tyler-Tenant-Culture: en-US`.
- Body: the criteria object with `SearchModule: 1`, `FilterModule: 2` (permits), `ExactMatch: true`, `Keyword`, top-level `PageNumber`/`PageSize` (500 per page works).
- Every criteria filter (dates, ParcelNumber) is ignored in this mode. Only `Keyword` narrows. SearchModule 2 returns 0 and 3 returns 500.
- A search returns at most 10,000 results.
- `MainParcel` on each result = Collin CAD propid (e.g. 115930), so parcels link directly.
- Allen: 84,771 permits. Permit numbers look like `000613-2024-RMISC`. Year keywords split them (2017+ is the bulk), but 2019 (10,961) and 2023 (11,812) exceed the cap and need a second split.
- Prosper: 30,559 permits. Permit numbers don't carry the year in the same way, so another split is needed (permit-type keyword or per-parcel keyword).
- Keyword = a parcel id returns that parcel's permits (Allen 115930 -> 2), which gives a per-parcel fallback.
- Detail and contacts: `api/energov/permits/permitdetail` and `api/energov/entity/contacts/search/search` (from the playbook; not yet probed).

## eTRAKiT (Frisco, Plano)
- Frisco `Search/permit.aspx` is public. It searches by site address, contractor name or parent project number (ASP.NET postback form).
- Plano redirects search to `login.aspx` (Public Login). It needs a registered public account, which the user must create and sign in to.

## Not probed yet
MyGov (Celina, Josephine, Lavon, Melissa, Nevada, Royse City), SmartGov (Anna, Sachse), OpenGov (Farmersville), Accela (Dallas), Richardson (custom Domino), Weston (CivicGov).

## EnerGov list harvest (2026-11-27, complete)
| City | Permits (portal total = collected) | Parcel key on portal | Link method | Permits linked | Parcels |
|---|---|---|---|---|---|
| Princeton | 48,910 | Collin CAD propid (addresses agree) | appraisal propid | 10,872 | 6,531 |
| Prosper | 30,559 | Denton-style `D…` ids | unique situs address (number + pre-dir + street + ZIP) | 9,099 | 4,647 |
| Allen | 84,771 | city's own ids (NOT CAD propid; numeric matches were coincidental) | unique situs address | 75,191 | 25,733 |

- Parcels with a permit: 93,998 (CAD feed) -> 114,545 with these three cities (+20,547; 20.4% -> 24.8% of 461,216).
- Addresses matching more than one parcel (condos etc.) are left unlinked: Allen 2,676, Prosper 561.
- Princeton: most unlinked permits have no parcel (garage sales, utility franchise, etc.).
- Detail call (`permitdetail`) adds only job value, square feet and work class, which have no lexicon field, so it is skipped. Contacts are private on all three portals.
- Raw pages and permits.jsonl: run/data/permits-portals/<city>/ (outside Git). Harvester: portals/harvest-energov-lists.py.

## Overnight portal survey (2026-11-27)
| Jurisdiction | Vendor | Result |
|---|---|---|
| Frisco | eTRAKiT | Harvesting by permit-number prefix + CSV export (has contractor name, no dates). Search capped at 1,000. Server stopped answering once under load; resumed with a 3 s delay. |
| Plano | eTRAKiT | Needs a public account sign-in (user action). |
| Celina, Melissa, Lavon, Nevada, Royse City, Josephine | MyGov | Harvesting per Collin parcel address (lookup -> location -> permits). |
| Anna, Sachse | SmartGov | Public search returns "No results found" for every query: no public permit data. Records request needed. |
| Farmersville | OpenGov | Record search behind a Cloudflare Turnstile challenge; not automated. |
| Richardson | custom (Domino) | Search protected by Google reCAPTCHA; not automated. |
| Weston | CivicGov | Anonymous list `index.php?r=permits/index` (Permits_page=N) + `r=permits/view&id=N`; search page needs login but the list does not. Portal went live 2026-09: 18 permits total, all harvested and linked (CAD propid + address agreement; portal City field is unreliable, e.g. a Celina parcel shown as MCKINNEY). |
| Dallas | open data (e7gq-4sah 2018+, FY sets azf5-sdcr, fs84-rv8z, rzm4-tcqx, w2uy-zn9f back to 2010-10) | All 743,279 rows downloaded unfiltered (707,142 after dedupe by permit number). FY sets: ~98% of rows have no site address, so unlinkable. 2018+: 3,239 linked by address + ZIP, 3,916 more without ZIP by address unique among Collin parcels in Dallas. Postal ZIP 75287 crosses the county line; some permits on Collin parcels carry 75001/75006. |
| McKinney, Collin County (unincorporated), Carrollton | EnerGov / EnerGov / CityView | No response from this machine either (connection timeouts); still blocked. |
| Garland, Lucas, Wylie | unknown / CitizenServe | Not re-probed beyond the catalog; records-first. |

## Plano and McKinney bulk sources (2026-11-30, kit 0.206.0 permit coverage playbook)
| City | Source | Collected | Linked | Parcels | Notes |
|---|---|---|---|---|---|
| Plano | City OpenData layer `maps.planogis.org/arcgiswad/rest/services/OpenData/BuildingInspectionPermits/FeatureServer/0` (issuer's own; public, no sign-in) | 204,063 (all permit types incl. trade; issued 1998-02-19 to 2026-11-30) | 196,723 (point_in_parcel 196,067; address 656) | 60,753 | Kit `arcgis-layer` collector, outSR 4326 (same as CAD parcel polygons). Truth check: point vs exact address in Plano agree on 177,061 of 177,628 (99.68%). Unlinked 7,340 (address not on roll 6,196; on several parcels 1,097). |
| McKinney | Commercial Activity Details spreadsheets 2018-2022, 2024-2025, Internet Archive captures (live site blocks non-US) | 1,962 commercial permits | 1,114 (address) | 581 | Kit `document-list` collector, receipts with capture timestamps. Residential files are monthly counts only (no addresses). 2023 is PDF only (no text recognition in kit). Full McKinney still needs a US VPN for EnerGov. |

- New properties vs the v2 build (160,105): 56,915 -> about 47.1% of 461,216 (was 34.7%). Not built, published or uploaded yet.
- Files: `run/data/permits-bulk/{plano-layer,mckinney-archive,plan.json,snapshot}`; prep `run/bin/prep-bulk-plano-mckinney.py`; measure `run/bin/measure-plano-links.mjs`.
- Kit bug: `bin/permit-bulk.mjs` skips `main()` when its path contains a space (`import.meta.url` is URL-encoded, `process.argv[1]` is not). Worked around with `run/bin/permit-bulk-run.mjs`.

## v3 published (2026-12-01): elephant-xyz/atlas#245
- Princeton/Prosper re-linked with kit rules (`run/bin/prep-energov-relink.py`, plan `data/permits-bulk/plan-relink.json`): parcel, then address in city, then address county-wide. Truth sample (Princeton, printed parcel): address 7,242/7,368, county-wide 7,540/7,666. Princeton 18,742 linked, Prosper 9,621.
- Build `portals/build-pi-v3.py`: 219,781 properties (47.65%), 681,813 permits. Plano 182,761 written, McKinney 1,114.
- Roots: archive baguqeeratobstfsw3kquj2wvfru2wdxrkhrln2ejitwcf2fu3k3um5vff52q, tables baguqeeraxmpxqpoyvoz2movudf7u4lequhq7kyn53ecefbivglym62nabugq, car file bafybeihcvfqvhzmkfdhfmw6ja2nhh74hk4twwdowuwzpvkvo34gl6ychma (all pinned; `publish/scripts/pi3-publish.sh`).
- Wylie has a city layer `maps.wylietexas.gov/arcgis/rest/services/Permits/FeatureServer/0` (GIS.DBO.PermitsIssued) but it times out from non-US egress, like McKinney. data.texas.gov 82ee-gbj5 is the Collin CAD feed (already used).
