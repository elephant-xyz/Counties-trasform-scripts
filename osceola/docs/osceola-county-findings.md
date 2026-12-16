# Osceola County, FL - county data group findings (2026-12-16)

Three-parcel end-to-end test of the county data group with Elephant CLI 2, before the next counties
(Asana story 1221601329457062). Times are AKST.

## Run

| Item | Value |
|---|---|
| CLI | Elephant CLI 2 (`elephant-cli 2.0.0-alpha.0`), build `230def2499599d59c0b9d2b04860d79d9571b38a` (18 commits ahead of `94db3af`: packed `hash`) |
| Manifest | `https://lexicon.elephant.xyz/api/manifest` (County `bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`, Seed `bafkreic44qqvhjmd3x67f3gw4uaxntawvm4ujt5cyuatxxbr2mqpohxy3e`) |
| Layout | packed, 0 `not_packed` |
| Validate | 3 of 3 properties, 0 error rows |
| CAR | `osceola-county.car`, 17 blocks, root `baguqeeraihu63z7bru5co3foh6f5k7idvfmnwrkdoxxzqwlbcxc5bcbglbbq`; integrity, root, index, graph, lexicon, orphans: 0 errors each |
| Tables | 36 tables, 36 parts, root `baguqeerampezxj46ag2yhnoo4brsbunj2mtixf6cpux77htdoo5f5j3qrbka` |
| Determinism | A second full run (fresh capture) wrote a byte-identical CAR |

## Samples

| Parcel | Use code | Property type | Property CID | County group CID | Site address |
|---|---|---|---|---|---|
| `052527409200011890` | 0411 CONDOMINIUM-IMPROVED | Unit / Condominium | `baguqeeraa7gxnrpgjz3tf5gufaagacep47p4kl3eipltkzf3u35moiplppeq` | `baguqeeracwvevx6u2fufh3m7rysld2onv3yowhjdx3pnl7jk2xd6ku2h2v6a` | 8700 KNIGHTSBRIDGE CT, unit A (structured) |
| `192530371100012402` | 0001 VACANT | LandParcel | `baguqeeradi46xedhnjtvyjjbqzxmtlk2pdmravqby4begyzg2mhnb77ae5xq` | `baguqeera3e7eqfx3cjuill5h5zzjkjao4wwynbvi6ahnbvgdh447k2zohy7a` | none linked: `NO_HOUSE_NUMBER` (situs `0 LA FORTUNA BLVD`) |
| `032628300400010020` | 4841 WAREHOUSE CONDO | Unit / Condominium | `baguqeera7hgknvk5bsghdu5zm5bdu6nhuqarnm7v5gbo2akiwpjjwfejomsa` | `baguqeeravteou4a7xryts3xmvlxfncionwsnjabljhdgcnld262xysrfwfxa` | none linked: `UNIT_REQUIRED_NOT_FOUND` (situs `5254 BTC PL` has no unit) |

Three parcels only; this is not the 10-20 parcel coverage sample of `build-county-transform`, and no
field-inventory diff was run. Coverage is not proved for this county yet.

Table rows: address 7, address_has_geometry 3, address_has_parcel 3, company 4, company_has_mailing_address 3,
deed 10, deed_has_file 10, file 10, geometry 3, layout 10, layout_has_layout 8, layout_has_structure 2,
layout_has_utility 2, lot 3, parcel 3, person 6, person_has_mailing_address 1, properties 3, property 3,
property_has_address 1, property_has_file 10, property_has_layout 10, property_has_lot 3,
property_has_sales_history 10, property_has_source_http_request 3, property_has_tax 15, sales_history 10,
sales_history_has_company 7, sales_history_has_deed 10, sales_history_has_person 5, source_document 5,
source_http_request 3, source_http_request_has_source_document 9, structure 2, tax 15, utility 1.

## Source

The appraiser's record page is drawn in the browser from a public OData API; there is no server-rendered
record HTML to capture. The existing transform in `scripts/` already read that API's answers
(`ParcelInformation`, `Land`, `ValuesAndTax`, `SalesHistory`, `Building`, `BuildingSubAreas`, `ExtraFeatures`,
`StructureElements`), so the capture is a multi-request flow with those eight keys, kept in `elephant-xyz/county-scripts` at `osceola-fl/prepare/flow.json`.
Access notes are in `osceola-sources.yaml`.

## Transform changes (existing `scripts/`, first validation had 28 error rows of 11 kinds)

| Lexicon error | Change |
|---|---|
| County group requires `source_http_request_has_source_document` | Run `transform` with `--embed-captures` |
| `property`, `lot`, `tax`, `sales_history`, `deed`: unexpected `source_http_request` | Stop writing per-entity requests; provenance is the CLI's `source_http_request` + `source_document` |
| `geometry`: unexpected `request_identifier` (and a written request with an empty URL) | Removed both; the empty-URL request was invented provenance |
| `property_has_address` needs a structured address (street name, number, unit for condos) | Seed `address.json` is left exactly as published; `_shared/address-repair` parses the Seed text into `address_1.json`, linked from the County group only when it parses and, for condo-like parcels, has a unit. Otherwise no site address is linked and the reason is printed |
| `company`: missing `sunbiz_document_number` | Written as `null` (nullable in the lexicon); the appraiser carries no Sunbiz number |
| (no error) script overwrote the Seed `parcel.json` with the dashed id and an empty-URL request | Removed; the CLI kept the Seed file, but the code was wrong |

## Gaps and open points

- Unit numbers: `032628300400010020`'s legal description says `UNIT 2`, but the situs has none. The unit is
  not taken from the legal description, so the parcel has no linked site address. Decide before scaling
  whether a legal-description unit may fill `unit_identifier`.
- Use code 4841 WAREHOUSE CONDO maps to `structure_form: ApartmentUnit` with `property_usage_type: Warehouse`
  in the existing table. Review the mapping before scaling.
- The County group carries sales history, tax and deeds from the appraiser, because the transform maps them
  into the County group. No separate sales, tax, mortgage, permit or HOA group was built.
- Unmapped use codes: none in the three samples (0411, 0001, 4841 all mapped). Inventory the full roll before
  scaling.
- Company owners have no Sunbiz number; linking to Sunbiz is a separate step.

## Publication state

- Osceola's Atlas page already has a `county` group of 212,151 properties (Atlas PR 148). An Atlas PR for this
  3-property archive would replace it, so no Atlas PR was opened.
- Upload to Filebase was not run: no Filebase credentials were available on the machine.
- Atlas `validate` pins CLI build `f5da971`, which is not a descendant of `94db3af`; confirm it reads packed
  archives before any Atlas PR for a packed archive.
