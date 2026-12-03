# City of Denton permit history: discovery and benchmark (2026-11-28, ~8:50–9:30 AM PT)

Saved by the main session from the research agent's report. Next to this file:
- `benchmark.json`, `coverage-analysis.json`, `source-files-profile.json`
- `tools/` (`dl.py`, `rdr.py`, `profile.py`, `analyze.py`, `etk.py`)
- `raw/`: 551 files, 61.7 MB, with `raw/manifest.jsonl` recording URL, fetch time, bytes and SHA-256 for each

## Summary
- No public bulk city file exists before 2016-08.
- The monthly XLSX reports add 26,124 new permits for 2016-08 → 2019-12, plus about 880 for 2020–26.
- For 2007 → 2016-07, only DCAD's copy has the data in bulk.
- eTRAKiT holds permits back to 1999 anonymously, but only through search, capped at 50 rows per search.

## Sources (CKAN: 40 packages, 4 are permit-related; none for certificates of occupancy or contractor registrations)

| Source | Period | Rows | New vs the yearly CSVs |
|---|---|---|---|
| `building-safety-yearly-permits` (already ingested) | 2020-01-02 → 2026-11-26 | 67,577 | 35 (the 2026 file grew from 10,225 to 10,260 rows) |
| `building-inspections-monthly-permit-report` (121 XLSX/XLS files + 1 PDF) | 2016-08 → 2026-10 | 91,296 | 25,886 |
| `building-inspections-weekly-permit-report` (421 files) | 2016-10-30 → 2026-11-20, with gaps | 72,411 | 23,551 (238 not in the monthly files either) |
| Building Safety Release Log Archive | inspections 2021-01-04 → 2026-11-25 | 37,030 events, 16,585 permits | 1,243 |

**Columns.** The monthly, weekly and yearly files share the same 13 columns: issued date, category, subtype, status, PERMIT_NO, SITE_ADDR, SITE_APN, PERMIT_NAME/DESCRIPTION, OWNER_NAME, CONTRACTOR_NAME, JOB_VALUE, FEES_CHARGED, FEES_PAID.
- There is no license, and no application, final or completion date.
- Contractor name is filled on about 90% of rows.

**Data quirks.**
- 2016-08 exists only as a 46-page PDF: 720 permits, with 719 numbers and dates parsed.
- CKAN file names mislead. For example, `2016_08_all_permits_issued.xlsx` holds 2026-08 data, so identify each period by the resource name or the file content.

**Gaps.**
- 2018-09-10 to 2018-09-30 is missing from both the monthly and the weekly files.
- The yearly CSVs miss about 334 permits from 2021 and about 468 from 2022 that the monthly files have.

**Deduplication.** Dedupe by exact PERMIT_NO with whitespace stripped. 322 numbers repeat across the monthly files.

**New permits by year:** 2016: 2,665 · 2017: 7,084 · 2018: 7,401 · 2019: 8,094 · 2020–26: 880.

## Coverage vs DCAD C05
DCAD C05 has 41,761 rows: 37,517 distinct non-blank numbers and 3,589 blank ones (1,190 in 2021, 2,215 in 2022).

| DCAD issue year | Found in city sources | Only in DCAD |
|---|---|---|
| 2006–2015 | ≈0% | 9,624 |
| 2016 | 35% (Jan–Jul 1%; Aug–Dec 95–97%) | 1,143 |
| 2017 | 97% | 55 |
| 2018 | 90% (September 25%) | 218 |
| 2019 | 95% | 137 |
| 2020 | 98% | 59 |
| 2021 | 99% | 37 |
| 2022 | 93% | 113 |
| 2023 | 97% | 71 |
| 2024 | 99% | 38 |
| 2025 | 99% | 25 |
| 2026 | 99% | 16 |

**DCAD is a subset.** DCAD holds only about 25–35% of the city's permits in any year.

**Parcel ids.** On exact number matches, the city's SITE_APN equals the DCAD pID 22,535 times once a leading "R" is removed. The rest:
- 1,917 are TEMP… values;
- 1,294 differ;
- 173 are blank.

City APNs are "R" plus digits for 2016–2021 and digits only from 2021 on. Stripping the "R" needs a one-to-one rule that is proven and recorded first. TEMP and differing values stay unlinked.

**Composite numbers.** Some DCAD-only values, such as "2408-0623, 2408-0624", are counted separately and not linked.

## Capability matrix by period

| Period | Source | What it has |
|---|---|---|
| ≤1998 | nothing found | — |
| 1999 → 2016-07 | eTRAKiT search only (expected count unknown) | 1999 rows: number, address, type |
| 2007 → 2016-07 | DCAD copy, in bulk | number, type, issue date, pID, value, builder/issuedTo; no license; completion mostly null |
| 2016-08 | PDF | number and issue date only, so far |
| 2016-09 → 2026 | XLSX/CSV | all 13 columns |

For the 2016-09 → 2026 files:
- Status is a snapshot from report time, so it counts as `stale`.
- Final and completion dates are `unavailable`. The release log has inspection completions from 2021 on.
- A blank contractor counts as `unknown`, not `confirmed_empty`.
- With no license number anywhere, contractors are kept as the source's name only.

## eTRAKiT (reachability only)
- **URL:** https://dntn.csqrcloud.com/community-etrakit/Search/permit.aspx (dentonpermits.com redirects here).
- **Access:** anonymous public search works, 1.4–8.2 s per search. The reCAPTCHA script loads, but no challenge was shown.
- **Cap:** at most 50 rows per search.
- **Search fields:** permit number, address, SITE_APN, owner, type, contractor.
- **History:** older permits are there. Numbers from 2008, 2006, 2004 and 1999 returned rows; 1995 and 1990 returned none.

## Recommendation
1. Ingest the monthly XLSX files for 2016-08 → 2019-12, plus the ~800 permits from 2021–22 that the yearly CSVs miss, as a bulk snapshot. Dedupe by PERMIT_NO; the yearly CSVs take precedence from 2020 on.
2. Parse the 2016-08 PDF fully, or look those permits up in eTRAKiT.
3. Fill 2018-09-10..30 and 1999 → 2016-07 from eTRAKiT within the 50-row cap. Otherwise keep DCAD C05 as the secondary copy from 2007 on.

## Benchmark
- **Downloads:** ~20 min for 551 files, one at a time with a 0.5 s pause (~1.7 s each). Parsing took 12 s.
- **Client:** Python's HTTP client got Cloudflare 403s on the download redirects; curl worked.
