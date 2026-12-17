#!/usr/bin/env node
// Gwinnett County, GA permits v4b = v4 (transforms/gwinnett-ga-permits-v4/transform.mjs) plus ACA status Closed (--aca-closed)
// and the county Septic Tank Records layer (<source dir>/septic). Both carry their own source label
// (by_jurisdiction / links.ndjson.gz jurisdiction: unincorporated-aca-closed, county-septic) so they can be counted or removed.
// Usage: node transform.mjs <source dir> <out-dir> [--sample N]
import { execFileSync } from 'node:child_process';
execFileSync('node', [`--max-old-space-size=8192`, `${import.meta.dirname}/../gwinnett-ga-permits-v4/transform.mjs`, ...process.argv.slice(2), '--aca-closed'], { stdio: 'inherit', maxBuffer: 1 << 28 });
