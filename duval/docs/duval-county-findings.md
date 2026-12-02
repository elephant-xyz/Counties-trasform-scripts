# Duval County, FL: findings

Mined 2026-11-26 to 2026-11-30. Sources are listed in `duval-sources.yaml`.

## Permits

Source: City of Jacksonville Building Inspection Division "All Permits" layer, through the public map page's proxy. Jacksonville is the issuer for about 94% of the county's parcels.

| | Records |
|---|---|
| Source records | 3,647,701 |
| Published permits | 3,374,380 on 337,144 properties |
| No parcel number, linked by address ID, point or exact address | 2,734 |
| No parcel number, not linkable | 211,090 (124,783 have no address) |
| Parcel number not in the published county group | 62,231 on 3,595 parcel numbers |

- The system effectively starts in 1985: 2,979 source records are earlier.
- Issue dates exist only from 2023-12-18. Application dates cover the whole range.
- 73,427 sign permits have no type in the lexicon and are published without one.
- The layer prints no contractor licence number, so no contractor, person or licence is written.

## Sales and tax

Source: Property Appraiser bulk files (sales file and certified rolls).

- Sales went from 459,924 rows (2025 and 2026 only) to 2,397,557 with full history. Deeds went from 61,420 to 2,041,664.
- Tax went from 403,777 rows (2026) to 800,519 (2026 and 2025).
- 228,745 Plat Book rows were left out as not being sales.
- About 44,000 sales were merged with a published twin of the same parcel, date and price.
- Sales priced at 100 dollars or less were kept. Dates before 1900 were set to null.
- 95,173 parcels keep their published 2026 tax row, because the certified roll does not reproduce every value on it.

## Not obtained

| What | Why |
|---|---|
| Jacksonville Beach permits (about 12,673 parcels) | F5 bot check on the Click2Gov portal |
| Atlantic Beach permits (about 6,189 parcels) | Cloudflare challenge on BS&A Online for scripted requests |
| Neptune Beach and Baldwin permits (about 3,900 parcels) | No public online permit search found |
| Contractor licence numbers and fees | JaxEPICS detail API returned 403 |
| Billed tax amounts | The appraiser files carry values, not bills. The tax collector's site is behind Cloudflare |

## Lexicon gaps

No fields for sale qualification, vacant or improved at sale, or recorded date. No type value for sign permits.
