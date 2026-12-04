// Sacramento County capture plug-in for `Parcel.process` (see county-appraisal-onboarding).
//
// Why a plug-in instead of `elephant-cli prepare --multi-request-flow-file`:
// - prepare fires every request of a flow in parallel; the source's F5 WAF rejected a
//   burst, so requests here are serialized and paced process-wide;
// - the WAF answers HTTP 200 with an HTML rejection page, which prepare would store as data;
// - readiness is proved from content (the APN echoed back), and parcels the source does not
//   hold are recorded dead with a reason instead of being transformed into empty records.
//
// Output: a Transform v2 input ZIP (address.json, parcel.json, captures.json, captures/*.json)
// consumed by counties/sacramento/transform-v2.zip (handler.js).

import { buildCaptureFiles } from "./capture-files.mjs";
import { createPacer, fetchParcel } from "./assessor-api.mjs";

const intervalMs = Number(process.env.SACRAMENTO_MIN_REQUEST_INTERVAL_MS ?? 3000);
const pace = createPacer(Number.isFinite(intervalMs) && intervalMs >= 0 ? intervalMs : 3000);

export async function capture(input, ctx) {
  const apn = String(input.source_identifier ?? input.parcel_id);
  const result = await fetchParcel(apn, { pace, signal: ctx?.signal });
  if (result.status !== "captured") return result;

  const { default: AdmZip } = await import("adm-zip");
  const zip = new AdmZip();
  const files = buildCaptureFiles({
    apn,
    capture: result.capture,
    situsAddress: input.situs_address ?? input.extra?.situs_address ?? null,
    capturedAt: new Date().toISOString(),
  });
  for (const [name, content] of Object.entries(files)) {
    zip.addFile(name, Buffer.from(content, "utf8"));
  }
  zip.writeZip(input.dest);
  return { status: "captured" };
}
