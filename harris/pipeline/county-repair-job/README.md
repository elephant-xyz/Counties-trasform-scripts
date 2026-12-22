# Runner steps of the retired county-repair-job repo

The County group (Atlas PRs 161 and 189) and permit builds v1 and v3 (Atlas PRs 165 and 216) were converted
and published with the generic runner of `prismteam-ai/county-repair-job` (archived; these files are from its
`main` at commit `8ea2b25`). Only the steps Harris used are saved here:

| File | Step |
|---|---|
| `convert.mjs` | `node convert.mjs harris-tx --sample 25` / `--full`: run the county's transform, then `elephant-cli` validate, hash, validate CAR and export-tables |
| `publish.mjs` | `node publish.mjs harris-tx --apply`: upload the archive and tables to Filebase, check the pins, open the draft Atlas pull request |
| `import-dag.mjs`, `import-tables.mjs` | The uploaders `publish.mjs` calls for a large archive and its tables |
| `coverage-push.mjs` | Imported by `convert.mjs`; does nothing unless `COUNTY_COVERAGE_EXPORTER` is set |
| `config/counties.json`, `config/transforms.json` | The Harris entries of the runner's configuration, as they were |
| `package.json` | The runner's dependencies |

They expect the layout of that repo and are not runnable from this folder as it stands:

- `transforms/<slug>/transform.mjs` and `config/` next to `convert.mjs` (here: `../../transform/`, `config/`);
- `repair/<slug>/` work folders next to it (source, converted output, publish records);
- `pick-sample.mjs` (sampling for counties with a submission; not used by Harris, whose transform samples itself);
- `atlas-upstream/scripts/` (`transfer-roots.mjs`, `filebase.mjs`, `s3.mjs`, `gateways.mjs`): a copy of the
  `scripts/` folder of `elephant-xyz/atlas` at commit `2ca94f3` (branch `publish-s3-car-import`, Atlas PR 131).
  It is not copied here; take it from Atlas.

The work machine had uncommitted changes to `convert.mjs`, `publish.mjs`, `import-dag.mjs` and
`import-tables.mjs` when the repo was retired (for example `EXPORT_CLI`, a second `elephant-cli` build used
only for export-tables on archives with more than 2^24 blocks). Their base commits are not in the archived
repo, so they could not be applied and are not here.

Changes made for this repo: locations and the git identity are read from the environment (see the Settings
table in `../../README.md`); nothing else was changed.

The full County conversion ran through `repair/harris-tx/scripts/run-convert.mjs --full` (the same steps with
a bigger heap). That script was never committed and was not found.
