# Denton County permits: Fort Worth, Dallas and other cities' open data (research 2026-11-28)

Saved by the main session from the research agent's report. The raw files, `SHA256SUMS.txt`, `fetch-manifest.json`, `benchmark.json`, `bulk/` prototypes and `scripts/build_bulk_snapshot.py` sit next to this file.

How coverage was measured: against the full DCAD certified permit extract (`downloads/dcad-certified-json/dcad-permits-2026.jsonl`).
How permits are linked: only when DCAD's own record carries the same permit number on exactly one property. A permit that matches by address only is kept as an unlinked candidate.
Dallas's DCAD issuer code is C20.

## Fort Worth (C36): ArcGIS open data

**Source**
- ArcGIS item `d2740f4d746b4bfaa03e25de0376238b`.
- Layer `https://services5.arcgis.com/3ddLCBXe1bRt7mzj/arcgis/rest/services/CFW_Open_Data_Development_Permits_View/FeatureServer/0`: a table with no geometry, 1,000 rows per page.
- Bulk CSV: `https://hub.arcgis.com/api/download/v1/items/d2740f4d746b4bfaa03e25de0376238b/csv?redirect=false&layers=0`.
  - The download took 186 s: 440.7 MB, 1,626,136 rows.
  - Filed dates run from 2001-06-30 to 2026-11-27.
- Updated hourly in business hours. Licence: CC BY 4.0.

**Fields**
- Present:
  - permit number, type, status, status date, filed date and description;
  - address, ZIP, legal description, lot and block;
  - job value, square feet and units;
  - owner name, which is private and must not be used for identity;
  - latitude and longitude, on only 1.4% of rows.
- Missing: issue date, final date, contractor, licence and the DCAD id.
- `Unique_ID` appears to end with the city's own parcel number.

**Accela detail**
- Readable without signing in.
- Sample `PB23-14218` shows the status, the licensed professional with a city registration number, city parcel number 1417040 (not the DCAD id) and the job value.
- Accela said "Finaled" where the open data said "Pending", so the open-data status is stale.

**Coverage**
- 10,908 of 13,354 DCAD rows found (81.7%). Of the numbers in Fort Worth's own format, 98.8% were found.
- Most misses are DCAD's own gaps: 1,607 rows have no permit number, and 706 are in other cities' formats.
- No year is missing.

**Denton County subset**
- 11,384 rows link exactly by DCAD permit number.
- 48,016 more rows match a unique DCAD address. These are mostly electrical, mechanical and plumbing permits that DCAD doesn't track. Kept as candidates only.

## Dallas (C20): Socrata open data

**Datasets**

| Dataset | Dates | Rows |
|---|---|---|
| `e7gq-4sah` (daily) | issued 2018-01 to 2026-11-28 | 398,702 |
| `azf5-sdcr` | FY 2011–12 | 84,245 |
| `fs84-rv8z` | FY 2013–14 | 81,277 |
| `rzm4-tcqx` | FY 2015–16 | 87,291 |
| `w2uy-zn9f` | FY 2017–18 | 91,792 |

No licence is stated.

**Fields**
- Present: permit number, type, issue date, mapsco grid, value, area, description, land use, address and ZIP.
- Contractor is a single text string (name, address and phone) with no licence.
- Missing: status, final date and parcel id.

**Permit numbers**
- Numbers from 2020–25 carry a `_<id>-<seq>` suffix. DCAD's number is the part before `_`.
- That normalization is not lossless, so it must be recorded with its version.

**Accela detail**
- Readable without signing in.
- Sample `RES-PLM-26-005828` shows parcel `DEN-000000049724`, which is the DCAD id with a `DEN-` prefix. That allows an exact link for 2025 and later.
- In this sample DCAD filed the permit on the other half of the duplex (84783), so the two sources conflict there.

**Coverage**
- 1,051 of 1,803 DCAD rows found (58.3%).

| Period | Share found |
|---|---|
| Before Oct 2010 | none |
| 2012–2020 | 63–93% |
| 2021–2023 | 16–30% |
| 2024–2026 | 77–90% |

- 2021–23 is a real gap: the source holds about half its usual monthly volume from Feb 2021 to Apr 2024.

**Denton County subset**
- 1,122 rows link by permit number. Dedupe the 2018 rows that appear in two files.
- 1,477 more match a unique address. Kept as candidates only.

## Other cities

| City | Result |
|---|---|
| **Lewisville (C12)** | **Minable** (not custodian-only, as the catalog says). See the details below the table. |
| Plano | Only monthly totals (`dashboard.plano.gov` dataset `ac95-z5wm`). eTRAKiT requires signing in. |
| Highland Village | The ArcGIS dashboard (2019) points to an internal Cityworks server. Online permits require signing in. |
| Trophy Club | Returns 403. No EnerGov tenant found. |
| Northlake | The OpenGov search is behind a Cloudflare human check. Not bypassed, so not minable. |
| Argyle | iWorQ returns 403. |
| Roanoke | No portal or data found. |

**Lewisville in detail**
- Source: `https://metrics.cityoflewisville.com/departments/building-services` links published Google Sheets CSVs, updated daily.
- "All permits" covers a rolling 365 days: 5,528 rows with number, type, description, class, created and issued dates, and latitude/longitude.
- There are also tabs by fiscal year, new residential, commercial and solar. The solar tab covers 2015 onward (1,469 rows).
- Missing: address, status, value, contractor and parcel.
- 2026 DCAD permits match by number for 1,033 of 1,086 (95%).
- One issued date is in the future (2026-12-05); quarantine it.
- Plan: snapshot the sheets daily and link by DCAD permit number. Older years stay custodian-only. The city's permit-reports page returns 403.

**Extra sources found**
- **Denton County (unincorporated):** `https://gis.dentoncounty.gov/arcgis/rest/services/DEV_Permits/MapServer/0` holds 56,500 development permits from 2005 to 2023-06-09. They carry the DCAD `prop_id`, which allows an exact link. This fills the years before the county's Civic Access portal starts (2023-06). Not downloaded yet.
- Collin CAD permits (data.texas.gov `82ee-gbj5`) cover Collin County only.

## Capability matrix

| Source | Years | Status | Issue date | Final date | Contractor / licence | Link to DCAD |
|---|---|---|---|---|---|---|
| Fort Worth ArcGIS | 2001–2026 | stale | not available (filed date only) | not available | none / none | by DCAD permit number (98.8%) |
| Fort Worth Accela | live | yes | yes | inspections | yes / city registration | city parcel only |
| Dallas Socrata | Oct 2010–2026, thin 2021–23 | not available | yes | not available | name only / none | by DCAD permit number |
| Dallas Accela | 2025 onward | yes | yes | not checked | not checked | `DEN-` + DCAD id (one conflict seen) |
| Lewisville sheets | rolling year; solar from 2015 | not available | yes | not available | none | by DCAD permit number (95%) |
| Denton County DEV_Permits | 2005–2023-06 | yes | approval date | not available | applicant only | DCAD `prop_id` |

## Throughput

**Bulk downloads**
- All are far under an hour: Fort Worth about 3 min, Dallas about 7 min, Lewisville about 20 s.

**Accela per-record detail**
- Not benchmarked yet. Rough estimates at the kit default of 2 concurrent requests:
  - Fort Worth linked set: 3–5 h.
  - Fort Worth with address candidates: about 1 day.
  - Dallas 2025+: under 1 h.
- Measure before running.
