# Dallas 2018+ permit re-link: wave 7 dry run

Generated 2026-11-30T17:22:00Z by `scripts/dallas_rematch.py match`. Dry run: nothing built, hashed or uploaded.

Input `work/wave6/linked.parquet`; output `work/wave7dry-dallas-rematch/linked.parquet` (same columns and rows; only City of Dallas rows that were `no_situs_match` or `ambiguous_situs` can change, getting `acct` and a new `link_basis`).

## Recovered by method

| link_basis | permits | addresses | properties | properties with no wave-5 permit |
|---|---:|---:|---:|---:|
| address_point_unique | 27,177 | 8,255 | 6,029 | 3,278 |
| street_alias_unique | 2,826 | 784 | 784 | 707 |
| unit_normalized_unique | 24 | 5 | 15 | 14 |
| **total** | **30,027** | **9,044** | **6,810** | **3,986** |

"Properties with no wave-5 permit" = recovered accounts absent from `parcel_identifier` in `out/wave5/dallas-property_improvement-tables/property/*.parquet`.

Distinct DCAD accounts linked by any City of Dallas permit row (published or new): wave 6 115,746 → dry run 119,793.

Unlinked Dallas permits (dup is null) before → after:

| reason | wave 6 | dry run |
|---|---:|---:|
| ambiguous_situs | 20,470 | 20,446 |
| no_address | 416 | 416 |
| no_situs_match | 56,915 | 26,912 |

## Address-point method details

- Distinct unmatched addresses sent to the City of Dallas address-point locator: 17,819; located at all 16,473; score-100 PointAddress 16,432; house number and street agree 16,403.
- Of those points: inside exactly one tax parcel 14,934, none 1,464, several (stacked parcels) 5; single parcel but account not in DCAD Dallas situs (e.g. Collin/Denton-county Dallas) 6,004.
- Address-point links whose DCAD situs is on the same street as the permit: 5,139 of 8,255; the rest are secondary addresses (corner lots, shopping centres, campuses) whose city address point sits in a parcel DCAD lists under another frontage.
- Addresses where the alias key matched several DCAD accounts (left unlinked): 29; ambiguous addresses where the normalized unit still matched several accounts: 2.

Captures with receipts (url, params, fetched_at, http_status, bytes, sha256, file): `captures/gis/dallas-address-points/geocode/` (geocodeAddresses batches; `addresses.json` maps ResultID to address) and `captures/gis/dallas-address-points/parcels/` (one DallasTaxParcels point-intersects query per address point, stored in `pts_NNN.jsonl.gz` shards in `points.json` order; one receipt per request with file + line).

## Sample of 20 recovered rows

| link_basis | permit | issued | raw address | unit | acct | DCAD situs | DCAD unit |
|---|---|---|---|---|---|---|---|
| address_point_unique | 2501271005_197677236-001 | 2025-01-27 | 9814 WALNUT HILL LN, #A, Dallas, TX | A | 007527000T0230000 | 9680 AUDELIA RD |  |
| address_point_unique | 2005156004 | 2020-05-15 | 7215 SKILLMAN ST Ste:316 | 316 | 008130000C0010000 | 7211 SKILLMAN ST |  |
| address_point_unique | 2009166014 | 2020-09-16 | 5535 HARVEST HILL RD |  | 00000662174000000 | 5575 HARVEST HILL RD |  |
| address_point_unique | 1806121103 | 2018-06-12 | 11299 W KINGSLEY RD |  | 00000786976000000 | 11200 KINGSLEY RD |  |
| address_point_unique | 1912101047 | 2019-12-10 | 8115 PRESTON RD Ste:500 | 500 | 00562700000010000 | 8111 PRESTON RD |  |
| address_point_unique | 2308281016_183587714-001 | 2023-08-28 | 3028 S MALCOLM X BLVD, Dallas, TX |  | 00000150775000000 | 2801 PEABODY AVE |  |
| address_point_unique | 2503201082_198841018-003 | 2025-04-01 | 14160 DALLAS PKWY, Dallas, TX |  | 0070080A000010000 | 14180 DALLAS PKWY |  |
| address_point_unique | 2408273020_192849115-001 | 2024-08-29 | 1166 QUAKER ST, Dallas, TX |  | 00000775915000000 | 1160 QUAKER ST |  |
| address_point_unique | 2105101041_165762749-001 | 2021-05-10 | 4507 TRAVIS ST, Dallas, TX |  | 001537000M02A0000 | 4555 TRAVIS ST |  |
| address_point_unique | 2412131073_194359282-003 | 2024-12-13 | 3333 SPRAGUE DR |  | 006042000K0010000 | 3606 S WESTMORELAND RD |  |
| address_point_unique | 2205231125_170743837-006_PL_1 | 2022-05-23 | 6845 SAMUELL BLVD, Dallas, TX |  | 008474000D0070200 | 8640 E R L THORNTON FWY |  |
| address_point_unique | COM-ELC-25-003193 | 2025-11-25 | 6902 BELTEAU LN |  | 00612900000000E00 | 2 BELTEAU LN |  |
| address_point_unique | 2010081154 | 2020-10-22 | 10909 WEBB CHAPEL RD |  | 006434000101A0000 | 10815 WEBB CHAPEL RD |  |
| address_point_unique | 1908193022 | 2019-08-20 | 8302 INWOOD RD |  | 00000425476000000 | 8306 INWOOD RD |  |
| address_point_unique | 1901296009 | 2019-01-29 | 11128 WYATT ST |  | 00000382246000000 | 11126 WYATT ST |  |
| address_point_unique | 2002121019 | 2020-02-13 | 12708 SCHROEDER RD |  | 00000757507000000 | 8206 BUNCHE DR |  |
| address_point_unique | 1908301098 | 2019-09-10 | 9825 WEBB CHAPEL RD |  | 00000595738000000 | 9825 WEBBS CHAPEL RD |  |
| address_point_unique | 2501283131_197723561-001 | 2025-01-28 | 10416 JOAQUIN DR, Dallas, TX |  | 00000388531000000 | 10418 JOAQUIN DR |  |
| address_point_unique | 2207221183_171965998-048_ME_1 | 2022-07-22 | 405 N ERVAY ST, Dallas, TX |  | 00000105067000000 | 401 N ERVAY ST |  |
| address_point_unique | RES-SOLAR-26-000542 | 2026-11-05 | 14207 HAYMEADOW DR |  | 00000786832000000 | 14209 HAYMEADOW DR |  |
