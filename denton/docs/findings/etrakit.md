# Denton County (48121): CentralSquare eTRAKiT discovery and benchmark (2026-11-28)

The main session saved this from the research agent's report. The probes are in `probes/` (`etrakit_client.py`, `probe_coverage.py`, `probe_history.py`, `benchmark.py`, `harvest_probe.py`), raw evidence is in `captures/`, and timings are in `benchmark.json`.

Method: about 600 anonymous requests, one at a time per host with at least 1.2 s between them. No errors and no 429s.

## Summary

| | Flower Mound (C07) | Frisco (C32, Denton part) | The Colony (C03) | Denton city before 2020 |
|---|---|---|---|---|
| Reachable | yes | yes | yes; an F5 bot check appears at times | **no** (the portal is gone) |
| Coverage | ~1998/2000–2026; 13 + 1 of 18 DCAD samples | 1995–2026; **18 of 18** | 2002-08–2026; 17 of 18 | none |
| List route | one day per search (APPLIED/ISSUED) + CSV export, capped at 100 rows | permit-number prefix + CSV, capped at 1000 rows | prefix + CSV, capped at 300 rows | none |
| Link to DCAD | **exact**: `R<pID>` (12 of 13) | exact `D<pID>` for 8 of 18; the rest carry `ADD<n>` (address only) | address only | n/a |
| Contractor / licence | unavailable | name in the list; role-typed contacts in the detail; **no licence** | unavailable | n/a |
| Hours at concurrency 1 / 2 | ~19 / 10 h for a DCAD-sized 29,329; **88 / 44 h** for the full ~200k (unverified) | ~41 / 21 h | ~1.7 h, list only | n/a |

## How the portals work
- **Page.** `Search/permit.aspx` is an ASP.NET WebForms page with a Telerik RadGrid. There is no JSON API.
- **Search.** A full POST with the hidden state plus `ddSearchBy`, `ddSearchOper` and `txtSearchString`. The search fields must be resent on every postback.
- **Silent result caps.** Flower Mound 100, Frisco 1000, The Colony 300. A search window is finished only when it returns fewer rows than the cap.
- **CSV export.** The `btnExportToExcel` postback returns the whole capped result set as CSV in one request. Trap: after a search that finds nothing, the export returns the *previous* result set, so export only when the grid has rows.
- **Detail page.** `GET Search/permit.aspx?activityNo=<PERMIT_NO>`.

## Flower Mound
- **Day windows.** The applied-date window returned 8–49 rows on sampled weekdays. Add an ISSUED-date pass and an `APPLIED EQUALS 12/30/1899` pass to catch records whose dates are blank or a placeholder.
- **History.** Nothing for 1994–96, one record for 1998, about 15–45 a day from 2000 on.
- **Normalisation.** Turn `UMB-13-01284` into `UMB13-01284`, and split `&` numbers (`SH20-03949&50` is two permits).
- **Bad dates.** Quarantine placeholder and impossible dates (e.g. `FP16-*` permits with 1992 issue dates).
- **Detail fields.** Type, subtype, short description, status, the applied/approved/issued/finaled/expiration dates, address, Parcel ID, subdivision, block, lot and lot size. Anonymous users can't see the contacts, fees, inspections or reviews tabs.
- **Parcel link.** Parcel ID `R<pID>` links exactly once leading zeros are removed.
- **Benchmark.** About 1.45 s per request including the gap. List pass ~7.3 h at concurrency 1. Detail for the whole portal would exceed 48 h, so **ask the user before running it**.

## Frisco
- **Prefix windows.** Search by permit-number prefix (`B24-048`, `ROOF25-003` …) and export the CSV, up to 1000 rows at a time. Results come back in ascending order. Find the series prefixes with 1–2 letter BEGINS WITH probes. The list includes the contractor name.
- **History.** Starts at `B95-0001`; the latest is `B26-04xxx`.
- **Detail fields.** Five dates, type, subtype, status, notes, parent/child records, APN, role-typed contacts, fees, inspections and reviews. No valuation and no licence. A page is about 200 KB, 2.1 s median.
- **Parcel link.** `D<pID>` links exactly for property types PARCEL and blank. Records on `ADD<n>` stay valid but unlinked.
- **Denton County scope.**
  1. Enumerate the full list.
  2. Choose which details to fetch by exact normalised address against the DCAD C32 situs addresses. This only selects candidates and is never the link.
  3. Fetch those details.
  4. Link only on `D<pID>`.
- **Estimate.** ~41 h at concurrency 1, ~21 h at 2.

## The Colony
- **F5 front end.** It once served a JavaScript bot check to a whole session. The harvester must detect it, back off and start a fresh session, and must never run the challenge script.
- **Prefix windows.** `YYMM-0x`, because a whole month is about 280–300 permits against the 300 cap. Number series: `B0208`–`B0507`, `E04`, `S03`, `MISC02`, then `YYMM-NNNN` from `0510`.
- **Fields.** Anonymous users get the list only (number, address, record id). The detail panel is empty. Never derive dates from the number.
- **Value.** Adds little beyond DCAD.

## Denton city before 2020
- `dntn-trk.aspgov.com` no longer resolves (it was live 2021-08 to 2023-06). `etrakit.cityofdenton.com` times out.
- What's left: the CKAN monthly XLSX files (see `../denton-city-history/`), a records request (not sent) and DCAD C05 as the reference.

## Harvester design (vendor module `centralsquare-etrakit`)
1. **Session.** One session per host with browser headers. A bot check is RETRYABLE: back off, then start a fresh session.
2. **Window planner.** Flower Mound by day; Frisco and The Colony by prefix, adding a digit while the result equals the cap. Coverage is the union of finished windows.
3. **List step.** One search plus a CSV export per window, saved to `permit-lists/<window>.csv` with its SHA-256.
4. **Detail step.** `GET ?activityNo=`, keeping the raw SHA-256. Parse labelled fields only. Quarantine bad dates and keep the raw value.
5. **Linking.** Exact `R<pID>` or `D<pID>` only; everything else is valid-unlinked. Write the result to the kit's bulk snapshot `<jurisdiction>/linked-permits.jsonl` with `summary.json`.
6. **Contractor.** Keep the name and role as attribution only. Drop the owner's and applicant's personal data.
7. **Throughput.** Concurrency 1, raised to 2 after a clean pilot. At least 1.2 s between requests.
