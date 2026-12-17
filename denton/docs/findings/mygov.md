# Denton County (48121): MyGov family permit portals, discovery and benchmark (2026-11-28)

The main session saved this from the research agent's report. Next to this file:
- `benchmark.json`
- `mygov_client.py`, `probe_coverage.py`, `harvest_mygov.py` (design plus bounded probe mode)
- `probe_reports.py` and `xlsx_read.py`
- `dcad-permits-mygov-issuers.jsonl`
- `samples/` (one public Little Elm report, used as a fixture)
- `out/`

All probes ran anonymously at concurrency 1, with at least 1.1 s between requests and about 2.0–2.1 s per request. About 1,200 requests produced no errors.

## Jurisdictions

| Jurisdiction | Code | DCAD permits | DCAD properties | Portal |
|---|---|---|---|---|
| Little Elm | C13 | 27,168 | 19,938 | public.mygov.us/little_elm_tx |
| Pilot Point | C14 | 3,506 | 5,266 | public.mygov.us/pilotpoint_tx → MGO Connect 497 (login) |
| Celina | C49 | 4,414 | 5,546 | public.mygov.us/celina_tx → MGO Connect 544 (login, 2026 on) |
| Double Oak | C30 | 965 | 1,130 | public.mygov.us/double_oak_tx |
| Grapevine | C39 | 0 | 3 (no situs) | OpenGov (anonymous search returns 403) |
| Westlake | C44 | 1 (a Prosper parcel DCAD miscoded) | 36 | public.mygov.us/westlake_tx |

## How MyGov works

**Lookup steps**
1. `GET /<slug>/lookup` sets the session cookie (PHPSESSID). The `/oac/home/*` calls are scoped to the tenant by that session.
2. `POST /<slug>/getLookupResults address_search=<text>` does a substring search on address (more than 2 characters). It returns at most 100 matches. Anonymous users can't search by permit number or date.
3. `POST /oac/home/getLocationModuleProjects` with `location_id` and `module=pi` lists the location's permits. Each has an id, `code_id` (YY-NNNNNN), type, status, description, and started, completed and archived dates.
4. `POST /oac/home/getModuleProjectDetails` returns audit steps (documents, payments and inspections, with completion dates and staff) and documents. It gives no contractor, valuation or parcel id.

**Reports**
- `GET /<slug>/templates?module=reports` lists them.
- `GET /<slug>/downloadReport?moduleName=pi&id=<n>` downloads one as a static xlsx or pdf, regenerated on a schedule.
- Only Little Elm and Westlake publish permit reports.

**Enumeration**
- Search every DCAD street name with the suffix stripped.
- Split streets that hit the 100-result cap by house-number prefix.

**Dates**
- An archived `date_created=0000-00-00` is `invalid_quarantined`.
- The issue date appears only in the report or in the "Print Permit" audit step.
- Never synthesize a date.

## Little Elm (C13): harvest

**Coverage**
- 2006-06 to now. All 64 DCAD samples were located.
- Permit numbers matched for 50 of 53 comparable samples. DCAD's `N1F-15-02404` equals the portal's `15-002404`.

**Report 15**
- Titled "within one month", it actually covers issued dates 2026-01-03 to 2026-10-30: 2,167 rows, generated 11/01/2026.
- Its Property ID equals the DCAD pID. Of 364 permits whose number matches a DCAD permit, 345 have the same pID.
- It adds valuation, fees, square feet, and contractor names with their roles.

**Linkage**
- Current year: by pID from the report.
- History: by exact situs address. The probe linked 84%. The rest are outside the city limits or not in the DCAD roll, and stay unlinked with a reason.

**Contractors**
- Names and roles only, with no licence. Keep them as source-name attribution and leave email and phone out of matching.

**Estimate**
- At concurrency 2: about 13–15 h. A list-only pass takes about 6 h.

## Celina (C49): harvest the 2017-10 to 2025-11 history

**Coverage**
- 31 of 35 samples were located, and 18 of 35 matched by number (`BLDSF-17-2544` equals `17-002544`).
- 2012–2016 is not in MyGov.
- From 2026 on, permits are in MGO Connect, which requires a login.

**Linkage**
- Exact address only. Mailing addresses say Aubrey or Prosper, so match on house number, street and suffix, not city.
- Collin County addresses are marked `non_denton_address`.

**Estimate**
- About 2.8 h at concurrency 2.

## Double Oak (C30): harvest 2022-08 onward

**Coverage**
- MyGov went live about 2026-05. Imported records carry "IMD:<DCAD number>" in the description.
- 2006–2021 is a gap.

**Linkage**
- By exact address: 96% in the probe.

**Estimate**
- About 0.9 h at concurrency 2.

## Pilot Point (C14): blocked
- The MyGov tenant has no Permits module: 0 permits across 60 samples.
- MGO Connect 497 requires a login.
- The only route is a records request, which has not been sent.

## Grapevine (C39): nothing to harvest
- 3 parcels and no DCAD permits.

## Westlake (C44): negligible
- 36 parcels. Lookup goes back to 2007, and the city publishes reports.
- Harvest takes under 0.1 h.

## Total
- About 17 h at concurrency 2, under the 48 h gate.
- All tenants share the **public.mygov.us** host, so keep at most 2 requests in flight across the whole host.

## Capability matrix

| Jurisdiction | Source | Period | Bulk | Parcel id | Valuation | Contractor | Licence | Link |
|---|---|---|---|---|---|---|---|---|
| Little Elm | lookup | 2006-06 → now | no | unavailable | unavailable | unavailable | unavailable | exact address |
| Little Elm | report 15 | 2026 YTD | xlsx | = pID | present | name and role | unavailable | pID |
| Celina | lookup | 2017-10 → 2025-11 | no | unavailable | unavailable | unavailable | unavailable | exact address |
| Celina | MGO Connect | 2025-12 → now | login | — | — | — | — | — |
| Double Oak | lookup | 2022-08 → now | no | unavailable | unavailable | unavailable | unavailable | exact address |
| Double Oak | legacy | 2006 → 2022-07 | — | gap | — | — | — | — |
| Pilot Point | MyGov / MGO Connect | — | — | no permits / login | — | — | — | — |
| Westlake | lookup + reports | 2007 → now | static reports | unavailable | unknown | unknown | unavailable | exact address |

On lookups, a missing contractor or licence counts as `unavailable`, not `confirmed_empty`.

## Harvester design (`harvest_mygov.py`)

**Adapter**
- Adapter `mygov`, configured with `{slug, city_unit_code, coverage_start, coverage_end}`.
- One session per tenant. Journaled steps use deterministic keys and skip work already done.

**Steps**
1. Index: street search, splitting by house-number prefix to depth 2 at most.
2. Projects.
3. Details: save the raw JSON and its sha256.
4. Exact DCAD situs link. Otherwise the permit is unlinked with reason `no_dcad_match`, `ambiguous_dcad_match` or `non_denton_address`.
5. Write a bulk snapshot to `<bulkDir>/<jurisdiction>/linked-permits.jsonl` and `summary.json`.

**Little Elm**
- Join report 15 by exact `code_id` for the current year.
