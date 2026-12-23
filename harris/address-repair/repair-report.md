# Address repair: harris-tx   (2026-12-23, rules 189d73d4a31d938089d210bbee7f9433e3cd1649 + master sha256 f978b74003d83d42a4129ebd93901ff9706720163588ee6cd9d8623311da15ba, elephant-cli 2.13.1, Counties-trasform-scripts harris@2c6341c88c85045594d5cb8c097ef1678526b1a6)

## Verdict        ready for the System check run for the 943 accounts it fixes; the other 12,410 failed accounts need a person (county Asana task)

## Source         producing code, inputs, sizes
- Producer: package handler `harris/bulk/handler.js` (`config/transforms.json` `harris-tx`), live in Transform as
  `county-archive-harris-tx-to-elephant-county` 2.0.6 (built from 0ff8dd6614b4456fd440e5fa5335f77afeab1031,
  sha256 32ac683b...).
- Inputs: the 13,353 failed split zips of System run `1f035080-3200-43b9-9b2b-55fb26876d9b`,
  `s3://transform-databuckete3889a50-csobf37ytktz/runs/elephant-splits/harris-tx-full-60a9c74f-20261222/outputs/zips/<acct>.zip`
  (4 to 40 KB each), plus 52 working accounts of the same split for the unchanged-output check.

## Before/after   sample of 80 accounts (50 failed in roll order, 15 working, 15 fixed condo/townhouse accounts)

| field | before | after |
|---|---|---|
| site addresses written | 15 | 30 |
| street_number | 0.80 | 0.90 |
| street_pre_directional_text | 0.00 | 0.07 |
| street_name | 1.00 | 1.00 |
| street_suffix_type | 0.93 | 0.63 |
| street_post_directional_text | 0.00 | 0.07 |
| unit_identifier | 0.27 | 0.63 |
| city_name / state_code / postal_code | 1.00 | 1.00 |
| plus_four_postal_code | 0.00 | 0.00 |

(Fill rates are over the addresses written; the suffix rate falls because the newly written condo towers
"BUFFALO SPEEDWAY", "HIGHWAY 3", "LAW" have none.)

Over all 13,353 failed accounts: 697 more site addresses (the str_unit change), 0 lost.

## Checks         sample
- validate: the 30 sample accounts that pass write a County #240 group with 0 findings; the 50 failed accounts in roll
  order still fail for the reasons below (unchanged producer fails them the same way).
- CAR: `elephant-cli hash --identity-field parcel_identifier` of the 30 passing sample groups, `validate` of the CAR:
  valid, 0 errors.
- check-county.mjs: (i) to (iv) PASS on the 80-account sample (27 repaired + 53 reasons = 80); all 27 repaired rows
  agree with the fields the handler wrote. 3 more accounts carry the existing LandParcel no-number address (option A,
  18 Dec), unchanged.
- `node _shared/address-repair/sync.mjs --check` and `node harris/bulk/sync-address.mjs --check`: current.
- Parcel identifiers: one per group, equal to the input's `parcel.json`; no Seed output (`address`, `address_has_*`,
  `property_seed`).
- Determinism: two runs of the sample give byte-identical `hash.csv`.
- Counts: 80 site rows = 27 repaired + 51 NO_ADDRESS_TEXT + 2 UNPARSEABLE. Both CSV columns hold the parcel identifier.

## County change  files in harris and a 3-line summary; branch county-pipeline-repair/harris-tx from main
- `harris/bulk/handler.js` `repairSiteAddress` / `unitMarkedText`: when HCAD's situs gives no address (or none with
  the unit a condo needs) and it ends with HCAD's own unit (`str_unit`), the shared rules get the same text with that
  unit written as `UNIT <str_unit>`; the result is kept only when the rules read back `str_unit` itself.
- `harris/bulk/handler.js` `buildingsOf`: one site layout per `extra_features` row (HCAD's `count` is the account's
  row count, not a count of the feature).
- Tests in `harris/bulk/test/`; README layout row.

## Reasons        counts per code over the 13,353 failed accounts (live handler, then this branch)
- No site street at all (NO_ADDRESS_TEXT, `str_num` 0 and empty street): 5,589. Not a scripts fix.
- Street with no house number on a property that is not a LandParcel: 2,611. The lexicon requires a house number.
- LandParcel street forms the shared rules refuse ("0 EAST (OFF) FWY", "0 SPACE CENTER BL", "0 WOODCREEK N DR"): 1,372.
- Unit lists and slash units the shared rules refuse as one address ("A & B", "A/B", "5/41", "1702 & 1703"): 2,499.
- Street forms the shared rules refuse with a house number ("6842 AVENUE E E", "1611 EAST E ST", "7303 CARL ROAD EXT"): 339.

## Rules gaps     shared rules: "(OFF)" and "EXT" street words, suffix "BL", "AVENUE E E", unit lists; listed in the county Asana task

## Next           a person merges this pull request; the county's handler is rebuilt and released; a new county-pipeline run converts the county again
