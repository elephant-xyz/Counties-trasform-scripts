# Pinal County, AZ - county data group findings (2026-12-16)

Three-parcel end-to-end test with Elephant CLI 2 (`elephant-cli 2.0.0-alpha.0`, build
`230def2499599d59c0b9d2b04860d79d9571b38a`, packed). Manifest `https://lexicon.elephant.xyz/api/manifest`
(County `bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`, Seed
`bafkreic44qqvhjmd3x67f3gw4uaxntawvm4ujt5cyuatxxbr2mqpohxy3e`).

| Gate | Result |
|---|---|
| validate | 3 of 3 properties, 0 error rows |
| CAR | `pinal-county.car`, 17 blocks, root `baguqeerakfnqtnncc42ppvmpcz4qg7nuo7bewqz3riiurujzilnvljyoyhza`; integrity, root, index, graph, lexicon, orphans: 0 errors each |
| tables | 11 tables, root `baguqeeraa6stsukgyhr4mazr7qqvck6onipiy26qli4sfaem4lqxk7r535sq` |

| Parcel | Page | Property type | Property CID |
|---|---|---|---|
| `102132920` | 973 S MAIN DR APACHE JUNCTION, use 0131, house built 1979 | Building | `baguqeerac4bgi4w6ooxocrwylbnp3dckkxk7ltjzfvj3gzkj75t7zayiv7eq` |
| `102132910` | 995 S MAIN DR APACHE JUNCTION, use 0131, house built 1979 | Building | `baguqeerarrq6t4w6k4o74vrfsadhbdx7f73sfoyq7jktpfo6ftmkhvdz3pwq` |
| `510120500` | 41650 W MARICOPA-CASA GRANDE HWY MARICOPA, use 1410, built 2008 | Building | `baguqeeralowvvwdaa5rxzj5ew63mjenb6hlsfctndpbnu3v625hvy362fzsq` |

`305410410` (the third seed parcel) was replaced by `102132910`: it is State of Arizona land with no situs
address, and a Seed with an empty address fails the lexicon (18 error rows). The Seed needs a real address.

## Mapping (minimal)

- `property`: `parcel_identifier` (seed id), `property_legal_description_text` (PROPERTY DESCRIPTION),
  `subdivision`, `property_type` (`Building` when the IMPROVEMENTS table lists a row, else `LandParcel`),
  `property_structure_built_year` (earliest CONST YEAR).
- `lot`: `lot_size_acre`, `lot_area_sqft` and `lot_type` from PARCEL SIZE when the indicator is Acres.
- Seed: `address.json` is the page's PROPERTY ADDRESS text, unchanged.

## Gaps

- No structured site address: the page prints `973 S MAIN DR APACHE JUNCTION, AZ 85120` with no separator
  between street and city, and `_shared/address-repair` misreads it (`MAIN DR APACHE`, suffix `Jct`).
  `property_has_address` is omitted rather than written wrong.
- Not mapped: owner, mailing address, recording date and document numbers, values (FCV, LPV, assessed),
  legal classes, use code, exemptions, improvement details.
- county-scripts `seed.js` writes the seed with an empty address; the Seed needs the page's situs. This run's
  seed (`fixtures/seed.csv`) took the address from the page the node had prepared today.
- The page carries ASP.NET `__VIEWSTATE`, so each fetch embeds a different `source_document` and the archive
  root changes per capture; the mapped records are byte-identical across captures.
- Three parcels only: coverage not proved.
