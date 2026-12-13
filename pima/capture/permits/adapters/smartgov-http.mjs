// Plain-HTTP adapter for Granicus SmartGov public portals that expose the
// anonymous parcel page (/Parcels/ParcelHome). Only the calls that carry
// record data are sent:
//   per parcel  POST /Parcels/ParcelHome/ParcelSelected   302 to the parcel page
//               GET  /Parcels/ParcelDetail/Index/<guid>   applications + descriptions
//               POST /ApplicationPublic/ApplicationSearchAdvanced/SearchPage
//                    (10 rows a page; status date, primary contact and contractor)
//   per permit  GET  /PermittingPublic/PermitLandingPagePublic/Index/<guid>
// Every landing-page section is kept as text and tables in sourcePayload.
import * as cheerio from "cheerio";
import { z } from "zod";

import {
  createStablePermitId,
  normalizedPermitRecordSchema,
} from "../contracts.mjs";
import { PermitSourceError } from "../errors.mjs";
import {
  normalizeParcelIdentifierForFormat,
  normalizeSourcePayload,
} from "../normalization.mjs";
import { pacerForHost } from "./accela.mjs";

const USER_AGENT =
  "ElephantOraclePermitHarvester/1.0 (+https://elephant.xyz; public-records-research)";
const GUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SEARCH_PAGE_SIZE = 10;

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  module: z.string().min(1).default("Permitting"),
  minimumDelayMs: z.number().int().min(0).default(1_500),
  transport: z.literal("http").default("http"),
  maximumSearchPages: z.number().int().min(1).max(200).default(10),
  maximumDetailRecords: z.number().int().min(1).max(2_000).default(100),
  detailFingerprintVersion: z.string().min(1).default("smartgov-http-v1"),
  parcelIdentifierFormat: z
    .enum(["duval-re", "broward-folio", "pima-parcel"])
    .default("pima-parcel"),
});

function text(value) {
  const normalized = String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized && normalized !== "- -" ? normalized : null;
}

function plainText($, element) {
  const copy = $(element).clone();
  copy.find("script, style, noscript, input, a[id^='note_link_']").remove();
  copy.find("div, td, th, tr, li, p, br, span, address, h5").after(" ");
  return text(copy.text());
}

export function isoDate(value) {
  const match = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(value ?? "");
  return match
    ? `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`
    : null;
}

function guidFrom(value) {
  return new RegExp(GUID, "i").exec(value ?? "")?.[0]?.toLowerCase() ?? null;
}

// Random-looking token the portal's own FormSupport.requestVerificationString
// adds to every form post (a double-submit guard, not a challenge).
export function formValidatorToken(now = Date.now()) {
  const letter = () => String.fromCharCode(97 + Math.floor(Math.random() * 26));
  const value = `${letter()}${Math.floor(now / 1000) * 1000}${letter()}`;
  const position = Math.floor(Math.random() * 10);
  return `${value.slice(0, position)}${letter()}${letter()}${letter()}${value.slice(position)}`;
}

function tables($, root) {
  return $(root)
    .find("table")
    .toArray()
    .map((table) => {
      const headers = $(table)
        .find("thead th, thead td")
        .toArray()
        .map((cell) => text($(cell).text()) ?? "");
      const rows = $(table)
        .find(headers.length ? "tbody tr" : "tr")
        .toArray()
        .map((row) =>
          $(row)
            .children("td, th")
            .toArray()
            .map((cell) => plainText($, cell)),
        )
        .filter((cells) => cells.some(Boolean));
      return headers.length
        ? {
            headers,
            rows: rows.map((cells) =>
              Object.fromEntries(headers.map((header, index) => [header || `column${index + 1}`, cells[index] ?? null])),
            ),
          }
        : { headers: null, rows };
    })
    .filter((table) => table.rows.length);
}

// Parcel page: parcel attributes, zoning and every linked application.
export function parseSmartGovParcelPage(html, { pageUrl } = {}) {
  const $ = cheerio.load(html);
  const title = text($(".min-template-content-title").first().text());
  const parcelNumber = /Parcel Detail:\s*(\S+)/i.exec(title ?? "")?.[1] ?? null;
  if (!parcelNumber || !$(".permit-alert-container").length) {
    throw new PermitSourceError("SmartGov parcel page is missing its parcel header", {
      classification: "permanent",
      code: "smartgov_parcel_page_contract_changed",
    });
  }
  const alert = $(".permit-alert-container").first();
  const counts = {};
  alert.find(".permit-inspections-container .alert-label-small").each((_, label) => {
    const name = text($(label).text())?.replace(/:$/, "");
    const value = Number(text($(label).next(".alert-value").text()));
    if (name && Number.isInteger(value)) counts[name] = value;
  });
  const details = {};
  $("#detail-section tr").each((_, row) => {
    const label = text($(row).find(".td-label").text())?.replace(/:$/, "");
    if (label) details[label] = text($(row).find(".td-value").text());
  });
  const applications = [];
  $("#applications-section > div.row").each((_, row) => {
    const anchor = $(row).find("a[href*='/Index/']").first();
    if (anchor.length) {
      const href = anchor.attr("href");
      const columns = $(row).children("div");
      const lines = columns
        .first()
        .children("div")
        .toArray()
        .map((line) => text($(line).text()));
      const dates = {};
      columns
        .eq(1)
        .children("div")
        .each((__, line) => {
          const match = /^([A-Za-z ]+):\s*(.*)$/.exec(text($(line).text()) ?? "");
          if (match) dates[match[1].trim()] = text(match[2]);
        });
      applications.push({
        caseId: guidFrom(href),
        permitNumber: text(anchor.text()),
        landingPath: new URL(href, pageUrl ?? "https://invalid.example").pathname,
        module: /^\/([A-Za-z]+)Public\//.exec(href)?.[1] ?? null,
        permitType: lines[1] ?? null,
        status: lines[2] ?? null,
        submitted: dates.Submitted ?? null,
        issued: dates.Issued ?? null,
        closed: dates.Closed ?? null,
        description: null,
        text: plainText($, row),
      });
      return;
    }
    const current = applications.at(-1);
    if (current && /Project Description/i.test($(row).find("h5").text())) {
      current.description = text($(row).find(".col-lg-12").text());
      current.text = text(`${current.text} ${plainText($, row) ?? ""}`);
    }
  });
  const reportedApplications = Object.keys(counts).length
    ? Object.values(counts).reduce((sum, value) => sum + value, 0)
    : null;
  // The portal omits the section when the parcel has no applications.
  if (!$("#applications-section").length && reportedApplications !== 0) {
    throw new PermitSourceError("SmartGov parcel page has applications but no applications section", {
      classification: "permanent",
      code: "smartgov_parcel_page_contract_changed",
    });
  }
  return {
    parcelId: $("#Id").attr("value")?.toLowerCase() ?? guidFrom(pageUrl),
    parcelNumber,
    counts,
    reportedApplications,
    summaryText: plainText($, alert),
    details,
    zoning: tables($, $("#zoning-section"))[0]?.rows ?? [],
    applications,
  };
}

// /Parcels/ParcelSearch?query=... : where ParcelSelected sends a parcel it
// cannot resolve to exactly one active parcel.
export function parseSmartGovParcelSearchPage(html) {
  const $ = cheerio.load(html);
  const results = $("#search-results");
  if (!results.length) {
    throw new PermitSourceError("SmartGov parcel search page has no result container", {
      classification: "permanent",
      code: "smartgov_parcel_search_contract_changed",
    });
  }
  return {
    noResults: /No results found/i.test(results.text()),
    parcels: results
      .find("a[href*='/Parcels/ParcelDetail/Index/']")
      .toArray()
      .map((anchor) => ({
        parcelNumber: text($(anchor).text()),
        parcelId: guidFrom($(anchor).attr("href")),
        href: $(anchor).attr("href"),
      })),
  };
}

// ApplicationSearchAdvanced/SearchPage fragment (10 rows a page).
export function parseSmartGovSearchResults(html) {
  const $ = cheerio.load(html);
  const summary = text($.root().text()) ?? "";
  const total = Number(
    (/Page \d+ of (\d+)/i.exec(summary) ?? /(\d+) results?/i.exec(summary))?.[1] ?? NaN,
  );
  const rows = $(".search-result-item")
    .toArray()
    .map((item) => {
      const anchor = $(item).find(".search-result-title a").first();
      const columns = $(item).find(".row").first().children("div");
      const lines = (index) =>
        columns
          .eq(index)
          .children("div")
          .toArray()
          .map((line) => text($(line).text()))
          .filter(Boolean);
      const [permitType = null, statusLine = null] = lines(0);
      const statusMatch = /^(.*),\s*(\d{1,2}\/\d{1,2}\/\d{4})$/.exec(statusLine ?? "");
      const parties = lines(2);
      return {
        caseId: guidFrom(anchor.attr("onclick")),
        permitNumber: text(anchor.text()),
        permitType,
        status: statusMatch ? text(statusMatch[1]) : statusLine,
        statusDate: statusMatch ? isoDate(statusMatch[2]) : null,
        addressLines: lines(1),
        // The portal prints the primary contact, then the primary contractor,
        // without labels; a single name cannot be attributed safely.
        parties,
        primaryContact: parties.length === 2 ? parties[0] : null,
        primaryContractor: parties.length === 2 ? parties[1] : null,
        text: plainText($, item),
      };
    });
  return {
    total: Number.isInteger(total) ? total : rows.length ? null : 0,
    noResults: /No results found/i.test(summary) || (rows.length === 0 && !summary),
    rows,
  };
}

const SECTION_DATE_LABELS = {
  Created: "created",
  Submitted: "submitted",
  Approved: "approved",
  Issued: "issued",
  Closed: "closed",
  Finaled: "finaled",
  "Application Expires": "expires",
};

// Permit landing page: header plus every rendered section.
export function parseSmartGovLandingPage(html) {
  const $ = cheerio.load(html);
  const header = $(".landing-page-top-section-div").first();
  if (!header.length) {
    throw new PermitSourceError("SmartGov landing page has no header section", {
      classification: "permanent",
      code: "smartgov_landing_contract_changed",
    });
  }
  const headerFields = {};
  header.find("td.case-header-field-label").each((_, cell) => {
    const value = $(cell).next("td.case-header-field-value");
    if (value.length) {
      headerFields[text($(cell).text())] = {
        value: text(value.find("span").first().text()) ?? text(value.text()),
        badge: text(value.find(".case-header-status-badge").text()),
      };
    }
  });
  const category = header
    .find("td.case-header-field-label[colspan]")
    .toArray()
    .map((cell) => text($(cell).text()))
    .find(Boolean);
  const sections = $("section.landing-page-case-child-section")
    .toArray()
    .map((section) => ({
      id: $(section).attr("id"),
      title: text($(section).find(".section-collapsible-info").first().text()),
      text: plainText($, $(section).find("[id$='_panel']").first()),
      tables: tables($, section).filter((table) => table.headers),
    }));
  const dates = {};
  $(".case-main-section-table-right tr").each((_, row) => {
    const label = text($(row).find(".project-section-field-label").text());
    const key = SECTION_DATE_LABELS[label];
    if (key) dates[key] = isoDate($(row).find(".project-section-field-value").text());
  });
  const locationCells = $(".case-main-section-table-left tr")
    .toArray()
    .map((row) => text($(row).find("td").first().text()))
    .filter((value) => value && value !== "Location");
  const parcelLinks = $("a[href*='/Parcels/ParcelDetail/Index/']")
    .toArray()
    .map((anchor) => text($(anchor).text()))
    .filter(Boolean);
  const fee = text(header.find(".landing-page-payment-container").text())?.replace(/\s/g, "");
  // An application not yet given a record number is listed and headed by its
  // reference number alone.
  const number = headerFields["Record Number"] ?? headerFields["Reference Number"];
  return {
    caseId: $("#Id").attr("value")?.toLowerCase() ?? null,
    permitType: text(header.find(".case-header-title").first().text()),
    category: category ?? null,
    permitNumber: number?.value ?? null,
    status: number?.badge ?? null,
    referenceNumber: headerFields["Reference Number"]?.value ?? null,
    headerFields: Object.fromEntries(
      Object.entries(headerFields).map(([label, field]) => [label, field.value]),
    ),
    currentFeesDue: fee ? Number(fee.replace(/[$,]/g, "")) : null,
    headerText: plainText($, header),
    workAddress: text(locationCells.join(", ")),
    dates,
    parcelNumbers: [...new Set(parcelLinks.map((value) => value.replace(/[-\s]/g, "").toUpperCase()))],
    sections,
  };
}

function sectionRows(landing, pattern) {
  return landing.sections
    .filter((section) => pattern.test(section.id ?? ""))
    .flatMap((section) => section.tables.flatMap((table) => table.rows));
}

function pick(row, ...names) {
  for (const name of names) {
    const key = Object.keys(row).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
    if (key && row[key]) return row[key];
  }
  return null;
}

export function normalizeSmartGovHttpPermit(
  landing,
  reference,
  { countyKey, countyName, jurisdiction, config },
) {
  const requestedParcelIdentifier = reference.requestedParcelIdentifier;
  if (!landing.permitNumber || landing.permitNumber !== reference.permitNumber) {
    throw new PermitSourceError("SmartGov landing page record number differs from the reference", {
      classification: "permanent",
      code: "smartgov_identity_mismatch",
    });
  }
  // The requested parcel's own page may list a permit filed on a neighbouring
  // or parent parcel (subdivision grading, floodplain); the source links it, so
  // it stays, with the filed parcel kept in sourceParcelIdentifiers.
  if (
    !reference.parcelEntry &&
    landing.parcelNumbers.length &&
    !landing.parcelNumbers.includes(requestedParcelIdentifier)
  ) {
    throw new PermitSourceError(
      `SmartGov permit ${landing.permitNumber} is not linked to parcel ${requestedParcelIdentifier}`,
      { classification: "permanent", code: "smartgov_parcel_mismatch" },
    );
  }
  const entry = reference.parcelEntry ?? {};
  const search = reference.searchRow ?? {};
  const permitType = landing.permitType ?? entry.permitType ?? search.permitType ?? null;
  const description = entry.description ?? null;
  const contractors = [];
  for (const row of sectionRows(landing, /contractor/i)) {
    const businessName = pick(row, "Contractor", "Business", "Name", "Company");
    if (businessName) {
      contractors.push({
        businessName,
        licenseNumber: pick(row, "License", "License Number"),
        qualifierName: null,
        sourceRole: pick(row, "Type", "Role") ?? "contractor",
        phone: pick(row, "Phone"),
        email: pick(row, "Email"),
      });
    }
  }
  if (search.primaryContractor && !contractors.some((c) => c.businessName === search.primaryContractor)) {
    contractors.push({
      businessName: search.primaryContractor,
      licenseNumber: null,
      qualifierName: null,
      sourceRole: "primary contractor",
      phone: null,
      email: null,
    });
  }
  const inspections = sectionRows(landing, /inspection/i)
    .map((row) => ({
      inspectionType: pick(row, "Inspection", "Inspection Type", "Type"),
      inspectionDate: isoDate(pick(row, "Completed", "Date", "Result Date", "Scheduled") ?? ""),
      result: pick(row, "Result", "Status"),
    }))
    .filter((inspection) => inspection.inspectionType);
  const contacts = sectionRows(landing, /contact/i).map((row) => ({
    name: pick(row, "Contact", "Name"),
    role: pick(row, "Role", "Type"),
  }));
  const valuation = sectionRows(landing, /valuation/i)
    .map((row) => Number(String(pick(row, "Total", "Value", "Valuation") ?? "").replace(/[$,]/g, "")))
    .find((value) => Number.isFinite(value) && value >= 0);
  const feeTotal = sectionRows(landing, /fee/i)
    .map((row) => Number(String(pick(row, "Amount", "Total", "Fee") ?? "").replace(/[$,]/g, "")))
    .filter((value) => Number.isFinite(value) && value >= 0);
  const dates = landing.dates;
  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({
      countyKey,
      jurisdictionKey: jurisdiction.key,
      sourceRecordId: reference.sourceRecordId,
    }),
    property_id: reference.requestedPropertyId ?? null,
    parcel_identifier: requestedParcelIdentifier,
    permit_number: landing.permitNumber,
    improvement_type: permitType,
    improvement_status: landing.status ?? entry.status ?? search.status ?? null,
    improvement_action: null,
    permit_issue_date: dates.issued ?? isoDate(entry.issued),
    application_received_date: dates.submitted ?? isoDate(entry.submitted),
    final_inspection_date:
      inspections
        .filter((inspection) => /final/i.test(inspection.inspectionType) && /pass|approved/i.test(inspection.result ?? ""))
        .map((inspection) => inspection.inspectionDate)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null,
    permit_close_date: dates.closed ?? isoDate(entry.closed),
    completion_date: dates.finaled ?? null,
    expiration_date: dates.expires ?? null,
    opened_date: dates.created ?? dates.submitted ?? isoDate(entry.submitted),
    source_system: config.sourceSystem,
    county_name: countyName,
    project_description: description,
    description,
    estimated_job_value: valuation ?? null,
    fee: feeTotal.length ? feeTotal.reduce((sum, value) => sum + value, 0) : null,
    countyKey,
    jurisdictionKey: jurisdiction.key,
    sourceRecordId: reference.sourceRecordId,
    sourceUrl: reference.detailUrl,
    requestedParcelIdentifier,
    requestedPropertyId: reference.requestedPropertyId ?? null,
    workAddress: landing.workAddress ?? (search.addressLines?.join(", ") || null),
    isRoofPermit: /roof/i.test(`${permitType ?? ""} ${description ?? ""}`),
    contractors,
    inspections,
    relatedRecords: sectionRows(landing, /association|related|child/i)
      .map((row) => pick(row, "Application Number", "Case Number", "Record Number", "Number"))
      .filter((value) => value && value !== landing.permitNumber),
    sourcePayload: normalizeSourcePayload({
      caseId: reference.sourceRecordId,
      parcelId: reference.parcelId ?? null,
      category: landing.category,
      referenceNumber: landing.referenceNumber,
      headerFields: landing.headerFields,
      headerText: landing.headerText,
      currentFeesDue: landing.currentFeesDue,
      dates,
      contacts,
      sourceParcelIdentifiers: landing.parcelNumbers,
      sections: landing.sections,
      parcelPageEntry: reference.parcelEntry ?? null,
      searchRow: reference.searchRow ?? null,
      detailFingerprintVersion: config.detailFingerprintVersion,
    }),
  });
}

function rateLimited(retryAfter) {
  return new PermitSourceError("SmartGov rate limit (HTTP 429)", {
    classification: "transient",
    code: "retryable_http_status",
    status: 429,
    cause: { retryAfter },
  });
}

export function createSmartGovHttpAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  const origin = new URL(config.baseUrl).origin;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const pacer = options.pacer ?? pacerForHost(origin, config.minimumDelayMs);
  const stats = { requests: 0, byKind: {}, rateLimited: [], challenged: [] };
  const countyKey = options.countyKey ?? jurisdiction.countyKey ?? "pima";
  const countyName = options.countyName ?? jurisdiction.countyName ?? "Pima";

  async function request(kind, path, { body = null, accept = [200] } = {}) {
    const url = new URL(path, origin).toString();
    for (let attempt = 1; ; attempt += 1) {
      await pacer.wait();
      stats.requests += 1;
      stats.byKind[kind] = (stats.byKind[kind] ?? 0) + 1;
      const response = await fetchImpl(url, {
        method: body === null ? "GET" : "POST",
        redirect: "manual",
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html, */*; q=0.01",
          ...(body === null
            ? {}
            : {
                "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
                "x-requested-with": "XMLHttpRequest",
                origin,
                referer: origin + "/",
              }),
        },
        body: body ?? undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 429) {
        await response.arrayBuffer();
        const retryAfter = response.headers.get("retry-after");
        stats.rateLimited.push(retryAfter);
        // The pacer holds every request until Retry-After has passed.
        pacer.limited(retryAfter);
        if (attempt >= 4) throw rateLimited(retryAfter);
        continue;
      }
      const responseText = await response.text();
      // AWS WAF in front of the portal answers excess traffic with a CAPTCHA
      // page (HTTP 405, x-amzn-waf-action: captcha). Never solve it: pause the
      // whole host and fail the task as blocked.
      const wafAction = response.headers.get("x-amzn-waf-action");
      if (wafAction || /<title>\s*Human Verification/i.test(responseText.slice(0, 2000))) {
        stats.challenged.push({ kind, status: response.status, wafAction, at: new Date().toISOString() });
        pacer.limited(options.challengeCooldownSeconds ?? 900);
        throw new PermitSourceError(`SmartGov WAF answered ${kind} with a ${wafAction ?? "challenge"} page`, {
          classification: "blocked",
          code: "smartgov_waf_challenge",
          status: response.status,
        });
      }
      pacer.ok();
      if (!accept.includes(response.status)) {
        throw new PermitSourceError(`SmartGov ${kind} returned HTTP ${response.status}`, {
          classification: response.status >= 500 ? "transient" : "permanent",
          code: "smartgov_http_status",
          status: response.status,
        });
      }
      if (/captcha|access denied|log ?in to continue/i.test(responseText.slice(0, 5000))) {
        throw new PermitSourceError("SmartGov answered with a challenge or login page", {
          classification: "blocked",
          code: "smartgov_blocked",
        });
      }
      return { url, status: response.status, location: response.headers.get("location"), text: responseText };
    }
  }

  async function parcelPages(parcelIdentifier) {
    const selected = await request("parcel-select", "/Parcels/ParcelHome/ParcelSelected", {
      body: new URLSearchParams({ _conv: "1", parcelSearch: parcelIdentifier }).toString(),
      accept: [302],
    });
    const location = selected.location ?? "";
    if (/\/Parcels\/ParcelDetail\/Index\//i.test(location)) {
      const page = await request("parcel-page", location);
      return [parseSmartGovParcelPage(page.text, { pageUrl: page.url })];
    }
    if (!/\/Parcels\/ParcelSearch/i.test(location)) {
      throw new PermitSourceError(`SmartGov parcel selection redirected to ${location || "nowhere"}`, {
        classification: "permanent",
        code: "smartgov_parcel_select_contract_changed",
      });
    }
    const search = parseSmartGovParcelSearchPage((await request("parcel-search", location)).text);
    if (search.noResults) return [];
    const pages = [];
    for (const parcel of search.parcels.filter(
      (candidate) => candidate.parcelNumber?.replace(/[-\s]/g, "").toUpperCase() === parcelIdentifier,
    )) {
      const page = await request("parcel-page", parcel.href);
      pages.push(parseSmartGovParcelPage(page.text, { pageUrl: page.url }));
    }
    if (!pages.length) {
      throw new PermitSourceError("SmartGov parcel search returned parcels but none matched exactly", {
        classification: "permanent",
        code: "smartgov_parcel_ambiguous",
      });
    }
    return pages;
  }

  async function searchRows(parcelIdentifier) {
    const rows = [];
    let total = null;
    for (let page = 0; ; page += 1) {
      if (page >= config.maximumSearchPages) {
        throw new PermitSourceError("SmartGov search pagination exceeded the configured page limit", {
          classification: "permanent",
          code: "smartgov_page_limit_exceeded",
        });
      }
      const body = new URLSearchParams({
        _conv: "1",
        Module: config.module,
        "PrimaryParcel.Parcel.ParcelNumber": parcelIdentifier,
        _applicationSearchPage: String(page),
        __submitFormValidator__: formValidatorToken(),
        "ILS-Ajax": "Y",
      });
      const parsed = parseSmartGovSearchResults(
        (await request("search-page", "/ApplicationPublic/ApplicationSearchAdvanced/SearchPage", { body: body.toString() })).text,
      );
      total ??= parsed.total;
      rows.push(...parsed.rows);
      if (parsed.rows.length < SEARCH_PAGE_SIZE || (total !== null && rows.length >= total)) break;
    }
    return { total, rows };
  }

  return {
    key: "smartgov-http",
    stats,
    async probe() {
      const page = await request("probe", "/Parcels/ParcelHome");
      if (!/ParcelHome\/ParcelSelected/.test(page.text)) {
        throw new PermitSourceError("SmartGov parcel search form is unavailable", {
          classification: "blocked",
          code: "smartgov_search_contract_changed",
        });
      }
      return { status: "ready", ok: true };
    },

    async searchParcel(rawParcelIdentifier, request_ = {}) {
      const parcelIdentifier = normalizeParcelIdentifierForFormat(
        config.parcelIdentifierFormat,
        rawParcelIdentifier,
      );
      const pages = await parcelPages(parcelIdentifier);
      const entries = new Map();
      let otherModule = 0;
      for (const page of pages) {
        for (const application of page.applications) {
          if (application.module !== "Permitting") {
            otherModule += 1;
            continue;
          }
          entries.set(application.caseId, { ...application, parcelId: page.parcelId });
        }
      }
      // The search adds the status date and the primary contact/contractor;
      // it can only return cases already linked to the parcel, so it is
      // skipped when the parcel page lists none (unless the parcel is unknown).
      const search = entries.size || !pages.length ? await searchRows(parcelIdentifier) : { total: 0, rows: [] };
      const searchById = new Map(search.rows.map((row) => [row.caseId, row]));
      const references = [...entries.values()].map((entry) => ({
        sourceRecordId: entry.caseId,
        permitNumber: entry.permitNumber,
        detailUrl: new URL(entry.landingPath, origin).toString(),
        permitType: entry.permitType,
        status: entry.status,
        parcelId: entry.parcelId,
        parcelEntry: entry,
        searchRow: searchById.get(entry.caseId) ?? null,
      }));
      const searchOnly = search.rows.filter((row) => row.caseId && !entries.has(row.caseId));
      for (const row of searchOnly) {
        references.push({
          sourceRecordId: row.caseId,
          permitNumber: row.permitNumber,
          detailUrl: new URL(`/PermittingPublic/PermitLandingPagePublic/Index/${row.caseId}`, origin).toString(),
          permitType: row.permitType,
          status: row.status,
          parcelId: null,
          parcelEntry: null,
          searchRow: row,
        });
      }
      if (references.length > config.maximumDetailRecords) {
        throw new PermitSourceError(
          `SmartGov returned ${references.length} permits; configured limit is ${config.maximumDetailRecords}`,
          { classification: "permanent", code: "smartgov_result_limit_exceeded" },
        );
      }
      const listed = pages.reduce((sum, page) => sum + page.applications.length, 0);
      const reported = pages.length && pages.every((page) => page.reportedApplications !== null)
        ? pages.reduce((sum, page) => sum + page.reportedApplications, 0)
        : null;
      // The Pending/Issued/Closed counts leave out cancelled and similar
      // states, so the list may be longer than the counts but never shorter.
      if (reported !== null && listed < reported) {
        throw new PermitSourceError(
          `SmartGov parcel page reports ${reported} applications but lists ${listed}`,
          { classification: "permanent", code: "smartgov_reconciliation_mismatch" },
        );
      }
      if (search.total !== null && search.total !== search.rows.length) {
        throw new PermitSourceError(
          `SmartGov search reported ${search.total} rows but ${search.rows.length} were read`,
          { classification: "permanent", code: "smartgov_reconciliation_mismatch" },
        );
      }
      const result = references.map((reference) => ({
        ...reference,
        requestedParcelIdentifier: parcelIdentifier,
        requestedPropertyId: request_.requestedPropertyId ?? null,
      }));
      return Object.assign(result, {
        reconciliation: {
          parcelFound: pages.length > 0,
          reported,
          listed,
          otherModule,
          extracted: references.length,
          searchReported: search.total,
          searchOnly: searchOnly.length,
        },
        parcel: pages.map(({ parcelId, parcelNumber, counts, summaryText, details, zoning }) => ({
          parcelId,
          parcelNumber,
          counts,
          summaryText,
          details,
          zoning,
        })),
      });
    },

    async fetchPermitDetail(reference) {
      const page = await request("landing", new URL(reference.detailUrl).pathname);
      return normalizeSmartGovHttpPermit(parseSmartGovLandingPage(page.text), reference, {
        countyKey,
        countyName,
        jurisdiction,
        config,
      });
    },

    async close() {},
  };
}
