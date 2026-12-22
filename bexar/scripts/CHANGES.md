# Changes against the BCAD converter (oracle-bexar-bcad, the BCAD transform of the Oracle runtime)

- `data_extractor.js` `personFrom`: name tokens containing `/` (ownership designations such as
  `L/E` life estate and `C/S`) are dropped from the given names after the first name, so they
  no longer land in `person.middle_name`. Reason: the live lexicon's `middle_name` pattern
  `^[A-Z][a-zA-Z\s\-',.]*$` rejects `/`; with the original converter about 2 % of accounts failed
  validation (benchmark, 600 accounts: 13 invalid, every one a `.../middle_name` pattern error
  such as "M L/e", "G L/e", "C/s"). First and last names are untouched. Nothing else changed.

- 2026-11-26, approved by the operator: name cleanup in `data_extractor.js`. In the full run, 17 accounts
  failed validation on `person.middle_name` (lexicon pattern `^[A-Z][a-zA-Z\s\-',.]*$`) because of
  notes in parentheses and a control character in BCAD owner and grantee names.
  - `personText(part)`: for each party (the text between `&`) before it is split into name tokens:
    control characters (U+0000–U+001F, U+007F–U+009F) become spaces; `(...)` notes are removed
    (nested too); an unclosed `(` and everything after it in that party is removed; a stray `)`
    is removed; spaces are collapsed. It is used for person parsing only. The company check runs
    on the whole text first, and a party kept as a company keeps its text unchanged. First, middle
    and last names share this path.
  - `personFrom`: a middle name that is empty or still fails the lexicon pattern is set to null
    (with a warning). The person is never dropped. First and last names were already checked
    against the lexicon pattern; a party that fails it is kept as a company, as before.
  - Results for the 17 values: `(non-Den) Temple` → `Temple`, `(s Curt Fendsa` → null,
    `June (nee Galvanez)` → `June`, `Ronald G (son)` → `Ronald G`, `Andrea (minor)` → `Andrea`,
    `(eddy)` → null, `A (ruby)` → `A`, `J (minor)` → `J`, `(hope) O` → `O`, `H (decd)` → `H`,
    `(loredo)` → null (twice), `\x02 Ram` → `Ram`, `Iris (minor)` → `Iris`, `(galvanez)` → null,
    `Sierra (minor)` → `Sierra`, `C (decd)` → `C`. In 123936, 124082 and 135265 the same person
    had been written twice, with and without the note; it is now written once, with the same links.
  - Tests: `data_extractor.test.js` (a copy of the vendored test, its fixture copied read-only to
    `../../fixtures/bexar-bcad-replay`) gets a test with the 17 raw BCAD strings, pinned in
    `name-cleanup-cases.json`. `node --test data_extractor.test.js`: 6/6 pass.
  - Unchanged elsewhere: 400 random accounts already converted give byte-identical output. Of
    32,190 converted accounts, 2 already-valid ones would change if converted again (not re-queued):
    123409 `CANTU, (HINOJOSA) YVONNE` becomes the person Yvonne Cantu instead of a company; and
    102933 `VISTA VERDE PLAZA,JV(LENNY G` becomes a person (first name "Jv"), a regression ("JV" is not
    in the company-word list).
  - Other pattern fields this converter writes (`first_name`, `last_name`, address `city_name`,
    `state_code`, `postal_code`, `plus_four_postal_code`, the year fields) were already guarded by
    their patterns.

- 2026-11-26, approved by the operator: company words. `COMPANY` gets 13 whole-word entity abbreviations,
  each found only in organization names in the captured BCAD owner and grantee names (643,527
  scanned); example accounts in brackets:
  `JV` [102933 VISTA VERDE PLAZA,JV(LENNY G; 102541 K & N JV], `PC` [102938 ESTES & GANDHI PC],
  `PTSHP` [102535 TIOA MASTERS LIMITED PTSHP], `LLLP` [209996 COUNTRY OAKS MHC LLLP],
  `LLLC` [115036 HOLD OR FLIP LLLC], `FSB` [105387 WACHOVIA MORTGAGE FSB],
  `TRST` [121575 WOODLAWN TRST], `TRSTE` [152538 HOLTZ JOLENE M TRSTE], `MGMT` [110731 WILDWOOD MGMT],
  `SVCS` [106085 NGHBRHD HOUSING SVCS OF SA], `CTR` [131798 GUADALUPE CULTURAL ARTS CTR],
  `INTL` [112974 SAN ANTONIO INTL HOTELS], `CHRCH` [142145 CAMINO DEL REY BAPTIST CHRCH].
  - Already present: LTD, LP, LLP, PLLC, TR, EST. `ETAL` is not a company word; it is stripped as
    a suffix ("ET AL").
  - Not added: `LC` (initials in "GRAHAM LC MARCEL III", "JORDAN JASON PAUL & SHANNON LC"); `PA` (a
    person in "FUENTES, JOSE JR & PA"); `NA` and `DEV` (can be name parts); `DBA` (a person doing
    business as).
  - 102933 `VISTA VERDE PLAZA,JV(LENNY G` is a company again (its stored output was already a company).
  - Test `company words: ...` in `data_extractor.test.js` (102933; 123409 stays the person Yvonne
    Cantu; one example per added word; LC and PA stay people). `node --test`: 7/7 pass.
  - Unchanged elsewhere: 400 random converted accounts are byte-identical. Of 64,183 converted
    accounts, 130 would change; the list is in `company-words-changed.json`. All but one turn a
    mis-parsed organization "person" (e.g. "Masters Limited Ptshp Tioa", "Jv N") into a company. The
    exception is 123434 `NADER NARGES FAMILY TRST & GRANT TAMARA`: the whole string becomes one
    company, so Tamara Grant is no longer written as a person (before, she was wrongly "Grant
    Tamara Nader"). That is not a clear improvement, so it is not requeued. The other 129, plus
    102933 and 123409, are in `$BEXAR_DATA_DIR/converted/bcad/requeue.pending.txt` (131).

- 2026-12-04, review fixes in `data_extractor.js`:
  - `parseParties`/`personFrom`: in `LAST, FIRST M` names the text before the comma is the surname
    (`SMITH, J ROBERT` is J Robert Smith, was Smith J Robert). Names without a comma keep the
    existing `LAST FIRST M` / `FIRST M LAST` rule.
  - `parseParties`: a party with no name left after `personText` (`SMITH JOHN & (DECD)`) is skipped
    with a warning; before, the script threw and the parcel had no output.
  - `parseParties`: the surname shared with later given-name-only parties is the one `personFrom`
    chose (`LEE Q SMITH & JANE A` gives Jane A Smith, was Jane A Lee).
  - tax: a frozen row caps the levy only when `freeze_ceiling` is a number; a blank or non-numeric
    ceiling leaves the levy uncapped (it was capped to 0).

- 2026-12-08: published parcel boundaries. A zip re-prepared with `bexar/registered-seeds/reseed.mjs --geometry
  registered_geometry` carries the parcel's published geometry records (Atlas County group, `geometry` via
  `parcel_has_geometry`) in the page under `registered_geometry`; `data_extractor.js` writes each one as published
  (`geometry_<n>`) and links it from the Seed parcel (`relationship_parcel_has_geometry_<n>`), so the records keep
  their Atlas CIDs. Without that key nothing changes. Reason: the BCAD pages hold no boundaries, so a re-run on
  prepared zips dropped all 710,319 published geometry records.
- 2026-12-08: tax exemption output names are lower case (`tax_exemption_2026_ccsid`). `elephant-cli package` refuses
  an output name that is not snake_case, so a parcel with an upper-case taxing-unit code (`CCSID`, `WPPID`, ...)
  failed (50 of 2,324 sampled parcels). A taxing unit listed once per owner (undivided-interest accounts) gets one
  line per owner (`tax_exemption_2023_06_owner_3431202`); they used to overwrite each other. Two lines that still
  share a name stop the parcel.
- 2026-12-08: the detail page is checked against the account (`parcel_identifier`), and `property.parcel_identifier`
  is the account. 11 published GIS Seeds carry `request_identifier` `BCAD<account>-OID<n>`; with the registered Seed
  they failed the check.
- 2026-12-09: `lot_width_feet` / `lot_length_feet` are written only when the rounded BCAD effective frontage/depth is at
  least 1 foot. Account 1036105 has `EffectiveFront` 0.11 on a 0.2195-acre (about 9,560 sq ft) lot: a sub-foot
  frontage is not a lot width (the lexicon requires >= 1), so like a 0 frontage it is left null. Lot area and acreage
  are unchanged.

- 2026-12-10, lexicon #225 (`request_identifier` and the inline `source_http_request` removed from every class):
  `data_extractor.js` writes neither on any entity (`base(req)` now adds nothing; the registered geometry records and
  `address_1` drop them too). Every other value is unchanged: on 196 BCAD sample parcels the old and new outputs are
  equal field for field once those two fields are removed. The request is not linked instead
  (`<class>_has_source_http_request`), because scripts mode files none of those relationships yet.

- 2026-12-19: County group on the lexicon #238 schema (elephant-xyz/lexicon#238, merged 17 Dec).
  - `data/address.json` (the Seed's unnormalized address) is no longer written: it is no class of the County group,
    and the glued handler would link it as `property_has_address`. The Seed's `parcel.json` is still copied.
  - `address_1` is a `normalized_address` (no township/range/section/block). Option A: a LandParcel whose situs has a
    street but no house number keeps its address with `street_number` null (`address_option_a_land_no_house_number`
    in the warnings); any other situs the shared rules cannot repair has no `property_has_address`
    (`address_repair_reason_<reason>` in the warnings).
  - New `location.json` (township, range, section, block null, as they were on the address), linked from
    `property.json` by the glued handler once it files `relationship_property_location` under `property_has_location`
    (county-pipeline-configuration `scripts/county-handler-runtime.js`; until then the County group does not validate).
  - `mailing_address` is a `normalized_address`: the one street line (`AddressLine1..3`) split by the shared rules with
    `AddressCity`, `AddressState`, `AddressZip` (`AddressZip4`). A foreign country, several street lines, a PO box or an
    unparseable line is not written (`mailing_address_not_written_<reason>`), and an owner whose only edge it was is not
    written either (`owner_not_written_no_mailing_address <n>`).
  - Mapped work: `address_1` and `mailing_address` are recorded with class `normalized_address`.
