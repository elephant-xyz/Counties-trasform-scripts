#!/usr/bin/env node
// Cobb County GA Superior Court Clerk (Landmark Web) mortgage-record harvester (unit recorder-cobb-harvest).
import { run } from "../wc-lib/runner.mjs";
import { site } from "./site.mjs";

run(site).catch((e) => {
  console.error("fatal", e?.stack ?? e);
  process.exit(1);
});
