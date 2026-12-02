import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

import AdmZip from "adm-zip";
import * as cheerio from "cheerio";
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
  parsePortalMoney,
  tryNormalizeParcelIdentifier,
} from "../normalization.mjs";
import { linkExactParcel, seedSitus } from "../seed-link.mjs";
import { parseSitus, sameSitus } from "../situs-match.mjs";
import { atomicWriteJson } from "../storage.mjs";

/**
 * Monthly permit reports published as Excel files in a CivicPlus Document
 * Center (first user: City of Powder Springs, GA). Two report families:
 *
 * - "Permits Issued" (2023-01 onward; 2023-01..2024-03 titled "Includes
 *   Contractors" and carry an "Applicant Name" column; later files carry
 *   "Primary Contractor" and "Trade Contractors").
 * - "Certificate Report" (certificates of occupancy / completion by permit).
 *
 * The listing page is the enumeration source. Every file is downloaded,
 * hashed and kept byte for byte; rows are parsed by header name, never by
 * column position, and contacts are kept exactly as printed (no license
 * number is printed in either family).
 */

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MONTHS = Object.freeze({
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
});

const PERMIT_HEADERS = Object.freeze({
  "permit number": "permitNumber",
  "issued date": "issuedDate",
  valuation: "valuation",
  address: "address",
  "parcel id": "parcelId",
  subdivision: "subdivision",
  "permit type": "permitType",
  "owner name": "ownerName",
  "applicant name": "applicantName",
  "primary contractor": "primaryContractor",
  "primary contractor company name": "primaryContractor",
  "trade contractors": "tradeContractors",
  "total square footage": "totalSquareFootage",
});

const CERTIFICATE_HEADERS = Object.freeze({
  "permit number": "permitNumber",
  certificate: "certificate",
  "certificate date": "certificateDate",
  "permit issuance date": "permitIssuanceDate",
  "property address": "address",
  parcel: "parcelId",
  "permit category": "permitCategory",
  "permit type name": "permitType",
  subdivision: "subdivision",
  valuation: "valuation",
  "total sqft": "totalSquareFootage",
  owner: "ownerName",
});

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  documentUrlPrefix: z.string().url(),
  countyKey: z.string().min(1).optional(),
  countyName: z.string().min(1).optional(),
  parcelIdentifierFormat: z
    .enum(["duval-re", "broward-folio", "digits-11"])
    .default("digits-11"),
  historyBoundary: z.string().min(1).optional(),
  maximumResultRecords: z.number().int().min(1).max(10000).default(500),
  detailFingerprintVersion: z.string().min(1).default("civicplus-xlsx-v1"),
});

const snapshotCache = new Map();

function text(value) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function headerKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\([^)]*(\)|$)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyReportLabel(label) {
  const normalized = text(label) ?? "";
  const kind = /^permits issued/i.test(normalized)
    ? "permits-issued"
    : /^certificate report/i.test(normalized)
      ? "certificate-report"
      : "other";
  const period = /\b([A-Za-z]{3,9})\.?\s+(\d{4})\b/.exec(normalized);
  const month = period ? MONTHS[period[1].slice(0, 3).toLowerCase()] : null;
  return {
    kind,
    period: month ? `${period[2]}-${String(month).padStart(2, "0")}` : null,
  };
}

/** Parse the Document Center listing into report documents (xlsx only). */
export function parseReportListing(html, { pageUrl, documentUrlPrefix }) {
  const $ = cheerio.load(html);
  const documents = new Map();
  $('a[href*="/DocumentCenter/View/"]').each((_, element) => {
    const anchor = $(element);
    const href = new URL(anchor.attr("href"), pageUrl).toString();
    if (!href.startsWith(documentUrlPrefix)) return;
    const documentId = /\/DocumentCenter\/View\/(\d+)/.exec(href)?.[1];
    const label = text(
      (anchor.attr("aria-label") ?? anchor.text())
        .replace(/\(Excel spreadsheet\)/i, "")
        .replace(/\bxlsx file$/i, ""),
    );
    const isXlsx =
      /\bxlsx?\b/i.test(anchor.attr("aria-label") ?? "") ||
      anchor.hasClass("xls");
    if (!documentId || !isXlsx || documents.has(documentId)) return;
    documents.set(documentId, {
      documentId,
      label,
      url: href,
      ...classifyReportLabel(label),
    });
  });
  return [...documents.values()].sort(
    (left, right) => Number(left.documentId) - Number(right.documentId),
  );
}

function columnIndex(reference) {
  const letters = /^[A-Z]+/.exec(reference)?.[0] ?? "A";
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

/** Minimal xlsx reader: every worksheet as an array of row arrays (strings). */
export function readXlsxRows(buffer) {
  let zip;
  try {
    zip = new AdmZip(buffer);
  } catch (error) {
    throw new PermitSourceError("Report is not a readable xlsx archive", {
      classification: "permanent",
      code: "xlsx_unreadable",
      cause: error,
    });
  }
  const entry = (name) => zip.getEntry(name)?.getData().toString("utf8") ?? null;
  const sharedStrings = [];
  const shared = entry("xl/sharedStrings.xml");
  if (shared) {
    const $ = cheerio.load(shared, { xml: true });
    $("si").each((_, si) => {
      sharedStrings.push(
        $(si)
          .find("t")
          .toArray()
          .map((node) => $(node).text())
          .join(""),
      );
    });
  }
  const sheets = zip
    .getEntries()
    .map((item) => item.entryName)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((left, right) =>
      Number(/(\d+)\.xml$/.exec(left)[1]) - Number(/(\d+)\.xml$/.exec(right)[1]),
    );
  return sheets.map((name) => {
    const $ = cheerio.load(entry(name), { xml: true });
    const rows = [];
    $("sheetData > row").each((_, rowElement) => {
      const cells = [];
      $(rowElement)
        .children("c")
        .each((__, cellElement) => {
          const cell = $(cellElement);
          const type = cell.attr("t");
          let value =
            type === "inlineStr"
              ? cell.find("is t").toArray().map((node) => $(node).text()).join("")
              : cell.children("v").first().text();
          if (type === "s" && value !== "") value = sharedStrings[Number(value)];
          cells[columnIndex(cell.attr("r") ?? "A")] = value === "" ? null : value;
        });
      rows.push(Array.from(cells, (value) => value ?? null));
    });
    return { sheet: name, rows };
  });
}

/** Excel serial day (1900 system) or US m/d/yyyy text to ISO date. */
export function excelDate(value) {
  const raw = text(value);
  if (!raw) return null;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial < 20000 || serial > 80000) return null;
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/**
 * Parse one report workbook into row objects keyed by canonical field names.
 * Unknown headers are kept verbatim so nothing printed is lost.
 */
export function parseReportWorkbook(buffer) {
  // The family is decided by the printed header row, not the listing label:
  // at least one file listed as a Certificate Report carries a Permits Issued
  // table.
  let kind = null;
  let headerMap = null;
  const records = [];
  const unknownHeaders = new Set();
  let title = null;
  let headerFound = false;
  for (const { sheet, rows } of readXlsxRows(buffer)) {
    let headers = null;
    for (const [rowIndex, row] of rows.entries()) {
      const nonEmpty = row.filter((value) => text(value));
      if (!headers) {
        if (nonEmpty.some((value) => headerKey(value) === "permit number")) {
          const keys = row.map(headerKey);
          const detected = keys.includes("certificate")
            ? "certificate-report"
            : "permits-issued";
          if (kind && kind !== detected) {
            throw new PermitSourceError("Workbook mixes report families", {
              classification: "permanent",
              code: "xlsx_mixed_report_families",
            });
          }
          kind = detected;
          headerMap = kind === "certificate-report" ? CERTIFICATE_HEADERS : PERMIT_HEADERS;
          headers = row.map((value) => {
            const key = headerKey(value);
            if (!key) return null;
            if (!headerMap[key]) unknownHeaders.add(text(value));
            return { printed: text(value), field: headerMap[key] ?? null };
          });
          headerFound = true;
        } else if (!title && nonEmpty.length === 1) {
          title = text(nonEmpty[0]);
        }
        continue;
      }
      if (nonEmpty.length === 0) continue;
      const printed = {};
      const fields = {};
      headers.forEach((header, index) => {
        if (!header) return;
        const value = text(row[index]);
        printed[header.printed] = value;
        if (header.field) fields[header.field] = value;
      });
      if (!fields.permitNumber) {
        // Footers such as "Total" rows carry no permit number.
        records.push({ sheet, rowNumber: rowIndex + 1, printed, fields, skipped: "no-permit-number" });
        continue;
      }
      records.push({ sheet, rowNumber: rowIndex + 1, printed, fields, skipped: null });
    }
  }
  if (!headerFound) {
    throw new PermitSourceError("Report has no 'Permit Number' header row", {
      classification: "permanent",
      code: "xlsx_header_missing",
    });
  }
  return { kind, title, records, unknownHeaders: [...unknownHeaders] };
}

/**
 * Split a printed "Trade Contractors" cell into candidate names. Commas that
 * precede a corporate suffix ("Acme, Inc.") stay inside the name. The printed
 * cell is always kept alongside; the split is a candidate only.
 */
export function splitTradeContractors(value) {
  const raw = text(value);
  if (!raw) return [];
  const parts = raw.split(/\s*,\s*/);
  const names = [];
  for (const part of parts) {
    if (
      names.length > 0 &&
      /^(inc|llc|l\.l\.c|co|corp|corporation|ltd|lp|llp|pllc|pc)\.?$/i.test(part)
    ) {
      names[names.length - 1] = `${names[names.length - 1]}, ${part}`;
    } else if (part) {
      names.push(part);
    }
  }
  return names;
}

function contactsFor(permitRows) {
  const contacts = [];
  const seen = new Set();
  const add = (businessName, sourceRole) => {
    const name = text(businessName);
    if (!name) return;
    const key = `${sourceRole}\u0000${name.toUpperCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    contacts.push({
      businessName: name,
      licenseNumber: null,
      qualifierName: null,
      sourceRole,
      phone: null,
      email: null,
    });
  };
  for (const row of permitRows) {
    add(row.fields.primaryContractor, "Primary Contractor");
    add(row.fields.applicantName, "Applicant Name");
    for (const name of splitTradeContractors(row.fields.tradeContractors)) {
      add(name, "Trade Contractor");
    }
  }
  return contacts;
}

/**
 * Group parsed rows by permit number into source records. A permit printed in
 * more than one monthly file keeps every printed row; conflicting values are
 * listed, never silently resolved.
 */
export function buildSourceRecords(parsedDocuments, config) {
  const byPermit = new Map();
  for (const document of parsedDocuments) {
    for (const row of document.records) {
      if (row.skipped) continue;
      const permitNumber = row.fields.permitNumber.toUpperCase();
      const entry = byPermit.get(permitNumber) ?? {
        permitNumber,
        permitRows: [],
        certificateRows: [],
      };
      const located = {
        documentId: document.documentId,
        documentUrl: document.url,
        documentLabel: document.label,
        documentSha256: document.sha256,
        period: document.period,
        sheet: row.sheet,
        rowNumber: row.rowNumber,
        printed: row.printed,
        fields: row.fields,
      };
      if (document.kind === "certificate-report") entry.certificateRows.push(located);
      else entry.permitRows.push(located);
      byPermit.set(permitNumber, entry);
    }
  }
  return [...byPermit.values()].map((entry) => {
    const parcels = [
      ...new Set(
        [...entry.permitRows, ...entry.certificateRows]
          .map((row) => row.fields.parcelId)
          .filter(Boolean),
      ),
    ];
    const printedTokens = parcels.flatMap((value) => value.split(/\s*(?:&|,|;|\band\b)\s*/i));
    const normalizedTokens = printedTokens.map((value) =>
      tryNormalizeParcelIdentifier(config.parcelIdentifierFormat, value),
    );
    const normalizedParcels = [...new Set(normalizedTokens.filter(Boolean))];
    let linkBlocker = null;
    if (parcels.length === 0) linkBlocker = "no-printed-parcel";
    else if (normalizedTokens.some((value) => value === null)) {
      linkBlocker = "printed-parcel-not-a-parcel-identifier";
    } else if (parcels.some((value) => /&|,|;|\band\b/i.test(value))) {
      linkBlocker = "multiple-printed-parcels";
    } else if (normalizedParcels.length > 1) {
      linkBlocker = "conflicting-printed-parcels";
    }
    return {
      ...entry,
      sourceRecordId: entry.permitNumber,
      sourceParcelPrinted: parcels,
      sourceParcelCandidates: normalizedParcels,
      // Linkable only when every printed parcel names the same single parcel.
      sourceParcelNormalized: linkBlocker ? null : normalizedParcels[0],
      parcelConflict:
        linkBlocker === "conflicting-printed-parcels" ||
        linkBlocker === "multiple-printed-parcels",
      linkBlocker,
    };
  });
}

function distinct(values) {
  return [...new Set(values.filter((value) => value !== null && value !== undefined))];
}

/**
 * Operator rule (2026-11-25) for permits whose Permits Issued rows and
 * Certificate rows print different parcels (typically the permit on the
 * parent tract, the certificate on the newly split lot): link to the
 * certificate's parcel when it is in the seed AND every printed address of
 * the permit matches that parcel's seed situs. The parent-tract parcel is kept
 * as a secondary raw value. Anything else stays unlinked with its reason.
 */
export function resolveConflictingParcels(record, seed, config) {
  const normalize = (value) =>
    tryNormalizeParcelIdentifier(config.parcelIdentifierFormat, value);
  const permitParcels = distinct(record.permitRows.map((row) => normalize(row.fields.parcelId)));
  const certificateParcels = distinct(
    record.certificateRows.map((row) => normalize(row.fields.parcelId)),
  );
  if (permitParcels.length > 1) {
    return { parcel: null, reason: "conflicting-parcels-within-permit-rows", permitParcels };
  }
  if (certificateParcels.length > 1) {
    return { parcel: null, reason: "conflicting-parcels-within-certificate-rows", certificateParcels };
  }
  if (permitParcels.length !== 1 || certificateParcels.length !== 1) {
    return { parcel: null, reason: "conflicting-printed-parcels" };
  }
  const [parentTractParcel] = permitParcels;
  const [certificateParcel] = certificateParcels;
  const details = { certificateParcel, parentTractParcel };
  if (!seed.parcels.has(certificateParcel)) {
    return { parcel: null, reason: "certificate-parcel-not-in-seed", ...details };
  }
  const target = seedSitus(seed, certificateParcel);
  const printedAddresses = distinct(
    [...record.permitRows, ...record.certificateRows].map((row) => text(row.fields.address)),
  );
  if (
    !target ||
    printedAddresses.length === 0 ||
    !printedAddresses.every((address) => sameSitus(parseSitus(address), target))
  ) {
    return {
      parcel: null,
      reason: "certificate-parcel-address-mismatch",
      ...details,
      printedAddresses,
      seedSitus: seed.situsOf.get(certificateParcel) ?? null,
    };
  }
  return {
    parcel: certificateParcel,
    linkResolution: {
      rule: "certificate-new-lot-parcel",
      ...details,
      printedAddresses,
      seedSitus: seed.situsOf.get(certificateParcel) ?? null,
    },
  };
}

export function resolveReportLink(record, seed, config) {
  if (record.linkBlocker === "conflicting-printed-parcels") {
    return resolveConflictingParcels(record, seed, config);
  }
  if (record.linkBlocker) return { parcel: null, reason: record.linkBlocker };
  return linkExactParcel(record.sourceParcelNormalized, seed);
}

export function normalizeReportPermit(
  sourceRecord,
  {
    config,
    jurisdiction,
    requestedParcelIdentifier,
    requestedPropertyId = null,
    linkResolution = null,
  },
) {
  const boundParcel =
    linkResolution?.rule === "certificate-new-lot-parcel"
      ? linkResolution.certificateParcel
      : sourceRecord.sourceParcelNormalized;
  if (boundParcel !== requestedParcelIdentifier) {
    throw new PermitSourceError(
      "Report permit parcel differs from the requested parcel",
      { classification: "permanent", code: "report_parcel_mismatch" },
    );
  }
  const countyKey = config.countyKey ?? "unknown";
  const permitRows = sourceRecord.permitRows;
  const certificateRows = sourceRecord.certificateRows;
  const first = permitRows[0] ?? certificateRows[0];
  const pick = (field) =>
    distinct([...permitRows, ...certificateRows].map((row) => row.fields[field]));
  const issuedFromPermitReport = distinct(
    permitRows.map((row) => excelDate(row.fields.issuedDate)),
  ).sort();
  const issuedFromCertificateReport = distinct(
    certificateRows.map((row) => excelDate(row.fields.permitIssuanceDate)),
  ).sort();
  const issued =
    issuedFromPermitReport.length > 0 ? issuedFromPermitReport : issuedFromCertificateReport;
  const issueDateSource =
    issuedFromPermitReport.length > 0
      ? "Permits Issued report: 'Issued Date' (Excel serial)"
      : issuedFromCertificateReport.length > 0
        ? "Certificate Report: 'Permit Issuance Date' (Excel serial)"
        : null;
  // Completion evidence comes only from a final certificate (C/O or C/C).
  // Temporary certificates are kept in the payload but do not complete a permit.
  const finalCertificates = certificateRows
    .map((row) => ({
      certificate: text(row.fields.certificate),
      date: excelDate(row.fields.certificateDate),
    }))
    .filter((row) => row.date && !/^t/i.test(row.certificate ?? ""));
  const completion = finalCertificates.map((row) => row.date).sort().at(-1) ?? null;
  const valuations = distinct(permitRows.map((row) => parsePortalMoney(row.fields.valuation)));
  const permitType = pick("permitType")[0] ?? null;
  const conflicts = Object.fromEntries(
    ["issuedDate", "valuation", "address", "permitType", "ownerName", "primaryContractor"]
      .map((field) => [field, distinct(permitRows.map((row) => row.fields[field]))])
      .filter(([, values]) => values.length > 1),
  );
  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({
      countyKey,
      jurisdictionKey: jurisdiction.key,
      sourceRecordId: sourceRecord.permitNumber,
    }),
    property_id: requestedPropertyId,
    parcel_identifier: requestedParcelIdentifier,
    permit_number: sourceRecord.permitNumber,
    improvement_type: permitType,
    improvement_status: permitRows.length > 0 ? "Issued" : null,
    improvement_action: null,
    permit_issue_date: issued[0] ?? null,
    application_received_date: null,
    final_inspection_date: null,
    permit_close_date: null,
    completion_date: completion,
    expiration_date: null,
    opened_date: null,
    source_system: config.sourceSystem,
    county_name: config.countyName ?? null,
    project_description: null,
    description: permitType,
    estimated_job_value: valuations.length === 1 ? valuations[0] : null,
    fee: null,
    countyKey,
    jurisdictionKey: jurisdiction.key,
    sourceRecordId: sourceRecord.permitNumber,
    sourceUrl: first.documentUrl,
    requestedParcelIdentifier,
    requestedPropertyId,
    workAddress: text(first.fields.address),
    isRoofPermit: isRoofPermit(permitType),
    contractors: contactsFor(permitRows),
    inspections: [],
    relatedRecords: [],
    sourcePayload: normalizeSourcePayload({
      permitRows,
      certificateRows,
      dateLabels: {
        permit_issue_date: issueDateSource,
        completion_date:
          "Certificate Report: latest 'Certificate Date' of a final certificate (C/O or C/C)",
      },
      tradeContractorsPrinted: distinct(permitRows.map((row) => row.fields.tradeContractors)),
      contactRolesNote:
        "Contacts are as printed; 2023-01..2024-03 files print 'Applicant Name' only. No license numbers are printed.",
      valuationValues: valuations,
      conflicts,
      issueDateValues: { permitReport: issuedFromPermitReport, certificateReport: issuedFromCertificateReport },
      reportPeriods: distinct([...permitRows, ...certificateRows].map((row) => row.period)),
      sourceParcelPrinted: sourceRecord.sourceParcelPrinted,
      linkResolution,
      secondaryParcelIdentifiers: linkResolution?.parentTractParcel
        ? [{ role: "parent-tract (Permits Issued row)", parcel: linkResolution.parentTractParcel }]
        : [],
      detailFingerprintVersion: config.detailFingerprintVersion,
    }),
  });
}

async function downloadReport(client, document) {
  const startedAt = Date.now();
  const response = await client.request(document.url, { method: "GET" });
  const buffer = Buffer.from(await response.arrayBuffer());
  assertUsableResponse(response, response.ok ? "" : buffer.toString("utf8", 0, 2000));
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes(XLSX_MIME) || buffer.subarray(0, 2).toString() !== "PK") {
    throw new PermitSourceError(
      `Report ${document.documentId} is not an xlsx file (${contentType})`,
      { classification: "permanent", code: "report_not_xlsx", status: response.status },
    );
  }
  return {
    buffer,
    status: response.status,
    finalUrl: response.url || document.url,
    contentType,
    bytes: buffer.length,
    sha256: sha256(buffer),
    elapsedMs: Date.now() - startedAt,
  };
}

export function createCivicplusXlsxReportsAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  const effectiveConfig = {
    ...config,
    countyKey: config.countyKey ?? options.countyKey,
    countyName: config.countyName ?? options.countyName,
  };
  const cacheKey = `${config.baseUrl}`;
  const client = () => options.httpClient ?? new PermitHttpClient({ minimumDelayMs: 0 });
  const snapshotPath = options.bulkSnapshotDir
    ? path.join(options.bulkSnapshotDir, jurisdiction.key, "snapshot.json")
    : null;

  async function harvestAll(outputDir = null) {
    const http = client();
    const listing = await http.text(config.baseUrl);
    const documents = parseReportListing(listing.body, {
      pageUrl: config.baseUrl,
      documentUrlPrefix: config.documentUrlPrefix,
    });
    if (documents.length === 0) {
      throw new PermitSourceError("Report listing exposes no xlsx documents", {
        classification: "permanent",
        code: "report_listing_empty",
      });
    }
    const dir = outputDir ? path.join(outputDir, jurisdiction.key) : null;
    if (dir) {
      await mkdir(path.join(dir, "raw"), { recursive: true });
      await writeFile(path.join(dir, "raw", "listing.html"), listing.body);
    }
    const parsedDocuments = [];
    const downloads = [];
    for (const document of documents) {
      const downloaded = await downloadReport(http, document);
      const parsed = parseReportWorkbook(downloaded.buffer);
      if (dir) {
        await writeFile(
          path.join(dir, "raw", `${document.documentId}.xlsx`),
          downloaded.buffer,
        );
      }
      const { buffer: _buffer, ...receipt } = downloaded;
      downloads.push({ ...document, kind: parsed.kind, labelKind: document.kind,
        labelKindMismatch: parsed.kind !== document.kind,
        ...receipt, title: parsed.title, unknownHeaders: parsed.unknownHeaders,
        rowCount: parsed.records.filter((row) => !row.skipped).length,
        skippedRowCount: parsed.records.filter((row) => row.skipped).length });
      parsedDocuments.push({ ...document, sha256: receipt.sha256, ...parsed, labelKind: document.kind });
    }
    const sourceRecords = buildSourceRecords(parsedDocuments, config);
    const listingSha256 = sha256(listing.body);
    const snapshotValue = {
      fetchedAt: new Date().toISOString(),
      listingUrl: config.baseUrl,
      listingSha256,
      documents: downloads,
      sha256: sha256(JSON.stringify(sourceRecords)),
      sourceRecords,
    };
    if (dir) await atomicWriteJson(path.join(dir, "snapshot.json"), snapshotValue);
    return snapshotValue;
  }

  async function snapshot() {
    if (!snapshotCache.has(cacheKey)) {
      snapshotCache.set(
        cacheKey,
        (snapshotPath
          ? readFile(snapshotPath, "utf8").then(JSON.parse)
          : harvestAll()
        ).catch((error) => {
          snapshotCache.delete(cacheKey);
          throw error;
        }),
      );
    }
    return snapshotCache.get(cacheKey);
  }

  return {
    key: "civicplus-xlsx-reports",
    async probe() {
      const listing = await client().text(config.baseUrl);
      const documents = parseReportListing(listing.body, {
        pageUrl: config.baseUrl,
        documentUrlPrefix: config.documentUrlPrefix,
      });
      return { status: documents.length > 0 ? "ready" : "blocked", ok: documents.length > 0, documentCount: documents.length };
    },

    async searchParcel(rawParcelIdentifier, request = {}) {
      const parcelIdentifier = normalizeParcelIdentifierForFormat(
        config.parcelIdentifierFormat,
        rawParcelIdentifier,
      );
      const current = await snapshot();
      // Conflicting-parcel permits are resolved with the same rule as the
      // bulk path, using the requested parcel's own situs as the seed.
      const requestSeed = {
        parcels: new Set([parcelIdentifier]),
        situsOf: new Map([[parcelIdentifier, request.workAddress ?? null]]),
      };
      const matches = [];
      for (const record of current.sourceRecords) {
        if (record.sourceParcelNormalized === parcelIdentifier) {
          matches.push({ record, linkResolution: null });
        } else if (record.linkBlocker === "conflicting-printed-parcels") {
          const link = resolveConflictingParcels(record, requestSeed, config);
          if (link.parcel === parcelIdentifier) {
            matches.push({ record, linkResolution: link.linkResolution });
          }
        }
      }
      if (matches.length > config.maximumResultRecords) {
        throw new PermitSourceError("Report permits for one parcel exceed the configured limit", {
          classification: "permanent",
          code: "report_result_limit_exceeded",
        });
      }
      const references = matches.map(({ record, linkResolution }) => ({
        linkResolution,
        sourceRecordId: record.permitNumber,
        recordNumber: record.permitNumber,
        detailUrl: (record.permitRows[0] ?? record.certificateRows[0]).documentUrl,
        record,
        requestedParcelIdentifier: parcelIdentifier,
        requestedPropertyId: request.requestedPropertyId ?? null,
      }));
      return Object.assign(references, {
        reconciliation: { reported: references.length, extracted: references.length },
      });
    },

    async fetchPermitDetail(reference) {
      return normalizeReportPermit(reference.record, {
        config: effectiveConfig,
        jurisdiction,
        requestedParcelIdentifier: reference.requestedParcelIdentifier,
        requestedPropertyId: reference.requestedPropertyId,
        linkResolution: reference.linkResolution ?? null,
      });
    },

    async bulkSnapshot({ outputDir }) {
      const value = await harvestAll(outputDir);
      snapshotCache.set(cacheKey, Promise.resolve(value));
      return {
        snapshot: value,
        sourceRecords: value.sourceRecords.map((record) => ({
          ...record,
          normalizable: true,
        })),
        resolveLink: (sourceRecord, seed) => resolveReportLink(sourceRecord, seed, config),
        normalize: (sourceRecord, requestedParcelIdentifier, linkResolution) =>
          normalizeReportPermit(sourceRecord, {
            config: effectiveConfig,
            jurisdiction,
            requestedParcelIdentifier,
            linkResolution,
          }),
      };
    },
  };
}
