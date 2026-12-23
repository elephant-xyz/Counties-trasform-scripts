# Shared ArcGIS parcel-layer transform (County group)

Most Opendoor counties publish their parcel roll as a public ArcGIS layer. Their county-scripts prepare
script (`elephant-xyz/county-scripts` `<county>/county.js`, `kind: 'arcgis'`) sends one read-only
`<layer>/query?where=<id>&outFields=*&returnGeometry=false&f=json` per parcel, and `elephant-cli prepare`
saves the answer as `<parcel_id>.json`. This folder turns that answer into the County group.

| File | What it is |
|---|---|
| `engine.js` | The transform: complete lexicon records from one layer feature |
| `skeletons.json` | Every non-deprecated property of each class written, and whether the lexicon allows `null` (from the live manifest) |
| `build.mjs` | Writes `<county>/scripts/data_extractor.js` from `<county>/config.arcgis-parcel.json` + this engine; `--check` fails on a stale copy |

**Edit only here.** Each county gets a generated, self-contained `data_extractor.js` (scripts are zipped and run on
their own), plus `address-repair.js` from `_shared/address-repair/sync.mjs`.

## What a county config says

`config.arcgis-parcel.json` names, for each role, the layer field(s) that hold it: `legal` (lines, joined),
`subdivision`, `zoning`, `use_code`, `use_desc`, `year_built`, `effective_year`, `units`, `acres`, `lot_sqft`,
`tax_year`, `land_value`, `building_value`, `market_value`, `assessed_value`, `taxable_value`, `exemption_value`,
`tax_amount`, `sale_date`, `sale_price`, `deed_book`, `deed_page`, `instrument`, `owner` (one field per owner line),
`mail_street`, `mail_city`, `mail_state`, `mail_zip`, `latitude`, `longitude`; and the site-address fields the Seed
is built from (`situs`, or `situs_number` / `situs_predir` / `situs_street` / `situs_suffix` / `situs_postdir` /
`situs_unit`, with `situs_city`, `situs_zip`). Optional: `ownerNameOrder` (`last-first` or `first-last`),
`useCodes` (source code → `property_type`, `property_usage_type`, `structure_form`, `ownership_estate_type`),
`taxYear` when the layer prints values with no year.

## What it writes

- `property` (parcel id, legal description, type and use from the land-use code or text, subdivision, zoning,
  built years, units), `lot` (acres and square feet), `tax_<year>` (land, building, market, assessed, taxable,
  exemption, tax), `sales_history_1` and `deed_1` (the last transfer the layer prints), the owners as `person_n` /
  `company_n` linked as the last sale's buyers and to their `mailing_address`, and a structured site address
  (`address_1`, parsed from the Seed's text by `_shared/address-repair`) with its `geometry_1` when the layer
  carries a centroid.
- Every entity carries every non-deprecated property of its class; what the source does not state is `null`
  where the lexicon allows it.
- Run with `--embed-captures`: the whole layer answer travels with the group as its `source_document`, so fields
  the lexicon has no home for (listed per county in its findings) are kept, not dropped.
- Owners are written only when they can be linked (a last sale or a mailing address);
  `person_has_property` / `company_has_property` are deprecated in the County group.

## Run one county

```bash
node _shared/arcgis-parcel/build.mjs <county>          # regenerate scripts/data_extractor.js
node _shared/address-repair/sync.mjs <county>          # scripts/address-repair.js
<county>/pipeline/run.sh                               # seed -> prepare -> transform -> validate -> hash -> CAR
```

Nothing here uploads or publishes.
