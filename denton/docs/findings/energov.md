# Tyler EnerGov Civic Access: Denton County TX (48121), discovery and benchmark (2026-11-28)

Saved by the main session from the research agent's report. The probes are `energov_probe.py`, `energov_bench.py` and `energov_window_harvest.py`, and the captured search body is `search-template.json`. The benchmarks are `bench-<jur>.json` and `benchmark.json`.

Test run: about 780 anonymous requests, one at a time per host, at least 1.2 s apart. There were 0 errors, 0 429s and no bot challenges. Plain HTTP with a browser User-Agent works; no headless browser is needed.

## Summary

| Jurisdiction (DCAD) | Coverage | Link to DCAD | Contractor / license | Est. hours (1 at a time) |
|---|---|---|---|---|
| Denton Co. unincorporated (G01MP/HD/TD) | Civic Access 2023-05 → now (12,472 cases); history in the GIS layers below | `MainParcel` = pID (9/10; one conflicting) | login only / none | 5.6 |
| Corinth (C04) | 2025-03-27 → now (2,360); **DCAD-only for 1994 → 2025-03** | `MainParcel` = pID | login only / none | 1.0 |
| Prosper (C48) | 2023 → now (30,560, about 5,300 in Denton County); **DCAD-only for 2002 → 2022** | `D<pID>` (`C…` = Collin County) | contractor roles public; town codes like `(EC-…)` are not state licenses | 6.5 |
| Southlake (C37, 273) | 1994 → now (144,257); 37 of 45 DCAD samples found | address only (city block/lot code) | roles public / none | about 2.5 |
| Coppell (C21, 455) | 2002 → now (85,908); 33 of 45 DCAD samples found | pID in `MainParcel` since about 2012; address only before | "Contractor" plus company / none | 2.0 |

Run the tylerhost.net portals one at a time (Denton Co., Corinth, Prosper: about 13 h). Southlake and Coppell are self-hosted and can run alongside them, so the whole job takes about 13 h of wall-clock time.

## API (all tenants)

**Tenant setup**
- `GET api/tenants/gettenantslist` returns the tenant.
- Send these headers on every request: `tenantId: 1`, `tenantName`, `Tyler-TenantUrl`, `Tyler-Tenant-Culture: en-US`.

**Search: `POST api/energov/search/search`**
- Send the full template body; a partial body returns HTTP 500.
- Exact permit number: `SearchModule=1`, `FilterModule=2`, `Keyword`, `ExactMatch=true`.
- List by date window: `SearchModule=2`, `FilterModule=1`, `PermitCriteria.ApplyDateFrom/To`.
- Set PageNumber and PageSize both at the top level and inside `PermitCriteria`. Page size goes up to 1000 (use 500 on Prosper).
- Paging past 10,000 hits fails, so keep each window under 10k results.
- Sort on `IssueDate`; `SortBy=ApplyDate` returns 500.
- Use ApplyDate windows to enumerate. The ApplyDate total matches the unfiltered total, while IssueDate drops 10–15% of cases.

**List row fields**
- `CaseId` (a GUID; use it as the key), `CaseNumber`, `CaseType`, `CaseWorkclass` and `CaseStatus`.
- Apply, Issue, Expire, Final and Complete dates.
- Address and `MainParcel`.

**Detail: `POST api/energov/permits/permitdetail {EntityId: CaseId, ModuleId: 1}`**
- Returns number, type, work class, status, dates, `Description`, address, `MainParcelNumber`, `Value` and `SquareFeet`.
- Detail dates are UTC (`Z`). Convert them to America/Chicago dates.

**Contacts: `POST api/energov/entity/contacts/search/search`**
- Returns role (`ContactTypeName`), company (`GlobalEntityName`) and person names. There is no license field.
- On login-locked tenants it returns `Success:false`.

**Inspections: `POST api/energov/entity/inspections/search/search`**

None of the tenants offers an open-data export.

## Denton County history (outside EnerGov), all public ArcGIS layers on `gis.dentoncounty.gov`

| Layer | Contents |
|---|---|
| `PlanningandZoning_GCE/MapServer/0` "Development Permits (1/05-7/23)" | 56,500 rows. `DateApprov` runs 1953 → 2023-06-09: 8,016 rows from 1990–2003, then 1,300–3,500 a year. Fields: `PermitID`, `PermitType`, `DateReceiv`, `DateApprov`, `ApplicantN`, `PropertySi` (situs) and `prop_id`, which equals the DCAD pID on 47,600 rows. 1000-row pages, about 1.7 s each. DCAD G01MP numbers match 21 of 24 once `YYYY-NNNN` is rewritten as `YYYYNNNN`. |
| `OSSF_GC/MapServer/0` | Septic: 10,948 rows. G01HD numbers found 5 of 6. Most dates are null. |
| `PlanningandZoning_GCE/MapServer/13` | Culverts: 1,212 rows. |

These layers need a browser User-Agent; Python urllib's default gets a 403.

**G01TD** (7,114 DCAD rows, RESML, numbers like `2014-65816`) is not found in any county source, so DCAD is the only copy.

## Linking and evidence rules
- **Denton Co. and Corinth:** all rows are in Denton County.
- **Prosper:** keep only `^D\d+$`, then drop the `D`.
- **Coppell:** keep only `^\d{1,7}$`.
- **Southlake and parcel-less rows:** match by exact normalized address against DCAD situs. This only selects candidates; ambiguous rows stay unlinked.
- **Disagreements with DCAD:** a different parcel or a different issue date (e.g. Coppell CB-13-3952) is recorded as `conflicting`, never merged.
- **Login-locked contacts and inspections** (Denton Co., Corinth) are `unavailable`, not empty.
- **Prosper `Value=0`:** unknown.
- **Contractors** come only from contractor-role contact rows. No license is written. Prosper's town codes are kept as raw text.

## Harvester design (vendor module `tyler-civic-access`, bulk-snapshot mode)
1. **Check the tenant.** Compare the tenant name with the expected one and fail closed if it differs.
2. **Enumerate.** Use monthly ApplyDate windows, halving any window over 5,000 hits. Fail closed if a total drifts, if unique CaseIds don't equal the total, or if one CaseId shows two numbers. Keep raw pages plus `state.json` so the run can resume.
3. **Filter to Denton County before any detail call**, using the linking rules above.
4. **Fetch details per CaseId:** detail, then contacts (paged) and inspections where the tenant makes them public. Check that the detail's number matches the list's. Write `raw/`, `extracted/` and `status/` files and skip existing ones.
5. **Normalize.** Keep every date as its own field and never invent one.
6. **Link and write** `<bulkDir>/<jurisdiction>/linked-permits.jsonl` and `summary.json`.
7. **Pace it.** Concurrency 1 per host with at least 1.2 s between requests. Allow 2 only on the self-hosted tenants, and only while errors stay at 0.
