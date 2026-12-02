# Non-Dallas permit re-link: wave 8 dry run (2026-12-01)

`scripts/city_rematch.py <jur>`, run one city at a time with `OUTDIR=wave8dry-rematch/<jur>`. Input: `work/wave2/linked.parquet`, unlinked rows only. Nothing has been built, hashed or uploaded.

- Combined output: `work/wave8dry-rematch/linked.parquet`, 2,778 rows, of which 2,140 have dup null.
- Per city: `<jur>/recovered_with_situs.parquet`, which adds the DCAD situs for each row so it can be reviewed.

## New links by city (dup null)

| city | new permits | properties | properties new to Atlas |
|---|---:|---:|---:|
| Coppell | 963 | 271 | 14 |
| Grand Prairie | 567 | 40 | 8 |
| Cedar Hill | 336 | 65 | 17 |
| Duncanville | 112 | 99 | 31 |
| Mesquite | 69 | 57 | 2 |
| DeSoto | 57 | 47 | 24 |
| Addison | 23 | 17 | 7 |
| Glenn Heights | 12 | 11 | 11 |
| Farmers Branch | 1 | 1 | 0 |
| **total** | **2,140** | **608** | **114** |

## New links by method

| method | permits |
|---|---:|
| core_alias_unique | 1,933 |
| dcad_account_core_agree | 137 |
| street_fuzzy_unique | 48 |
| unit_normalized_unique | 19 |
| core_alias_dir | 3 |

## Held back (638, all Grand Prairie)

- **2030 S FORUM DR (626):** one DCAD account carrying 280 "New Single Family Residence" permits. This is a developer's master address for a subdivision, not one parcel.
- **12 duplicates:** permits already published from the Grand Prairie legacy system.

## Rejected while tuning the rules

- **Disagreeing directions:** W CARRIER PKWY matched to N CARRIER PKWY, and N BELT LINE to S BELTLINE. Such matches are now refused.
- **Fuzzy matches on numbered streets:** 25TH matched to 15TH. Fuzzy matching now needs a letters-only street name with the same first letter.

## What stays unlinked, and why

- **Grand Prairie: 184k addresses with no match.** Mostly the Tarrant and Ellis County parts of the city (ZIPs 75052 and 75054). There are no DCAD parcels to link them to.
- **Mesquite: 8k "parcel not in DCAD".** The city printed Kaufman County accounts (K...).
- **About 11k "parcel/address conflict".** The city printed the parent tract from before the land was subdivided (for example 1345 FARMERS RD for River Ridge Blvd houses). This is real disagreement, not formatting.
- **Addison: about 1,690 rows whose address is just "AV".**
