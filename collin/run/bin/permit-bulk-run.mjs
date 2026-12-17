// Wrapper: the kit's bin/permit-bulk.mjs skips main() when its path has spaces.
import { pathToFileURL } from "node:url";
const kit = process.env.KIT_RUNTIME;
const { main } = await import(pathToFileURL(`${kit}/bin/permit-bulk.mjs`).href);
const { BulkSourceStop } = await import(pathToFileURL(`${kit}/src/permits/bulk/polite-fetch.mjs`).href);
main(process.argv.slice(2)).then(
  (r) => process.stdout.write(`${JSON.stringify(r, null, 2)}\n`),
  (e) => { process.stderr.write(`${e.stack || e.message}\n`); process.exitCode = e instanceof BulkSourceStop ? 3 : 1; },
);
