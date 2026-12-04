// Build Transform v2 inputs from saved Sacramento API samples, run handler.js through the
// offline harness, write each property bundle, and run the lexicon pre-check.
//
// usage: node run-samples.mjs --samples <dir-of-<apn>/{public,values,building}.json>
//                             --out <dir> --manifest <lexicon manifest.json> --schema-cache <dir>
// Each sample dir holds the byte-preserved responses saved by the discovery probe; the request
// for each is the fixed public endpoint below (the same requests capture.mjs makes).

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildCaptureFiles } from "../capture/capture-files.mjs";
import { API_BASE } from "../capture/assessor-api.mjs";
import { runTransformV2 } from "./v2-harness.mjs";
import { createSchemaStore, precheckBundle } from "./lexicon-precheck.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    samples: { type: "string" }, out: { type: "string" }, manifest: { type: "string" }, "schema-cache": { type: "string" },
  },
});
for (const k of ["samples", "out", "manifest", "schema-cache"]) if (!args[k]) throw new Error(`--${k} is required`);

const manifest = JSON.parse(readFileSync(args.manifest, "utf8"));
const store = createSchemaStore(args["schema-cache"], manifest);
const groupCid = manifest.County.ipfsCid;
const groupSchema = await store.get(groupCid);
const handlerPath = path.join(here, "..", "transform", "handler.js");

const summary = [];
for (const apn of readdirSync(args.samples).sort()) {
  const dir = path.join(args.samples, apn);
  if (!existsSync(path.join(dir, "public.json"))) continue;
  const raw = (f) => readFileSync(path.join(dir, f), "utf8");
  const capture = {
    Parcel: { source_http_request: { method: "GET", url: `${API_BASE}/parcels/public/${apn}` }, raw: raw("public.json"), response: JSON.parse(raw("public.json")) },
    AssessedValues: { source_http_request: { method: "GET", url: `${API_BASE}/parcels/${apn}/assessmentvaluescurrentyear` }, raw: raw("values.json"), response: JSON.parse(raw("values.json")) },
    BuildingCharacteristics: { source_http_request: { method: "GET", url: `${API_BASE}/parcels/${apn}/buildingcharacteristics` }, raw: raw("building.json"), response: JSON.parse(raw("building.json")) },
  };
  const values = capture.AssessedValues.response;
  if (!values || values.ParcelNumber === null) {
    summary.push({ apn, status: "dead", reason: "not-on-current-roll (capture plug-in would record dead)" });
    continue;
  }
  const inputDir = path.join(args.out, "input", apn);
  rmSync(inputDir, { recursive: true, force: true });
  for (const [name, content] of Object.entries(buildCaptureFiles({ apn, capture, capturedAt: "sample" }))) {
    mkdirSync(path.dirname(path.join(inputDir, name)), { recursive: true });
    writeFileSync(path.join(inputDir, name), content);
  }
  try {
    const { files, warnings } = await runTransformV2(inputDir, handlerPath, groupSchema, { groupCid });
    const outDir = path.join(args.out, "transformed", apn, "data");
    rmSync(path.dirname(outDir), { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    for (const [name, obj] of Object.entries(files)) writeFileSync(path.join(outDir, name), JSON.stringify(obj, null, 2));
    const check = await precheckBundle(files, store);
    const prop = files["property.json"];
    summary.push({
      apn, status: check.errors.length ? "precheck-errors" : "ok", files: Object.keys(files).length,
      property_type: prop.property_type, usage: prop.property_usage_type, warnings, errors: check.errors,
    });
  } catch (error) {
    summary.push({ apn, status: "transform-error", error: error.message });
  }
}
writeFileSync(path.join(args.out, "summary.json"), JSON.stringify(summary, null, 2));
for (const s of summary) {
  console.log(`${s.apn} ${s.status} ${s.files ?? ""} ${s.property_type ?? ""} ${s.usage ?? ""} ${s.reason ?? s.error ?? ""}`);
  for (const w of s.warnings ?? []) console.log(`   warn: ${w}`);
  for (const e of (s.errors ?? []).slice(0, 12)) console.log(`   ERR: ${e}`);
}
const bad = summary.filter((s) => s.status !== "ok" && s.status !== "dead");
console.log(`\n${summary.length} samples, ${summary.filter((s) => s.status === "ok").length} ok, ${summary.filter((s) => s.status === "dead").length} dead, ${bad.length} failing`);
process.exitCode = bad.length ? 1 : 0;
