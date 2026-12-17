# City of Denton (C05): eTRAKiT history harvest, 2007-01 → 2016-07 plus 2018-08..10 (2026-11-29)

The main session saved this from the harvest agent's report. Portal: https://dntn.csqrcloud.com/community-etrakit/Search/permit.aspx, accessed anonymously.

## Permit list
- The list is complete: 83,013 distinct permit numbers, with 0 errors.
- 2,316 are already in `snapshots/city-of-denton-history` or the CKAN yearly rows, matched by exact PERMIT_NO, and are left out.
- **Series:** mainly `YYMM-NNNN` (about 600–1,000 a month), plus `MISC10xx` (2010).
- **Formats DCAD has that eTRAKiT lacks:** FO15-, 12-1000xxxx, BCOM-, COM16-.
- **Paging:** each search returns at most 50 rows, sorted ascending by number. The harvester pages with `AT LEAST <last number>` plus the CSV export. This was checked against BEGINS WITH windows for 2007-01: 606 = 606.
- **List columns:** number, address, SITE_APN, owner, type, contractor and record id. The list has no dates.

## Detail pages (anonymous)
- **Fields:** type, subtype, description, notes and status; applied, approved, issued, finaled and expiration dates; address, subdivision, block and lot; Assessor PIN (the same as SITE_APN); contact names by role.
- **Not shown:** valuation and licence.
- **Fetch order:**
  1. DCAD-number permits: 10,647
  2. 2018-08..10: 1,204
  3. Other 2007–2016-07 permits: 65,149
  4. Complaint and code-compliance types: 3,697
- **Run:** concurrency 2, raised to 3 at 1:01 PM PT on 2026-11-29. The estimated finish is Mon 2026-11-30 about 4:30 AM PT. A snapshot rebuild is scheduled for 05:00.

## Linking rule DEN-ETRAKIT-APN v1
- The APN is used as the DCAD pID only when it is plain digits and the pID is in `runs/full-2026-11/group`.
- When DCAD C05 has the same permit number, DCAD's pID must agree.
- On the overlap, 9,771 agree and 383 differ (96.2%).

Snapshot built at 1:00 PM PT:

| Result | Permits |
|---|---|
| Linked total | 61,031 (9,229 of them also agree with DCAD's permit number) |
| Address-only candidates | 6,092 |
| Unlinked | 13,574 |

Unlinked reasons:
- blank APN: 10,044
- pID not in the group: 6,871
- TEMP: 1,211
- unsupported `<pid>T<n>` format: 775
- differs from DCAD's pID: 751
- leading zero: 14

## Dates
- Dates come only from detail pages.
- A permit whose detail page hasn't been fetched has date and status `unknown`.
- No date is ever derived from the permit number.

## Files
- `harvest_denton.py`, `build_snapshot_denton.py` and `lib/etrakit_lib.py` (an adapted copy)
- `work/run.log`, `work/detail-plan.json` and `work/pilot_report.json`
- **Snapshot:** `snapshots/city-of-denton-etrakit/`
- **Resume:** rerun `python3 -I harvest_denton.py run --concurrency 3`. Finished pages are skipped.
