# Shared address repair rules

County site addresses are published as one line of text (`11937 DIETZ DR 1, TAMPA, FL 33626`). These rules split
them into the Elephant lexicon's structured parts (number, street, suffix, directions, unit, city, state, ZIP),
match each to its parcel, and give every address they can't fix exactly one reason code. Same input, same output:
no model, no network.

**This folder is the only place to edit the rules.** Each repaired county gets a generated copy in its own
`scripts/` folder, because a county's scripts are zipped and run on their own.

| File | What it is |
|---|---|
| `address.mjs` | The rules: `parseAddress`, `repairCounty`, `unitRequired`, `schemaProblem`, `REASONS` |
| `lexicon-address-enums.json` | Allowed suffixes and directions, from the public Elephant lexicon |
| `sync.mjs` | Writes the county copy (`node _shared/address-repair/sync.mjs baker`) or checks all copies (`--check`) |
| `scripts/repair-county.mjs` | Runs the rules over a whole county's site addresses: repaired rows, reason table, report |
| `scripts/check-county.mjs` | A county's definition of done: nothing dropped, lexicon rules, deterministic, property IDs unchanged |
| `test/` | Tests from real county rows; run `node --test _shared/address-repair/test/*.test.mjs` |

## The rules, in short
- **Site addresses only** (the property's own address), not owner mailing addresses.
- **Unit required** exactly where the lexicon's `property_has_address` rule requires one (property_type `Unit`,
  ownership_estate_type `Condominium`/`Cooperative`/`Timeshare`/`NonWarrantableCondo`, structure_form
  `ApartmentUnit`/`Loft`; pass `structureForm`), or when two or more **homes** share one street address (a home and
  its empty lot sharing an address is not a unit). A whole apartment complex needs no unit.
- **Two-letter county suffixes** `CR` (Cir), `BV` (Blvd), `PY` (Pkwy), `TL` (Trl), as Mecklenburg NC writes them, are
  tried only for a text that is `UNPARSEABLE` without them, and only as the street's last word not right after a number
  (`CR 23`, `OAK ST 140 CR` are county roads). An address that parses today never changes.
- **City and ZIP with no state** (`5534 ROSILLO HILL, SAN ANTONIO, 78222`, Bexar TX): the bare ZIP is the ZIP, the
  part before it the city; the state stays empty, never assumed.
- **`THE` plus a suffix word is the whole name** (`2211 THE CIRCLE`, Wake): an article alone is not a street name.
- **Only USPS Publication 28 words** are read as suffixes or unit designators. Apostrophes and stray backticks are dropped.
- **Fallbacks, only for a text the rules above cannot parse** (so an address that parses today never changes):
  - County street-type words that are not Pub 28 suffixes and have no lexicon `street_suffix_type` (`TR`, `TRC`, `PNT`,
    `PTE`, `OVLK`/`OVRLK`/`OVERLOOK`, `POINTE`, `CRSG`, `PVT`) stay in the street name with the suffix word before them:
    `5150 FOREST RUN TRC` is street `FOREST RUN TRC`, suffix none. Never mapped to a suffix, never dropped.
  - Pub 28 designators that take no number (`REAR`, `FRONT`/`FRNT`, `SIDE`, `UPPER`, `LOWER`, `BASEMENT`, `LOBBY`,
    `OFFICE` and their abbreviations) are the unit: `0 VILLANOVA DR REAR` is unit `REAR`.
  - A two-part unit with no designator and a digit, after the street: `3694 PEACHTREE RD NE B 3` is unit `B 3`, as
    written. Neither part may be a direction, suffix, designator, route word or state code (`OAK ST 140 CR` stays rejected).
- **Still rejected:** the unit word `UN` (Pub 28's suffix Union), `RET B` (no number), unit lists and slash pairs
  (`2020/2021`, `1/540`, `BLDG/UNIT 600/630`), and a lone `E`/`N`/`S`/`W` inside a name (`CESAR E CHAVEZ`): the
  lexicon `street_name` pattern forbids it.
- **Reason codes:** `NO_ADDRESS_TEXT`, `NO_HOUSE_NUMBER`, `UNPARSEABLE`, `SCHEMA_PATTERN_FAIL`, `NO_PARCEL_MATCH`,
  `MULTIPLE_PARCEL_MATCH`, `UNIT_REQUIRED_NOT_FOUND`.
- **Property IDs must not change:** the Seed's address stays exactly as published; the repaired address is a new
  structured address linked from the County group.

## Using it in a county
1. `node _shared/address-repair/sync.mjs <county>` writes `<county>/scripts/address-repair.js` (do not edit it).
2. In that county's `data_extractor.js`: `const { parseAddress } = require("./address-repair");` and use it for
   the site address.
3. Run the county, then `scripts/check-county.mjs` on its output.

Every pull request that touches these rules or a county copy runs the tests and fails if a copy differs from the master.
