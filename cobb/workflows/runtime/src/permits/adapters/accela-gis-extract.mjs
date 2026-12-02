import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import {
  createStablePermitId,
  normalizedPermitRecordSchema,
} from "../contracts.mjs";
import { PermitSourceError } from "../errors.mjs";
import {
  isRoofPermit,
  normalizeSourcePayload,
  tryNormalizeParcelIdentifier,
} from "../normalization.mjs";
import { linkParcelWithPinFallback, linkUniqueSitus } from "../seed-link.mjs";
import { parseSitusParts } from "../situs-match.mjs";
import { atomicWriteJson } from "../storage.mjs";

/**
 * County GIS extract of Accela permit data (first user: Cobb County, GA
 * `comdev/Accela_PermitsDashboard` and `Accela_Permits_PrevYr` FeatureServer
 * layers). The extract is downloaded out of band (the county GIS host is
 * reachable only through an operator-approved egress) as JSONL, one feature
 * attribute record per line, plus `summary.json` naming each layer URL. This
 * module never fetches; it reads the extract and records each file's sha256.
 *
 * Layer kinds:
 * - `permits`: one row per issued permit (duplicates per unit possible),
 *   keyed by PermitNo, with ParcelNo.
 * - `permit-inspections`: building inspections keyed by PermitNo + ParcelNo.
 * - `code-cases` / `erosion-cases`: Code Enforcement and site-plan erosion
 *   inspections (CODE-/SPR- case ids). Not building permits; kept separate.
 * - `prior-year-mixed`: one year of permits and inspections of every kind,
 *   address only, no PermitNo and no ParcelNo. Linked only on an exact unique
 *   situs; permit rows are keyed by layer OBJECTID because no permit number
 *   is published.
 *
 * Dates: `DateIssued` is a date-only field stored at 00:00 UTC, so it keeps
 * its UTC calendar date. `InspDate` and `G6_COMPL_DD` are timestamps and are
 * dated in the agency time zone. Raw epoch values stay in the payload.
 */

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const layerSchema = z.object({
  key: z.string().min(1),
  url: z.string().url(),
  kind: z.enum(["permits", "permit-inspections", "code-cases", "erosion-cases", "prior-year-mixed"]),
});

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  extractDir: z.string().min(1),
  extractLayers: z.array(layerSchema).min(1),
  countyKey: z.string().min(1).optional(),
  countyName: z.string().min(1).optional(),
  parcelIdentifierFormat: z
    .enum(["duval-re", "broward-folio", "digits-11"])
    .default("digits-11"),
  historyBoundary: z.string().min(1).optional(),
  timeZone: z.string().min(1).default("America/New_York"),
  detailFingerprintVersion: z.string().min(1).default("accela-gis-extract-v1"),
});

const PRIOR_YEAR_PERMIT_SOURCES = Object.freeze({
  Res_Permits: "Residential",
  Comm_Permits: "Commercial",
  Multiunit_Permits: "Multi-Unit",
});

function text(value) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

function distinct(values) {
  return [...new Set(values.filter((value) => value !== null && value !== undefined && value !== ""))];
}

export function utcDate(epochMs) {
  if (typeof epochMs !== "number" || !Number.isFinite(epochMs)) return null;
  return new Date(epochMs).toISOString().slice(0, 10);
}

export function zonedDate(epochMs, timeZone = "America/New_York") {
  if (typeof epochMs !== "number" || !Number.isFinite(epochMs)) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(epochMs))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function layerQueryUrl(layerUrl, where) {
  const url = new URL(`${layerUrl.replace(/\/+$/, "")}/query`);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", "*");
  url.searchParams.set("f", "json");
  return url.toString();
}

function sqlString(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function printedAddress(item) {
  const number = Number(item.StreetNo);
  return text(
    [number > 0 ? String(number) : null, item.StreetName, item.StreetType].filter(Boolean).join(" "),
  );
}

export function itemSitus(item) {
  return parseSitusParts({ number: item.StreetNo, name: item.StreetName, type: item.StreetType });
}

async function readLayer(filePath) {
  const hash = createHash("sha256");
  const rows = [];
  const stream = createReadStream(filePath);
  stream.on("data", (chunk) => hash.update(chunk));
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim()) rows.push(JSON.parse(line));
  }
  return { rows, sha256: hash.digest("hex") };
}

/** Group permit and inspection rows by PermitNo into permit source records. */
export function buildPermitSourceRecords(layers, config) {
  const byPermit = new Map();
  for (const layer of layers) {
    if (!["permits", "permit-inspections"].includes(layer.kind)) continue;
    for (const item of layer.rows) {
      const permitNumber = text(item.PermitNo);
      if (!permitNumber) continue;
      const entry = byPermit.get(permitNumber) ?? { permitNumber, permitRows: [], inspectionRows: [] };
      (layer.kind === "permits" ? entry.permitRows : entry.inspectionRows).push({
        layerKey: layer.key,
        layerUrl: layer.url,
        item,
      });
      byPermit.set(permitNumber, entry);
    }
  }
  return [...byPermit.values()].map((entry) => {
    const printed = distinct(
      [...entry.permitRows, ...entry.inspectionRows].map((row) => text(row.item.ParcelNo)),
    );
    const normalized = printed.map((value) =>
      tryNormalizeParcelIdentifier(config.parcelIdentifierFormat, value),
    );
    let linkBlocker = null;
    if (printed.length === 0) linkBlocker = "no-printed-parcel";
    else if (normalized.some((value) => value === null)) {
      linkBlocker = "printed-parcel-not-a-parcel-identifier";
    } else if (new Set(normalized).size > 1) linkBlocker = "multiple-printed-parcels";
    return {
      kind: "keyed-permit",
      sourceRecordId: entry.permitNumber,
      permitNumber: entry.permitNumber,
      permitRows: entry.permitRows,
      inspectionRows: entry.inspectionRows,
      sourceParcelPrinted: printed,
      sourceParcelNormalized: linkBlocker ? null : normalized[0],
      linkBlocker,
      normalizable: true,
    };
  });
}

/** Prior-year permit rows: no permit number, so one record per feature. */
export function buildPriorYearPermitRecords(layer) {
  const signatures = new Map();
  const signature = (item) =>
    JSON.stringify([item.InpDataSrc, item.DateIssued, item.StreetNo, item.StreetName, item.StreetType, item.PermitSubType, item.VALUE, item.JobValueCalc, item.SQFT]);
  for (const item of layer.rows) {
    if (!PRIOR_YEAR_PERMIT_SOURCES[item.InpDataSrc]) continue;
    signatures.set(signature(item), (signatures.get(signature(item)) ?? 0) + 1);
  }
  return layer.rows
    .filter((item) => PRIOR_YEAR_PERMIT_SOURCES[item.InpDataSrc])
    .map((item) => ({
      kind: "prior-year-permit-row",
      sourceRecordId: `${layer.key}:OBJECTID=${item.OBJECTID}`,
      permitNumber: null,
      permitRows: [{ layerKey: layer.key, layerUrl: layer.url, item }],
      inspectionRows: [],
      sourceParcelPrinted: [],
      sourceParcelNormalized: null,
      situs: itemSitus(item),
      identicalRowCount: signatures.get(signature(item)),
      linkBlocker: null,
      normalizable: true,
    }));
}

export function resolveExtractLink(record, seed) {
  if (record.kind === "prior-year-permit-row") return linkUniqueSitus(record.situs, seed);
  if (record.linkBlocker) return { parcel: null, reason: record.linkBlocker };
  return linkParcelWithPinFallback(record.sourceParcelNormalized, seed);
}

function inspectionsOf(record, config) {
  return record.inspectionRows
    .map(({ item }) => ({
      inspectionType: text(item.InspType) ?? "Unspecified inspection",
      inspectionDate: zonedDate(item.InspDate, config.timeZone),
      result: text(item.STATUS),
    }))
    .sort((left, right) => String(left.inspectionDate).localeCompare(String(right.inspectionDate)));
}

export function normalizeExtractPermit(
  record,
  { config, jurisdiction, requestedParcelIdentifier, requestedPropertyId = null, linkResolution = null, extract = null },
) {
  const countyKey = config.countyKey ?? "unknown";
  const permitItems = record.permitRows.map((row) => row.item);
  const inspectionItems = record.inspectionRows.map((row) => row.item);
  const firstPermit = permitItems[0] ?? null;
  const firstInspection = inspectionItems[0] ?? null;
  const priorYear = record.kind === "prior-year-permit-row";
  const permitType = priorYear
    ? PRIOR_YEAR_PERMIT_SOURCES[firstPermit.InpDataSrc]
    : text(firstPermit?.PermitType);
  const subTypes = distinct(permitItems.map((item) => text(item.PermitSubType)));
  const typeLabel = firstPermit
    ? text([permitType, subTypes[0]].filter(Boolean).join(": "))
    : text([firstInspection?.Type, firstInspection?.SubType].filter(Boolean).join(": "));
  const statuses = distinct(permitItems.map((item) => text(item.PermitStatus ?? item.STATUS)));
  const issued = distinct(permitItems.map((item) => utcDate(item.DateIssued))).sort();
  const values = distinct(
    permitItems.map((item) => {
      const value = item.VALUE ?? item.JobValueCalc;
      return typeof value === "number" && value >= 0 ? value : null;
    }),
  );
  // Only a passed "Building Final" inspection is final-inspection evidence;
  // trade finals (Electrical Final, ...) are not.
  const buildingFinals = inspectionItems
    .filter((item) => text(item.InspType) === "Building Final" && text(item.STATUS) === "PASS")
    .map((item) => zonedDate(item.InspDate, config.timeZone))
    .filter(Boolean)
    .sort();
  const sourceLayer = record.permitRows[0] ?? record.inspectionRows[0];
  const sourceUrl = priorYear
    ? layerQueryUrl(sourceLayer.layerUrl, `OBJECTID=${firstPermit.OBJECTID}`)
    : layerQueryUrl(sourceLayer.layerUrl, `PermitNo=${sqlString(record.permitNumber)}`);
  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({
      countyKey,
      jurisdictionKey: jurisdiction.key,
      sourceRecordId: record.sourceRecordId,
    }),
    property_id: requestedPropertyId,
    parcel_identifier: requestedParcelIdentifier,
    permit_number: record.permitNumber,
    improvement_type: typeLabel,
    improvement_status: statuses.length === 1 ? statuses[0] : null,
    improvement_action: null,
    permit_issue_date: issued[0] ?? null,
    application_received_date: null,
    final_inspection_date: buildingFinals.at(-1) ?? null,
    permit_close_date: null,
    completion_date: null,
    expiration_date: null,
    opened_date: null,
    source_system: config.sourceSystem,
    county_name: config.countyName ?? null,
    project_description: null,
    description: typeLabel,
    estimated_job_value: values.length === 1 ? values[0] : null,
    fee: null,
    countyKey,
    jurisdictionKey: jurisdiction.key,
    sourceRecordId: record.sourceRecordId,
    sourceUrl,
    requestedParcelIdentifier,
    requestedPropertyId,
    workAddress: printedAddress(firstPermit ?? firstInspection),
    isRoofPermit: isRoofPermit(typeLabel, ...inspectionItems.map((item) => item.SubType)),
    contractors: [],
    inspections: inspectionsOf(record, config),
    relatedRecords: [],
    sourcePayload: normalizeSourcePayload({
      recordKind: record.kind,
      permitRows: record.permitRows.map(({ layerKey, item }) => ({ layerKey, item })),
      inspectionRows: record.inspectionRows.map(({ layerKey, item }) => ({ layerKey, item })),
      layerUrls: distinct([...record.permitRows, ...record.inspectionRows].map((row) => row.layerUrl)),
      statusValues: statuses,
      issueDateValues: issued,
      valueValues: values,
      identicalRowCount: record.identicalRowCount ?? null,
      sourceParcelPrinted: record.sourceParcelPrinted,
      linkResolution,
      dateLabels: {
        permit_issue_date: "DateIssued (date-only field stored at 00:00 UTC; UTC calendar date)",
        final_inspection_date:
          "latest InspDate of an InspType 'Building Final' with STATUS 'PASS', dated America/New_York",
        inspections: "InspDate dated America/New_York; raw epoch kept in inspectionRows",
      },
      permitNumberNote: priorYear
        ? "The prior-year layer publishes no PermitNo; the record is keyed by layer OBJECTID, which may change between republishes."
        : null,
      contractorDetailCapability: "not-exposed",
      extract,
      detailFingerprintVersion: config.detailFingerprintVersion,
    }),
  });
}

function caseEvents(layer, config) {
  const cases = new Map();
  for (const item of layer.rows) {
    const caseId = text(item.B1_ALT_ID);
    if (!caseId) continue;
    const entry = cases.get(caseId) ?? { caseId, events: [] };
    entry.events.push(item);
    cases.set(caseId, entry);
  }
  return [...cases.values()].map((entry) => {
    const printed = distinct(entry.events.map((item) => text(item.ParcelNo)));
    const normalized = printed.map((value) =>
      tryNormalizeParcelIdentifier(config.parcelIdentifierFormat, value),
    );
    let linkBlocker = null;
    if (printed.length === 0) linkBlocker = "no-printed-parcel";
    else if (normalized.some((value) => value === null)) linkBlocker = "printed-parcel-not-a-parcel-identifier";
    else if (new Set(normalized).size > 1) linkBlocker = "multiple-printed-parcels";
    return {
      caseId: entry.caseId,
      layerKey: layer.key,
      sourceUrl: layerQueryUrl(layer.url, `B1_ALT_ID=${sqlString(entry.caseId)}`),
      caseGroup: distinct(entry.events.map((item) => text(item.B1_PER_GROUP))),
      caseType: distinct(entry.events.map((item) => text(item.B1_PER_TYPE))),
      printedParcels: printed,
      normalizedParcel: linkBlocker ? null : normalized[0],
      linkBlocker,
      address: printedAddress(entry.events[0]),
      events: entry.events
        .map((item) => ({
          date: zonedDate(item.G6_COMPL_DD, config.timeZone),
          activity: text(item.G6_ACT_TYP ?? item.Type),
          result: text(item.G6_STATUS),
          raw: item,
        }))
        .sort((left, right) => String(left.date).localeCompare(String(right.date))),
    };
  });
}

function writeJsonl(filePath, rows) {
  return new Promise((resolve, reject) => {
    const stream = createWriteStream(filePath);
    stream.on("error", reject);
    stream.on("finish", resolve);
    for (const row of rows) stream.write(`${JSON.stringify(row)}\n`);
    stream.end();
  });
}

function tally(items, keyOf) {
  return items.reduce((acc, item) => {
    const key = keyOf(item);
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
}

export function createAccelaGisExtractAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  const effectiveConfig = {
    ...config,
    countyKey: config.countyKey ?? options.countyKey,
    countyName: config.countyName ?? options.countyName,
  };
  const extractDir = path.resolve(options.runtimeDir ?? RUNTIME_DIR, config.extractDir);

  async function loadExtract() {
    let downloadSummary = null;
    try {
      downloadSummary = JSON.parse(await readFile(path.join(extractDir, "summary.json"), "utf8"));
    } catch (error) {
      throw new PermitSourceError(`GIS extract summary missing in ${extractDir}`, {
        classification: "permanent",
        code: "extract_missing",
        cause: error,
      });
    }
    const layers = [];
    for (const layer of config.extractLayers) {
      const recorded = downloadSummary[layer.key];
      if (!recorded || recorded.source !== layer.url) {
        throw new PermitSourceError(
          `Extract summary does not name ${layer.url} for ${layer.key}`,
          { classification: "permanent", code: "extract_layer_mismatch" },
        );
      }
      const { rows, sha256 } = await readLayer(path.join(extractDir, `${layer.key}.jsonl`));
      if (rows.length !== recorded.rows) {
        throw new PermitSourceError(
          `${layer.key}: ${rows.length} rows read but ${recorded.rows} recorded at download`,
          { classification: "permanent", code: "extract_row_count_mismatch" },
        );
      }
      layers.push({ ...layer, rows, sha256 });
    }
    return {
      downloadedAt: downloadSummary._downloaded_at ?? null,
      layers,
    };
  }

  return {
    key: "accela-gis-extract",
    async probe() {
      const extract = await loadExtract();
      return { status: "ready", ok: true, layers: extract.layers.length };
    },
    async searchParcel() {
      throw new PermitSourceError(
        "The GIS extract is bulk-only; link it with bin/permit-bulk-snapshot.mjs --route",
        { classification: "permanent", code: "bulk_only_source" },
      );
    },
    async fetchPermitDetail() {
      throw new PermitSourceError("The GIS extract is bulk-only", {
        classification: "permanent",
        code: "bulk_only_source",
      });
    },

    async bulkSnapshot({ outputDir, subdir = jurisdiction.key }) {
      const extract = await loadExtract();
      const dir = path.join(outputDir, subdir);
      await mkdir(dir, { recursive: true });
      const manifest = {
        extractDir: path.relative(options.runtimeDir ?? RUNTIME_DIR, extractDir),
        downloadedAt: extract.downloadedAt,
        fetchedBy: "operator (out of band; this module never fetches)",
        layers: extract.layers.map(({ rows, ...layer }) => ({ ...layer, rowCount: rows.length })),
      };
      await atomicWriteJson(path.join(dir, "manifest.json"), manifest);
      const extractRef = {
        downloadedAt: extract.downloadedAt,
        layerSha256: Object.fromEntries(extract.layers.map((layer) => [layer.key, layer.sha256])),
      };
      const keyed = buildPermitSourceRecords(extract.layers, config);
      const priorYearLayer = extract.layers.find((layer) => layer.kind === "prior-year-mixed");
      const priorYearPermits = priorYearLayer ? buildPriorYearPermitRecords(priorYearLayer) : [];
      const sourceRecords = [...keyed, ...priorYearPermits];
      const permitLayerRows = extract.layers
        .filter((layer) => layer.kind === "permits")
        .reduce((sum, layer) => sum + layer.rows.length, 0);
      return {
        snapshot: { sha256: createHash("sha256").update(JSON.stringify(extractRef)).digest("hex") },
        sourceRecords,
        resolveLink: (record, seed) => resolveExtractLink(record, seed),
        normalize: (record, requestedParcelIdentifier, linkResolution) =>
          normalizeExtractPermit(record, {
            config: effectiveConfig,
            jurisdiction,
            requestedParcelIdentifier,
            linkResolution,
            extract: extractRef,
          }),
        summaryExtras: {
          layerRows: Object.fromEntries(extract.layers.map((layer) => [layer.key, layer.rows.length])),
          permitLayerRows: permitLayerRows,
          keyedPermitCount: keyed.length,
          keyedPermitsWithPermitRow: keyed.filter((record) => record.permitRows.length > 0).length,
          keyedPermitsInspectionOnly: keyed.filter((record) => record.permitRows.length === 0).length,
          inspectionEventCount: keyed.reduce((sum, record) => sum + record.inspectionRows.length, 0),
          priorYearPermitRows: priorYearPermits.length,
          priorYearPermitRowsInIdenticalGroups: priorYearPermits.filter((record) => record.identicalRowCount > 1).length,
          permitNumberYears: tally(keyed, (record) => record.permitNumber.slice(0, 4)),
        },
        async writeExtras({ dir: targetDir, seed }) {
          const out = {};
          for (const layer of extract.layers) {
            if (!["code-cases", "erosion-cases"].includes(layer.kind)) continue;
            const cases = caseEvents(layer, config).map((entry) => {
              const link = entry.linkBlocker
                ? { parcel: null, reason: entry.linkBlocker }
                : linkParcelWithPinFallback(entry.normalizedParcel, seed);
              return { ...entry, linkedParcel: link.parcel, linkRule: link.linkResolution?.rule ?? (link.parcel ? "exact-parid" : null), unlinkedReason: link.reason ?? null };
            });
            await writeJsonl(path.join(targetDir, `${layer.kind}-${layer.key}.jsonl`), cases);
            out[layer.key] = {
              kind: layer.kind,
              rows: layer.rows.length,
              cases: cases.length,
              linkedCases: cases.filter((entry) => entry.linkedParcel).length,
              linkedParcels: new Set(cases.map((entry) => entry.linkedParcel).filter(Boolean)).size,
              unlinkedByReason: tally(cases.filter((entry) => !entry.linkedParcel), (entry) => entry.unlinkedReason),
            };
          }
          if (priorYearLayer) {
            // Prior-year inspections and code/erosion rows carry neither a
            // permit number nor a parcel: address-keyed events only.
            const events = priorYearLayer.rows
              .filter((item) => !PRIOR_YEAR_PERMIT_SOURCES[item.InpDataSrc])
              .map((item) => {
                const link = linkUniqueSitus(itemSitus(item), seed);
                return {
                  sourceRecordId: `${priorYearLayer.key}:OBJECTID=${item.OBJECTID}`,
                  stream: item.InpDataSrc,
                  sourceUrl: layerQueryUrl(priorYearLayer.url, `OBJECTID=${item.OBJECTID}`),
                  address: printedAddress(item),
                  date: zonedDate(item.InspDate ?? item.G6_COMPL_DD, config.timeZone),
                  activity: text(item.InspType ?? item.Type),
                  subType: text(item.SubType ?? item.PermitSubType),
                  linkedParcel: link.parcel,
                  unlinkedReason: link.reason ?? null,
                  situsAccountCount: link.situsAccountCount ?? null,
                  raw: item,
                };
              });
            for (const stream of distinct(events.map((event) => event.stream))) {
              const rows = events.filter((event) => event.stream === stream);
              await writeJsonl(path.join(targetDir, `prior-year-events-${stream}.jsonl`), rows);
              out[`${priorYearLayer.key}:${stream}`] = {
                kind: stream === "ResCom_Inspections" ? "unkeyed-permit-inspections" : "code-or-erosion-events",
                rows: rows.length,
                linkedEvents: rows.filter((event) => event.linkedParcel).length,
                linkedParcels: new Set(rows.map((event) => event.linkedParcel).filter(Boolean)).size,
                unlinkedByReason: tally(rows.filter((event) => !event.linkedParcel), (event) => event.unlinkedReason),
              };
            }
          }
          return out;
        },
      };
    },
  };
}
