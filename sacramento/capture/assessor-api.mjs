// Sacramento County Assessor Parcel Viewer JSON API (plain HTTP, no browser).
//
// The public Assessor Parcel Viewer (https://assessorparcelviewer.saccounty.gov/jsviewer/assessor.html)
// reads three anonymous JSON endpoints per parcel. This module fetches them one at a time,
// proves readiness from content (never from HTTP status), and returns the capture in the
// Elephant CLI multi-request-flow output shape:
//   { <key>: { source_http_request, response } }
// so the county scripts read it as `input.json` exactly as a `prepare --multi-request-flow-file`
// capture would be read.
//
// Source behaviour measured 2026-11-30 from a Canadian residential egress:
// - ~85 ms p50 per request with one worker; 20 parcels x 4 endpoints passed sequentially.
// - An F5 BIG-IP ASM policy fronts the host. A 4-worker burst right after that run was
//   rejected with HTTP 200 + an HTML "Request Rejected ... support ID" page, for every
//   request (including a single curl) for at least several minutes. Treat that page as a
//   retryable source refusal, never as data, and keep requests serialized and paced.

export const API_BASE = "https://assessorparcelviewer.saccounty.gov/GISWebService/api/gisapps";

/** Request keys in capture order. Each becomes one entry of the capture JSON. */
export const ENDPOINTS = [
  { key: "Parcel", path: (apn) => `parcels/public/${apn}` },
  { key: "AssessedValues", path: (apn) => `parcels/${apn}/assessmentvaluescurrentyear` },
  { key: "BuildingCharacteristics", path: (apn) => `parcels/${apn}/buildingcharacteristics` },
];

/** Headers sent to the source. Never copied into source_http_request (lexicon allows content-type only). */
export const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://assessorparcelviewer.saccounty.gov/jsviewer/assessor.html",
};

/** The county APN is 14 digits, kept as text (leading zeros matter: 023-0135-003-0000). */
export const APN_PATTERN = /^\d{14}$/;

export class SourceRefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = "SourceRefusedError";
    this.retryable = true;
  }
}

/** F5 ASM rejection page served with HTTP 200. */
export function isWafRejection(body) {
  return typeof body === "string" && /<title>\s*Request Rejected\s*<\/title>/i.test(body);
}

function parseJson(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, value: text };
  }
}

/**
 * A global pacer shared by every capture in this process: at most one request per
 * `minIntervalMs`, whatever the Restate concurrency is. Default comes from
 * SACRAMENTO_MIN_REQUEST_INTERVAL_MS (fallback 3000 ms: the pace the pilot ran clean at; 1.5-2 s
 * passed short benchmarks, 1 s and 0.4 s tripped the F5 WAF) until a sustained benchmark proves more.
 */
export function createPacer(minIntervalMs) {
  let next = 0;
  let chain = Promise.resolve();
  return function pace() {
    const turn = chain.then(async () => {
      const now = Date.now();
      const wait = Math.max(0, next - now);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      next = Date.now() + minIntervalMs;
    });
    chain = turn.catch(() => {});
    return turn;
  };
}

/**
 * Fetch and verify one parcel.
 *
 * @returns {{status:"captured", capture:object} | {status:"dead", reason:string}}
 * @throws SourceRefusedError (retryable) on WAF rejection, 429/5xx, network failure,
 *         or an unparseable / non-matching body; the Parcel step retries with backoff.
 */
export async function fetchParcel(apn, { fetchImpl = fetch, pace = async () => {}, signal } = {}) {
  if (!APN_PATTERN.test(apn)) {
    // A malformed seed id is a configuration bug, not a gone parcel: fail loud.
    throw new Error(`Sacramento APN must be 14 digits as text, got ${JSON.stringify(apn)}`);
  }
  const capture = {};
  for (const endpoint of ENDPOINTS) {
    await pace();
    const url = `${API_BASE}/${endpoint.path(apn)}`;
    let response;
    try {
      response = await fetchImpl(url, { headers: REQUEST_HEADERS, signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new SourceRefusedError(`network error on ${endpoint.key}: ${error.message}`);
    }
    const text = await response.text();
    if (isWafRejection(text)) {
      throw new SourceRefusedError(`WAF rejected ${endpoint.key} (F5 "Request Rejected" page, HTTP ${response.status})`);
    }
    if (response.status === 429 || response.status >= 500) {
      throw new SourceRefusedError(`HTTP ${response.status} on ${endpoint.key}`);
    }
    if (response.status === 404 || response.status === 410) {
      return { status: "dead", reason: `gone-at-source: HTTP ${response.status} on ${endpoint.key}` };
    }
    const parsed = parseJson(text);
    if (!parsed.ok) {
      throw new SourceRefusedError(`non-JSON body on ${endpoint.key} (HTTP ${response.status}, ${text.length} bytes)`);
    }
    capture[endpoint.key] = {
      source_http_request: { method: "GET", url },
      response: parsed.value,
      raw: text, // byte-preserved body; this is what the capture ZIP stores
      http_status: response.status,
    };
    if (endpoint.key === "Parcel") {
      const parcel = parsed.value;
      if (parcel === null) {
        // The API answers `null` for an APN it does not hold (verified on non-matching ids).
        return { status: "dead", reason: "not-on-assessor-api: Parcel endpoint returned null" };
      }
      if (parcel.APN !== apn) {
        throw new SourceRefusedError(`Parcel endpoint echoed APN ${parcel.APN}, expected ${apn}`);
      }
    }
    if (endpoint.key === "AssessedValues") {
      const values = parsed.value;
      if (!values || values.ParcelNumber === null || values.RollYear === null) {
        // New parcels (TAX_ROLL_STATUS CREATE_PENDING) have no roll value yet.
        return { status: "dead", reason: "not-on-current-roll: AssessedValues has no ParcelNumber/RollYear" };
      }
      if (values.ParcelNumber !== apn) {
        throw new SourceRefusedError(`AssessedValues echoed ${values.ParcelNumber}, expected ${apn}`);
      }
    }
  }
  return { status: "captured", capture };
}
