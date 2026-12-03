# Denton County (48121): public sources for permit gaps (2026-11-29)

The main session saved this from the gap-source agent's report. Both builds finished by about 12:20 PM PT.

| Gap | Found? | Source | Period | Rows | Linked |
|---|---|---|---|---|---|
| Corinth C04, before 2025-03 | Partly, small | Old eTRAKiT, https://trakit.cityofcorinth.com/etrakit/Search/permit.aspx (link found via Wayback) | applied 2015-12 → 2025-04; 39 rows have an issue date | 688 | 0 linked, 414 address candidates, 274 unlinked |
| Prosper C48, before 2023 | No for 2002–2022; small yes for 2023-01 → 05 | The old TRAKiT system's last four issue reports, as PDFs (Archive Center module 54, ADID 404/406/407/411) | issued 2023-01-04 → 2023-05-25 | 88 | 18 linked by exact D<pID> |
| Double Oak C30, 2006 → 2022-07 | No | — | — | — | — |
| Celina C49, 2012 → 2017-09 | No (DCAD has only about 60 rows here anyway) | — | — | — | — |
| Pilot Point C14, all years | No | — | — | — | — |

## Corinth
- **What anonymous users see:** only about 688 leftover records, mostly applications that were never issued. Every search mode returns the same set.
- **DCAD check:** none of 16 DCAD sample numbers (2007–2024) was found, and detail pages show empty tabs anonymously.
- **Fields:** number, application date, issued date, address and record id. There is no parcel id, so nothing is linked.
- **Candidates:** 414 rows each match exactly one DCAD C04 address. They are candidates only.
- **Unlinked (274):** 167 have no address, 25 are address ranges, 80 match no DCAD address, and 2 match one outside C04.
- **Other places checked, with no permit-level rows:**
  - The city's file attachments moved, and the new site returns 404.
  - The quarterly reports are counts only.
  - ArcGIS has no permit layer.

## Prosper
- **Old portal:** `etrakit.prospertx.gov` is offline. Wayback has only about 63 of its pages, too few to harvest.
- **Development reports:** the 2020–2022 monthly reports give counts and a list of commercial projects with no permit numbers.
- **ArcGIS:** the Prosper org has no permit layer.
- **The 88 report permits:**
  - 18 link to DCAD exactly.
  - 34 are on Collin County parcels.
  - 34 have an address that couldn't be separated from the owner in the PDF text.
  - 2 match no DCAD address.
- **Report totals:** each report's printed total matched the parsed count (49, 22, 11, 6).
- **Conflicts:** 12 numbers are also in DCAD C48, and 9 of those have a different issue date. They are recorded as `conflicting` and not merged; 4 of them are among the linked rows.

## Double Oak
- **iWorQ portal:** the town's `doubleoak.portal.iworq.net` is dead, and its search sat behind reCAPTCHA, which was not touched.
- **Wayback:** it has only page 1 of that portal, from 2024, which MyGov already covers.
- **Town site:** it moved, and the old packet links return 404.
- **Agenda packets and Friday updates:** the ones sampled have no permit lists. Not every packet back to 2020 was swept.

## Celina
- **City site:** `celina-tx.gov` sits behind a Cloudflare challenge, which was not attempted.
- **Monthly reports:** a Wayback copy of the reports page lists only 2021 → 2024-05, which MyGov already covers.
- **PUC Texas docket 49225:** its Light Farms permit logs are for Collin County, so they are out of scope.
- **ArcGIS:** the city org has no permit layer. A UT Dallas student layer (63 rows, from an aggregator) isn't an official source.

## Pilot Point
- **Town site:** `pilotpointtx.gov` returns 403 to anonymous requests. No attempt was made to get around it.
- **MyGov / MGO Connect:** MyGov has no permits module, and MGO Connect needs a login.
- **Denton County ArcGIS:** it has only zoning layers for Pilot Point. Its `Permit_Points` layer holds 46 current unincorporated-county records.
- **Other servers:** the county GIS server has county layers only. TDLR's records are accessibility project registrations, not city permits.

## Method
- All access was anonymous: one request at a time per host, at least 1.2 s apart.
- No logins, no CAPTCHAs, no emails and no records requests.

## Files (under `permit-portals/`)
- **Shared code:** `gap-sources/gap_lib.py`
- **Corinth:**
  - `gap-sources/corinth/harvest_list.py` and `build_snapshot.py`
  - `raw/lists/*.csv` and `raw/manifest.jsonl`
  - `etrakit_lib.py` (a copy) and `probes/`
- **Prosper:** `gap-sources/prosper/build_snapshot.py`, `raw/archive/ADID_*.pdf` and `raw/manifest.jsonl`.
  - `--download` fetches the PDFs.
  - The build needs `snapshots/.venv/bin/python3` for pypdf.
- **Snapshots:** `snapshots/corinth-etrakit-legacy/` and `snapshots/prosper-trakit-issue-reports/`. Each holds:
  - `linked-permits.jsonl`
  - `candidates.jsonl`
  - `unlinked-permits.jsonl`
  - `summary.json`
- **Unused:** `gap-sources/celina/raw/puc/` holds the four Light Farms PDFs, which are out of scope.
