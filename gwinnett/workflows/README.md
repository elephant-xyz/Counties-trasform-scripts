# Gwinnett changes to the Oracle runtime

`runtime/` holds the runtime files that were added or changed for Gwinnett. Each one sits at the path it has in the
team kit's bundled runtime (`skills/use-oracle/runtime/`).

**Where it comes from.** soofi-xyz-team-kit branch `oracle/gwinnett-ga-permits`, commit `b1b57f6a`, kit version
**0.206.0**, on top of `f6e1d4e8` (0.205.0). It is pull request 470 of soofi-xyz-team-kit, open and not merged:
https://github.com/soofi-xyz/soofi-xyz-team-kit/pull/470

**What it is.** A port of the file-based permit work (`../capture/permits/`, `../transform/gwinnett-ga-permits-v4/`)
into the runtime's permit pipeline: a permit profile for the 18 jurisdictions, routing by tax district, the report
parsers, the classifiers, status handling and a linked snapshot builder. It was tested with synthetic fixtures only.
**It did not build any published group**: Atlas 240 and 254 were built by the v4b transform in `../transform/`.

**Not copied.** The same commit added collectors and link rules that serve every county
(`src/permits/bulk/*.mjs`, `src/permits/address-link.mjs`, `src/permits/improvement-group.mjs`,
`src/permits/adapters/bulk-snapshot.mjs`). Those reached the kit's main branch through soofi-xyz-team-kit pull
request 471 and are part of the bundled runtime, so they are not repeated here. The files below import them.

**To use.** Check out the kit at `b1b57f6a` (everything is there), or copy this folder over a kit that has the
shared collectors and re-apply the three "changed" files by hand: later kit versions changed them too.

## Files

| Runtime path | Kind | What it does | For every county? |
|---|---|---|---|
| `src/counties/gwinnett/permit-profile.mjs` | added | Permit profile: 18 jurisdictions, their sources, blockers and collectors | No |
| `src/counties/gwinnett/permit-routing.mjs` | added | Tax district (the roll's `DISTNUM`) to jurisdiction | No |
| `src/counties/gwinnett/permits/bulk-plan.mjs` | added | The collect, parse and snapshot steps behind `bin/permit-bulk.mjs` | No |
| `src/counties/gwinnett/permits/classify.mjs` | added | Permit type and Accela status to lexicon values | No |
| `src/counties/gwinnett/permits/weekly-report.mjs` | added | County weekly "Permits Issued" report text to rows | No |
| `src/counties/gwinnett/permits/snellville-report.mjs` | added | Snellville monthly report OCR boxes to rows | No |
| `src/counties/gwinnett/permits/snapshot.mjs` | added | Linked snapshot: dedupe by case number, link by parcel or address rule | No |
| `src/counties/gwinnett/permits/link-evidence.mjs` | added | The measured agreement of each link rule, as recorded numbers | No |
| `src/counties/permit-bulk-plans.mjs` | added | Registry of bulk plans (Gwinnett only) | Yes |
| `src/counties/permit-profiles.mjs` | changed | Registers the Gwinnett profile | No |
| `src/counties/permit-profile.mjs` | changed | Schema: adapter key `bulk-snapshot`, source role `published-report`, blocker `automation-refused`, `parcelIdentifierFormat: gwinnett-pin`, bulk collector options | Yes |
| `src/permits/normalization.mjs` | changed | `normalizeGwinnettParcelIdentifier` (restores the leading `R`) | No |
| `bin/permit-bulk.mjs` | added | Command line for collect, parse, snapshot and improvement-group. The kit's main branch has a later, general version | Yes |
| `tests/gwinnett-permits.test.mjs` | added | Tests for the above | |
| `fixtures/permits/gwinnett/` | added | Synthetic fixtures the tests read | |
| `docs/gwinnett-permits.md` | added | The port's own notes: commands, link rules, status handling, gaps | |

The port's source catalog (`docs/gwinnett-sources.yaml` in the runtime) is saved as `../docs/gwinnett-sources.yaml`.

No other runtime file was changed for Gwinnett. The bundled runtime on the mining machine had local changes on
2026-12-02, and none of them is for Gwinnett.
