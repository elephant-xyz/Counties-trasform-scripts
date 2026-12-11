# Address repair: cobb-ga: blocked (NEEDS_DECISION, RULES_GAP)

System run b411d659 (loop 1, 2026-12-11): 7,888 Cobb parcels failed in Transform with
`county-archive-cobb-ga-to-elephant-county` 1.0.4 (built from `main` 3efbb6b, lexicon #225). All 7,888 were
re-run through the exact live handler (sha256 `88fe4be1…`) with `elephant-cli package --offline`
(build 4bdc8f6, which reads the lexicon #225 split layout; the Lexicon manifest endpoint answered 502):

| parcels | error | cause | what it needs |
|---:|---|---|---|
| 7,190 | `property_has_address/to/unit_identifier must be string` | Real condominiums by the county's own land use code (LUC 106 "Condominium (common element)" 6,884, LUC 107 "Condominium (fee simple)" 268, LUC 355 "Office Condominium" 38). Each unit has its own house number (e.g. `654 SERRAMONTE DR`) and the county page names no unit anywhere. The lexicon requires a unit on the site address of a condominium estate. | A decision: lexicon change, or publish them without the County site address link, or leave them out. |
| 542 | same | LUC 101 "Residential 1 family", but the building card's Style is CONDOMINIUM; the scripts' Style override turns them into condo apartment units. Across a 1-in-50 sample of the roll, 65 of 290 Style-CONDOMINIUM buildings are on LUC 101 parcels; some sit on their own lot (e.g. 0.164 acres), others are in neighborhoods named "... CONDOS". The county's two labels disagree. | A decision: which label wins. |
| 148 | same | LUC 101 + Style CONDOMINIUM at Vinings Main Condominiums, situs `3621 VININGS SLP BLDG/UNIT 1000/1129`. The shared rules read `SLP BLDG/UNIT 1000/1129` as the street name and find no unit. | A shared-rules case for `BLDG/UNIT <bldg>/<unit>`. |
| 8 | `property_has_file/N/to/original_url must be a valid URI` | Deed links with `\`, backtick, `]` or spaces in the book. | Fixed on this branch (percent-encoding the page's own href); released with the rest. |

The earlier change on this branch (PR #786: a condo situs without a unit wrote no County `property_has_address`)
is taken out: it dropped a site address link the source supports on 7,880 parcels, which needs a person's
decision. The deed link fix stays. Seed, property IDs and the shared rules are untouched.
