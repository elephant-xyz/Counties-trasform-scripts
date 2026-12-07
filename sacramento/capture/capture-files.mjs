// Builds the Transform v2 input files for one Sacramento parcel from a verified capture.
// Pure function (no I/O) so it is testable without network or adm-zip.

import { createHash } from "node:crypto";

/** capture key -> v2 capture name (snake/kebab names read by handler.js) */
export const CAPTURE_NAMES = {
  Parcel: "parcel",
  AssessedValues: "assessed_values",
  BuildingCharacteristics: "building_characteristics",
};

function situsFromParcel(parcel) {
  const line1 = String(parcel?.SitusAddress1 ?? "").replace(/\s+/g, " ").trim();
  const line2 = String(parcel?.SitusAddress2 ?? "").replace(/\s+/g, " ").trim();
  if (!line1) return null; // parcels without a situs street address stay null, never invented
  return line2 ? `${line1}, ${line2}` : line1;
}

/**
 * @param {{apn:string, capture:Record<string,{source_http_request:object, raw:string, response:any, http_status?:number}>,
 *          situsAddress?:string|null, capturedAt:string}} args
 * @returns {Record<string,string>} zip entry name -> utf8 content
 */
export function buildCaptureFiles({ apn, capture, situsAddress = null, capturedAt }) {
  const parcelCapture = capture.Parcel;
  if (!parcelCapture) throw new Error("capture is missing the Parcel request");
  const parcelRequest = parcelCapture.source_http_request;
  const files = {};
  const manifest = { version: 1, source: "sacramento-assessor-parcel-viewer-api", captured_at: capturedAt, captures: [] };
  for (const [key, entry] of Object.entries(capture)) {
    const name = CAPTURE_NAMES[key];
    if (!name) throw new Error(`unknown capture key ${key}`);
    const path = `captures/${name}.json`;
    files[path] = entry.raw;
    manifest.captures.push({
      name,
      path,
      source_http_request: entry.source_http_request,
      http_status: entry.http_status ?? null,
      sha256: createHash("sha256").update(entry.raw, "utf8").digest("hex"),
      bytes: Buffer.byteLength(entry.raw, "utf8"),
    });
  }
  files["captures.json"] = `${JSON.stringify(manifest, null, 2)}\n`;
  files["parcel.json"] = `${JSON.stringify(
    { source_http_request: parcelRequest, request_identifier: apn, parcel_identifier: apn },
    null,
    2,
  )}\n`;
  files["address.json"] = `${JSON.stringify(
    {
      source_http_request: parcelRequest,
      request_identifier: apn,
      county_name: "Sacramento",
      unnormalized_address: situsFromParcel(parcelCapture.response) ?? situsAddress ?? null,
    },
    null,
    2,
  )}\n`;
  return files;
}
