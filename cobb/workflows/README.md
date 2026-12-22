# Cobb changes to the Oracle runtime

`runtime/` holds only the runtime files that Cobb added or changed. Each one sits at the
path it has in the team kit's bundled runtime (`skills/use-oracle/runtime/`).

**Base.** soofi-xyz-team-kit **0.198.0**, commit `9441b07`. That commit is on branch
`oracle-restate-no-query-db` of soofi-xyz-team-kit#454, which was squash-merged as
`c4ab90c` (0.199.0). The runtime's own `package.json` says 0.9.0. All 238 other runtime files
match `9441b07` byte for byte. Fewer match any later kit commit.

**To use.** Check out the kit at `9441b07`, then copy this folder over it:

```bash
git -C soofi-xyz-team-kit checkout 9441b07
cp -r cobb/workflows/runtime/. soofi-xyz-team-kit/skills/use-oracle/runtime/
export ORACLE_RUNTIME_DIR=$PWD/soofi-xyz-team-kit/skills/use-oracle/runtime
```

On that overlay, `npx tsc -p tsconfig.services.json --noEmit` is clean. The Cobb and services
tests pass: `npx vitest run tests/cobb-*.test.mjs tests/build-permit-group.test.mjs
tests/services-*.test.ts` gives 63 of 63. The full suite gives 446 of 447. The one failure
(`broward-permit-rollout`, a time-zone date shift) and the `hoa-web-evidence` load error
also happen on an unmodified `9441b07`.

A newer kit cannot simply take this overlay. Kit 0.199.0 to 0.213.0 rewrote
`bulk-linked.mjs`, the enqueuers and `county-config.ts` in a general form.

## Files

| Runtime path | Kind | What changed for Cobb | For every county? |
|---|---|---|---|
| `src/counties/cobb/capture.mjs` | added | qPublic capture plug-in. The fresh browser context per two parcels gets past the Cloudflare managed challenge, which the user approved for qPublic only. It stores the trimmed page (`<title>` plus `main#maincontent`) and keeps the full page as `page.full.html.gz`. A page that is not ready after 3 attempts of 45 s is thrown (retryable) and kept as `page.not-ready.html.gz`; only a blank report is dead | No |
| `src/counties/cobb/permit-profile.mjs` | added | Permit profile with nine jurisdictions. Routing is by the seed's tax district | No |
| `src/counties/cobb/permit-inputs.mjs` | added | Maps the tax district (`tax_dist`) to a routing token | No |
| `src/counties/permit-profiles.mjs` | changed | Registers the Cobb profile | No |
| `src/counties/permit-profile.mjs` | changed | Schema: adds the adapter keys `accela-gis-extract`, `cloudpermit` and `civicplus-xlsx-reports`, the blocker `network-refused`, `parcelIdentifierFormat: digits-11`, and Cloudpermit and xlsx options | Yes, with the adapters |
| `src/permits/adapters/accela.mjs` | changed | Detects the ACA login gate (`requires registration and/or login`) and the Cloudflare "Access denied" page as stop signals, never retried. Adds 11-digit parcel ids | Yes |
| `src/permits/adapters/accela-gis-extract.mjs` | added | County GIS FeatureServer extract of Accela permits and inspections. Reads a downloaded JSONL and links by PARID, by a land PIN naming one account, or by a unique situs | Yes, for any county publishing an Accela dashboard layer |
| `src/permits/adapters/cloudpermit.mjs` | added | Cloudpermit public-records search (`POST /api/command/public-records/search-applications`). Enumerates a domain group | Yes |
| `src/permits/adapters/civicplus-xlsx-reports.mjs` | added | CivicPlus Document Center monthly "Permits Issued" and certificate xlsx reports | Yes |
| `src/permits/adapters/index.mjs` | changed | Registers the three adapters | Yes |
| `src/permits/seed-link.mjs` | added | Links to a seed parcel only on an exact PARID, a land PIN naming exactly one account, or one unique situs | Yes. Compare with the kit's later `address-link.mjs` |
| `src/permits/situs-match.mjs` | added | Exact situs match on house number, street name and street type | Yes |
| `src/permits/normalization.mjs` | changed | `normalizeFixedDigitsParcelIdentifier` (`digits-11`) | Yes |
| `src/permits/bulk-linked.mjs` | added at 0.198.0 | `PermitHarvest` reads each parcel's records from a linked bulk snapshot (`PERMIT_BULK_DIR_<COUNTY>`) instead of the portal | Already in the kit in a general form (`2531ac2`, 0.199.0) |
| `src/permits/harvest.mjs` | changed | Uses `bulk-linked.mjs` when `adapterOptions.bulkLinkedDir` is set | Same as above |
| `services/lib/county-config.ts` | changed | `resolvePermitAdapterOptions` reads `PERMIT_BULK_DIR_<COUNTY>` | Same as above |
| `services/lib/permit-steps.ts` | changed | Passes the adapter options into the harvest | Same as above |
| `services/permits-app.ts` | added | `PermitHarvest` in its own Node process and Restate deployment (`:19081`), so the permit pass does not slow appraisal. Run with the `permits` scope capped at 2 | Yes |
| `services/county-ingest.ts` | changed | Exports `parcelPayload` for the enqueuer | Already in the kit (0.201.0) |
| `bin/enqueue-parcels.ts` | added at 0.198.0 | One-way `Parcel.process` sends through Restate scoped ingress. Restate holds the backlog (VQueues flow control) | Already in the kit (0.201.0) |
| `bin/enqueue-permits.ts` | added at 0.198.0 | One `PermitHarvest.harvestParcel` per ready parcel, scope `permits`. Fills the routing city from `cobbPermitRoutingToken` because the Cobb seed has `tax_dist` and no city | General part in the kit (0.201.0). The routing fill belongs in `writeEligibility` |
| `bin/permit-bulk-snapshot.mjs` | added | Enumerates one bulk-capable source and links it to the seed. Produced the Mableton, Powder Springs and county GIS snapshots | Yes |
| `bin/build-permit-group.mjs` | added | Builds the `property_improvement` group of permits the published County group lacks (Atlas #191). The superset builders in `transform/permits/` import it | Compare with the kit's later `src/permits/improvement-group.mjs` |
| `bin/permit-group-profiles/cobb.mjs` | added | Maps each Cobb `source_system` onto the lexicon (improvement type, status, dates) | No |
| `scripts/cobb-pilot-seed.mjs` | added | Builds the 25-parcel pilot seed for `pilot-20261125` | No |
| `scripts/probe-cobb-permits.mjs` | added | Bounded probes of Accela and the bulk sources. The numbers it produced are in the findings | No |
| `services/README.md`, `.env.example` | changed | Document `PERMIT_BULK_DIR_<COUNTY>` and permit routing | Same as above |
| `tests/cobb-permit-adapters.test.mjs`, `tests/cobb-capture-bulk-harvest.test.mjs`, `tests/build-permit-group.test.mjs`, `tests/fixtures/permit-group/fixture.json` | added | Tests for the above. The fixture is synthetic | |

`scripts/register-services.mjs`, `bin/reconcile-county.mjs`, `services/publish.ts`,
`services/parcel.ts` and the rest of `services/lib/` ran unchanged from `9441b07`, so they are
not copied here.

## Candidates for a team-kit pull request

These would help every county. None is in the kit as of 0.213.0:

- the vendor modules `cloudpermit.mjs`, `civicplus-xlsx-reports.mjs` and
  `accela-gis-extract.mjs`, with their profile schema keys and tests;
- the Accela login-gate and Cloudflare-denial detection in `accela.mjs`;
- `digits-11` (fixed-digit) parcel identifiers in `normalization.mjs`;
- `services/permits-app.ts`, which puts the permit pass in its own deployment;
- the explicit-evidence linking in `seed-link.mjs` and `situs-match.mjs`, merged with the kit's
  later `address-link.mjs`;
- routing from any seed column in `writeEligibility`, instead of the fill in `enqueue-permits.ts`.
