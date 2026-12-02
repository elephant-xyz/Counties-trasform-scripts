import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import {
  createStablePermitId,
  normalizedPermitRecordSchema,
} from "../contracts.mjs";
import { PermitSourceError, assertUsableResponse } from "../errors.mjs";
import { PermitHttpClient } from "../http.mjs";
import {
  isRoofPermit,
  normalizeParcelIdentifierForFormat,
  normalizeSourcePayload,
  tryNormalizeParcelIdentifier,
} from "../normalization.mjs";
import { atomicWriteJson } from "../storage.mjs";

/**
 * Cloudpermit public-records vendor module.
 *
 * The public search is one anonymous JSON command,
 * `POST /api/command/public-records/search-applications`, scoped by a
 * domain group (municipality). It returns list-level fields only: record id,
 * address, parcel ("property/id"), point, created ("Submitted" in the UI),
 * permit type and workflow state. There is no anonymous detail endpoint, no
 * contractor, and no valuation.
 *
 * The UI's parcel filter is a polygon intersection (address/search returns the
 * parcel polygon, then the search is spatial), so it can return permits filed
 * against neighbouring parcels. This module therefore enumerates the whole
 * domain group once and links a record to a requested parcel only when the
 * record's own printed parcel equals it exactly.
 */

const SEARCH_PATH = "/api/command/public-records/search-applications";
const PERMIT_TYPE_LABELS = Object.freeze({
  "permit-type/B": "Building Permit",
  "permit-type/P": "Planning Approval",
});

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  brand: z.string().min(1),
  domainGroupId: z.string().min(1),
  permitTypes: z
    .array(z.string().min(1))
    .min(1)
    .default(["permit-type/P", "permit-type/B"]),
  normalizedPermitTypes: z
    .array(z.string().min(1))
    .min(1)
    .default(["permit-type/B"]),
  bulkPageSize: z.number().int().min(1).max(2000).default(500),
  maximumResultRecords: z.number().int().min(1).max(10000).default(10000),
  countyKey: z.string().min(1).optional(),
  countyName: z.string().min(1).optional(),
  parcelIdentifierFormat: z
    .enum(["duval-re", "broward-folio", "digits-11"])
    .default("digits-11"),
  historyBoundary: z.string().min(1).optional(),
  detailFingerprintVersion: z.string().min(1).default("cloudpermit-list-v1"),
});

const snapshotCache = new Map();

function text(value) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

/** Local calendar date (agency time zone) of an ISO instant. */
export function localDate(isoInstant, timeZone = "America/New_York") {
  if (!isoInstant) return null;
  const instant = new Date(isoInstant);
  if (Number.isNaN(instant.valueOf())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function cloudpermitSearchBody(config, { skip, limit }) {
  // Transit-JSON, the request encoding the public-records UI sends. Sorting
  // ascending by submission keeps earlier pages stable while new records land.
  return JSON.stringify([
    "^ ",
    "~:domain-group-id",
    config.domainGroupId,
    "~:permit-types",
    ["~#set", config.permitTypes.map((type) => `~:${type}`)],
    "~:skip",
    skip,
    "~:limit",
    limit,
    "~:sort-condition",
    ["~:submitted", "~:asc"],
  ]);
}

export function cloudpermitSearchUrl(config) {
  return new URL(SEARCH_PATH, config.baseUrl).toString();
}

export function cloudpermitPublicUrl(config) {
  return new URL(`/${config.brand}/public-records`, config.baseUrl).toString();
}

/**
 * Enumerate every public record of the domain group. Fails closed when the
 * union of pages disagrees with the reported total or repeats a record id.
 */
export async function fetchCloudpermitSnapshot(
  config,
  { client = new PermitHttpClient({ minimumDelayMs: 0 }), clock = Date.now } = {},
) {
  const url = cloudpermitSearchUrl(config);
  const pages = [];
  const results = [];
  let totalCount = null;
  for (let skip = 0; ; skip += config.bulkPageSize) {
    const body = cloudpermitSearchBody(config, {
      skip,
      limit: config.bulkPageSize,
    });
    const startedAt = clock();
    const response = await client.request(url, {
      method: "POST",
      headers: {
        "content-type": "application/transit+json",
        accept: "application/json",
        referer: cloudpermitPublicUrl(config),
      },
      body,
    });
    const raw = await response.text();
    assertUsableResponse(response, raw);
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new PermitSourceError("Cloudpermit returned malformed JSON", {
        classification: "permanent",
        code: "malformed_json",
        status: response.status,
        cause: error,
      });
    }
    if (
      !Number.isInteger(parsed?.["total-count"]) ||
      !Array.isArray(parsed?.results)
    ) {
      throw new PermitSourceError(
        "Cloudpermit search response lost total-count/results",
        { classification: "permanent", code: "cloudpermit_contract_changed" },
      );
    }
    totalCount ??= parsed["total-count"];
    pages.push({
      skip,
      limit: config.bulkPageSize,
      requestBody: body,
      status: response.status,
      bytes: Buffer.byteLength(raw),
      sha256: sha256(raw),
      reportedTotal: parsed["total-count"],
      resultCount: parsed.results.length,
      elapsedMs: clock() - startedAt,
      raw,
    });
    results.push(...parsed.results);
    if (results.length > config.maximumResultRecords) {
      throw new PermitSourceError(
        `Cloudpermit returned more than ${config.maximumResultRecords} records`,
        { classification: "permanent", code: "cloudpermit_result_limit" },
      );
    }
    if (parsed.results.length < config.bulkPageSize) break;
  }
  const ids = results.map((item) => item.id);
  if (new Set(ids).size !== ids.length) {
    throw new PermitSourceError("Cloudpermit pages repeated a record id", {
      classification: "transient",
      code: "cloudpermit_duplicate_ids",
    });
  }
  if (results.length !== totalCount) {
    throw new PermitSourceError(
      `Cloudpermit reported ${totalCount} records but ${results.length} were enumerated`,
      { classification: "transient", code: "cloudpermit_reconciliation_mismatch" },
    );
  }
  return {
    fetchedAt: new Date(clock()).toISOString(),
    url,
    totalCount,
    pages,
    results,
  };
}

export function cloudpermitSourceParcel(config, item) {
  const printed = item?.["property/id"] ?? null;
  return {
    printed,
    normalized: tryNormalizeParcelIdentifier(
      config.parcelIdentifierFormat,
      printed,
    ),
  };
}

export function normalizeCloudpermitRecord(
  item,
  {
    config,
    jurisdiction,
    requestedParcelIdentifier,
    requestedPropertyId = null,
    snapshot = null,
  },
) {
  const countyKey = config.countyKey ?? "unknown";
  const permitType = item["workspace/permit-type"] ?? null;
  const state = text(String(item["domain/state"] ?? "").replace(/^.*\//, ""));
  const sourceParcel = cloudpermitSourceParcel(config, item);
  if (sourceParcel.normalized !== requestedParcelIdentifier) {
    throw new PermitSourceError(
      "Cloudpermit record parcel differs from the requested parcel",
      { classification: "permanent", code: "cloudpermit_parcel_mismatch" },
    );
  }
  const typeLabel = PERMIT_TYPE_LABELS[permitType] ?? text(permitType);
  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({
      countyKey,
      jurisdictionKey: jurisdiction.key,
      sourceRecordId: item.id,
    }),
    property_id: requestedPropertyId,
    parcel_identifier: requestedParcelIdentifier,
    permit_number: text(item.id),
    improvement_type: typeLabel,
    improvement_status: state,
    improvement_action: null,
    permit_issue_date: null,
    // "created" is the column the public UI labels "Submitted".
    application_received_date: localDate(item.created),
    final_inspection_date: null,
    permit_close_date: null,
    completion_date: null,
    expiration_date: null,
    opened_date: null,
    source_system: config.sourceSystem,
    county_name: config.countyName ?? null,
    project_description: null,
    description: null,
    estimated_job_value: null,
    fee: null,
    countyKey,
    jurisdictionKey: jurisdiction.key,
    sourceRecordId: item.id,
    sourceUrl: cloudpermitSearchUrl(config),
    requestedParcelIdentifier,
    requestedPropertyId,
    workAddress: text(item["address/full-address"]),
    isRoofPermit: isRoofPermit(typeLabel),
    contractors: [],
    inspections: [],
    relatedRecords: [],
    sourcePayload: normalizeSourcePayload({
      sourceItem: item,
      sourceParcelIdentifier: sourceParcel.printed,
      dateLabels: {
        application_received_date:
          "created (public UI column 'Submitted'), converted to America/New_York date",
      },
      publicSearchPage: cloudpermitPublicUrl(config),
      domainGroupId: config.domainGroupId,
      snapshotFetchedAt: snapshot?.fetchedAt ?? null,
      snapshotSha256: snapshot?.sha256 ?? null,
      contractorDetailCapability: "not-exposed",
      detailFingerprintVersion: config.detailFingerprintVersion,
    }),
  });
}

async function readSnapshotFile(snapshotPath) {
  const parsed = JSON.parse(await readFile(snapshotPath, "utf8"));
  if (!Array.isArray(parsed?.results)) {
    throw new PermitSourceError("Cloudpermit snapshot file has no results", {
      classification: "permanent",
      code: "cloudpermit_snapshot_invalid",
    });
  }
  return parsed;
}

export function createCloudpermitAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  const cacheKey = `${config.baseUrl}|${config.domainGroupId}|${config.permitTypes.join(",")}`;
  const snapshotPath = options.bulkSnapshotDir
    ? path.join(options.bulkSnapshotDir, jurisdiction.key, "snapshot.json")
    : null;

  async function snapshot() {
    if (!snapshotCache.has(cacheKey)) {
      snapshotCache.set(
        cacheKey,
        (snapshotPath
          ? readSnapshotFile(snapshotPath)
          : fetchCloudpermitSnapshot(config, {
              client: options.httpClient,
            }).then((value) => ({
              fetchedAt: value.fetchedAt,
              totalCount: value.totalCount,
              sha256: sha256(JSON.stringify(value.results)),
              results: value.results,
            }))
        ).catch((error) => {
          snapshotCache.delete(cacheKey);
          throw error;
        }),
      );
    }
    return snapshotCache.get(cacheKey);
  }

  return {
    key: "cloudpermit",
    async probe() {
      const client = options.httpClient ?? new PermitHttpClient({ minimumDelayMs: 0 });
      const response = await client.request(cloudpermitSearchUrl(config), {
        method: "POST",
        headers: {
          "content-type": "application/transit+json",
          accept: "application/json",
        },
        body: cloudpermitSearchBody(config, { skip: 0, limit: 1 }),
      });
      const raw = await response.text();
      assertUsableResponse(response, raw);
      return {
        status: "ready",
        ok: true,
        reportedTotal: JSON.parse(raw)["total-count"],
      };
    },

    async searchParcel(rawParcelIdentifier, request = {}) {
      const parcelIdentifier = normalizeParcelIdentifierForFormat(
        config.parcelIdentifierFormat,
        rawParcelIdentifier,
      );
      const current = await snapshot();
      const matches = current.results.filter(
        (item) =>
          config.normalizedPermitTypes.includes(item["workspace/permit-type"]) &&
          cloudpermitSourceParcel(config, item).normalized === parcelIdentifier,
      );
      const references = matches.map((item) => ({
        sourceRecordId: item.id,
        recordNumber: item.id,
        detailUrl: cloudpermitSearchUrl(config),
        item,
        snapshot: { fetchedAt: current.fetchedAt, sha256: current.sha256 },
        requestedParcelIdentifier: parcelIdentifier,
        requestedPropertyId: request.requestedPropertyId ?? null,
      }));
      return Object.assign(references, {
        reconciliation: {
          reported: references.length,
          extracted: references.length,
          snapshotTotal: current.totalCount,
        },
      });
    },

    async fetchPermitDetail(reference) {
      return normalizeCloudpermitRecord(reference.item, {
        config: {
          ...config,
          countyKey: config.countyKey ?? options.countyKey,
          countyName: config.countyName ?? options.countyName,
        },
        jurisdiction,
        requestedParcelIdentifier: reference.requestedParcelIdentifier,
        requestedPropertyId: reference.requestedPropertyId,
        snapshot: reference.snapshot,
      });
    },

    /**
     * Enumerate the whole domain group and write immutable raw pages plus a
     * snapshot under `<outputDir>/<jurisdiction>/`.
     */
    async bulkSnapshot({ outputDir }) {
      const fetched = await fetchCloudpermitSnapshot(config, {
        client: options.httpClient,
      });
      const dir = path.join(outputDir, jurisdiction.key);
      for (const page of fetched.pages) {
        await atomicWriteJson(
          path.join(dir, "raw", `search-skip-${String(page.skip).padStart(6, "0")}.json`),
          {
            request: {
              method: "POST",
              url: fetched.url,
              contentType: "application/transit+json",
              accept: "application/json",
              body: page.requestBody,
            },
            status: page.status,
            bytes: page.bytes,
            sha256: page.sha256,
            elapsedMs: page.elapsedMs,
            body: page.raw,
          },
        );
      }
      const snapshotValue = {
        fetchedAt: fetched.fetchedAt,
        url: fetched.url,
        totalCount: fetched.totalCount,
        sha256: sha256(JSON.stringify(fetched.results)),
        pages: fetched.pages.map(({ raw: _raw, ...page }) => page),
        results: fetched.results,
      };
      await atomicWriteJson(path.join(dir, "snapshot.json"), snapshotValue);
      snapshotCache.set(cacheKey, Promise.resolve(snapshotValue));
      return {
        snapshot: snapshotValue,
        sourceRecords: fetched.results.map((item) => {
          const parcel = cloudpermitSourceParcel(config, item);
          return {
            sourceRecordId: item.id,
            permitType: item["workspace/permit-type"] ?? null,
            normalizable: config.normalizedPermitTypes.includes(
              item["workspace/permit-type"],
            ),
            sourceParcelPrinted: parcel.printed,
            sourceParcelNormalized: parcel.normalized,
            item,
          };
        }),
        normalize: (sourceRecord, requestedParcelIdentifier) =>
          normalizeCloudpermitRecord(sourceRecord.item, {
            config,
            jurisdiction,
            requestedParcelIdentifier,
            snapshot: { fetchedAt: snapshotValue.fetchedAt, sha256: snapshotValue.sha256 },
          }),
      };
    },
  };
}
