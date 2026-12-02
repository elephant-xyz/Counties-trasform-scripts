// Push the county-coverage local inputs after a run that changes them, so the hourly County coverage
// workflow (prismteam-ai/meet-backfill-progress-report) sees new mined counts without anyone running the
// exporter by hand. Called at the end of `node convert.mjs <county> --full` and `node repair-job.mjs <county>`.
//
// Best effort: it never fails or delays a conversion beyond its own two-minute limit. The exporter pushes
// only when the inputs changed, to the county-coverage-inputs branch, which nothing deploys from.
//   COUNTY_COVERAGE_EXPORTER  path to export_local_inputs.py (default: the report repo next to this one)
//   COUNTY_COVERAGE_PUSH=0    skip the push (dry runs, tests)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';

const EXPORTER = process.env.COUNTY_COVERAGE_EXPORTER ?? '';

export function pushCoverageInputs(reason) {
  if (process.env.COUNTY_COVERAGE_PUSH === '0') return 'skipped (COUNTY_COVERAGE_PUSH=0)';
  if (!existsSync(EXPORTER)) {
    console.warn(`county coverage: not pushed, exporter not found at ${EXPORTER}`);
    return 'skipped (no exporter)';
  }
  const r = spawnSync('python3', ['-I', EXPORTER, '--push'], { encoding: 'utf8', timeout: 120_000 });
  const last = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').pop() || (r.error?.message ?? `exit ${r.status}`);
  console.log(`county coverage (${reason}): ${last}`);
  return last;
}
