// Harris CityView public portal (Town of Marana, AZ) over plain HTTP.
// Minimal call set, traced in headless Chrome and reproduced without scripts:
//   1. GET /Property/PropertyReview?searchKey=desc&searchValue=<parcel>
//      lists every application on the parcel, one table per module.
//   2. GET /Permit/StatusReference?referenceNumber=<number> per application:
//      summary, locations, sub-permits and submittals, server-rendered.
// Fees, inspections, conditions, contacts, contractor and valuation are shown
// only to signed-in contacts on the application; they are not requested.
import * as cheerio from "cheerio";
import { z } from "zod";

import { createStablePermitId, normalizedPermitRecordSchema } from "../contracts.mjs";
import { PermitSourceError } from "../errors.mjs";
import {
  isRoofPermit,
  normalizeParcelIdentifierForFormat,
  normalizeSourcePayload,
  parsePortalDate,
} from "../normalization.mjs";
import { pacerForHost } from "./accela.mjs";

const USER_AGENT =
  "ElephantOraclePermitHarvester/1.0 (+https://elephant.xyz; public-records-research)";
const NOT_FOUND = /(Property|Permit) Not Found/;
const ANONYMOUS_GAPS = ["fees", "inspections", "conditions", "contacts", "contractor", "valuation"];

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  minimumDelayMs: z.number().int().min(0).default(1_500),
  applicationSections: z
    .array(z.string().min(1))
    .min(1)
    .default(["Permit Applications", "Engineering Permit Applications", "Development Permit Applications"]),
  maximumDetailRecords: z.number().int().min(1).max(1_000).default(500),
  detailFingerprintVersion: z.string().min(1).default("cityview-v1"),
  parcelIdentifierFormat: z.enum(["duval-re", "broward-folio", "pima-parcel"]).default("pima-parcel"),
});

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim() || null;

function sectionsOf($) {
  return $("fieldset")
    .filter((_, element) => $(element).parents("fieldset").length === 0)
    .toArray()
    .map((element) => ({ title: clean($(element).children("legend").text()), element: $(element) }));
}

// Label/value pairs of CityView display fields ("Application Date:" -> "10/07/2021").
function displayFields($, scope) {
  const fields = {};
  scope.find(".displayField").each((_, block) => {
    const label = clean($(block).find("label").first().text())?.replace(/:$/, "");
    const value = $(block).find(".inputText").first();
    if (label && value.length) fields[label] = clean(value.text());
  });
  return fields;
}

function tableRows($, table) {
  const headers = table.find("th").toArray().map((cell) => clean($(cell).text()));
  return table
    .find("tbody > tr, tr")
    .filter((_, row) => $(row).children("td").length > 0)
    .toArray()
    .map((row) => {
      const cells = $(row).children("td").toArray().map((cell) => clean($(cell).text()));
      return headers.length === cells.length
        ? Object.fromEntries(headers.map((header, index) => [header || `column${index}`, cells[index]]))
        : { cells };
    });
}

export function parseCityViewPropertyPage(html, { baseUrl, sections }) {
  const $ = cheerio.load(html);
  if (NOT_FOUND.test($("body").text())) return { found: false, parcel: null, references: [], counts: {} };
  const details = sectionsOf($).find((section) => section.title === "Property Details");
  const parcel = details ? displayFields($, details.element)["Parcel Number"] ?? null : null;
  const references = [];
  const counts = {};
  for (const section of sectionsOf($)) {
    if (!/Applications$/.test(section.title ?? "")) continue;
    const links = section.element.find("td.activitiesReference a");
    counts[section.title] = links.length;
    if (!sections.includes(section.title)) continue;
    links.each((sourceRow, anchor) => {
      const row = $(anchor).closest("tr");
      const detail = row.next("tr.cv-tr-details");
      const detailField = (label) =>
        clean(
          detail
            .find("div")
            .filter((_, div) => clean($(div).find("label").text()) === label)
            .find(".basicText")
            .text(),
        );
      const cell = (name) => clean(row.find(`td.${name}`).text());
      const recordNumber = clean($(anchor).text());
      references.push({
        sourceRecordId: recordNumber,
        recordNumber,
        detailUrl: new URL($(anchor).attr("href"), baseUrl).toString(),
        section: section.title,
        applicationType: cell("activitiesPermitType"),
        workClass: cell("activitiesWorkClass"),
        status: cell("activitiesStatus"),
        dateIssued: cell("activitiesDate"),
        permits: detailField("Permits"),
        description: detailField("Description"),
        sourceRow: sourceRow + 1,
      });
    });
  }
  return { found: true, parcel, references, counts };
}

export function parseCityViewStatusPage(html) {
  const $ = cheerio.load(html);
  if (NOT_FOUND.test($("body").text())) return null;
  const sections = {};
  const sectionText = {};
  for (const { title, element } of sectionsOf($)) {
    if (!title) continue;
    sectionText[title] = clean(element.text());
    sections[title] = element;
  }
  const summary = sections.Summary ? displayFields($, sections.Summary) : {};
  const locations = { properties: [], addresses: [] };
  if (sections.Locations) {
    // Kind labels ("Property", "Address", "* Address") are plain spans; values are links.
    let kind = null;
    sections.Locations.find("#locations .basicText").each((_, span) => {
      const value = clean($(span).text());
      if (!value) return;
      if (!$(span).find("a").length) {
        const label = value.replace(/^\*\s*/, "");
        kind = { key: /^Property$/i.test(label) ? "properties" : /^Address$/i.test(label) ? "addresses" : "other", label: value };
        locations[kind.key] ??= [];
      } else if (kind) {
        locations[kind.key].push({ value, label: kind.label });
      }
    });
  }
  const permits = sections.Permits
    ? sections.Permits.find("fieldset.collapsibleSubSection")
        .toArray()
        .map((sub) => ({
          permitNumber: clean($(sub).children("legend").text())?.replace(/^Permit Number:\s*/, "") ?? null,
          ...displayFields($, $(sub)),
        }))
    : [];
  const submittalTable = sections.Submittals?.find("table").first();
  const submittals = submittalTable?.length ? tableRows($, submittalTable) : [];
  return {
    title: clean($("h2.tabTitle").first().text()),
    applicationNumber: clean($("p.tabSubTitle").first().text()),
    summary,
    locations,
    permits,
    submittals,
    sectionText,
  };
}

export function normalizeCityViewPermit(page, reference, { countyKey, countyName, jurisdiction, config }) {
  const parcel = reference.requestedParcelIdentifier;
  // CityView lists a permit under the parcel it was filed on; a lot split later
  // keeps the parent's permits on the child's property page. The listed parcel
  // stays in sourcePayload.locations.
  const s = page.summary;
  const permitNumber = s["Application Number"] ?? page.applicationNumber ?? reference.recordNumber;
  const type = s["Application Type"] ?? reference.applicationType;
  const description = s["Description of Work"] ?? reference.description;
  const finaled = parsePortalDate(s["Date Finaled"]);
  const address = page.locations.addresses[0]?.value ?? null;
  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({
      countyKey,
      jurisdictionKey: jurisdiction.key,
      sourceRecordId: permitNumber,
    }),
    property_id: reference.requestedPropertyId,
    parcel_identifier: parcel,
    permit_number: permitNumber,
    improvement_type: type,
    improvement_status: s["Application Status"] ?? reference.status,
    improvement_action: s["Category of Work"] ?? reference.workClass ?? null,
    permit_issue_date: parsePortalDate(s["Issued Date"] ?? reference.dateIssued),
    application_received_date: parsePortalDate(s["Application Date"]),
    // CityView sets "Date Finaled" when the final inspection passes.
    final_inspection_date: finaled,
    permit_close_date: null,
    completion_date: finaled,
    expiration_date: parsePortalDate(s["Expiration Date"]),
    opened_date: parsePortalDate(s["Application Date"]),
    source_system: config.sourceSystem,
    county_name: countyName,
    project_description: description,
    description,
    estimated_job_value: null,
    fee: null,
    countyKey,
    jurisdictionKey: jurisdiction.key,
    sourceRecordId: permitNumber,
    sourceUrl: reference.detailUrl,
    requestedParcelIdentifier: parcel,
    requestedPropertyId: reference.requestedPropertyId,
    workAddress: address,
    isRoofPermit: isRoofPermit(type, description, reference.permits),
    contractors: [],
    inspections: [],
    relatedRecords: [
      ...new Set(page.permits.map((permit) => permit.permitNumber).filter((n) => n && n !== permitNumber)),
    ],
    sourcePayload: normalizeSourcePayload({
      section: reference.section,
      pageTitle: page.title,
      summary: s,
      locations: page.locations,
      permits: page.permits,
      submittals: page.submittals,
      listing: {
        applicationType: reference.applicationType,
        workClass: reference.workClass,
        status: reference.status,
        dateIssued: reference.dateIssued,
        permits: reference.permits,
        description: reference.description,
      },
      sectionText: page.sectionText,
      notPublic: ANONYMOUS_GAPS,
      detailFingerprintVersion: config.detailFingerprintVersion,
    }),
  });
}

export function createMaranaCityViewAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const pacer = options.pacer ?? pacerForHost(config.baseUrl, config.minimumDelayMs);
  const context = {
    countyKey: options.countyKey ?? "pima",
    countyName: options.countyName ?? "Pima",
    jurisdiction,
    config,
  };

  async function get(url) {
    for (let attempt = 1; ; attempt += 1) {
      await pacer.wait();
      options.onRequest?.(url);
      const response = await fetchImpl(url, {
        headers: { "user-agent": USER_AGENT, "accept-language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      if (response.status === 429) {
        const retryAfter = response.headers.get("retry-after");
        options.onRateLimited?.(retryAfter);
        // The pacer holds every request until the full Retry-After has passed.
        pacer.limited(retryAfter);
        if (attempt >= 4) {
          throw new PermitSourceError("CityView rate limit (HTTP 429)", {
            classification: "transient",
            code: "retryable_http_status",
            status: 429,
            cause: { retryAfter },
          });
        }
        continue;
      }
      if (response.status === 403 || response.headers.get("cf-mitigated")) {
        throw new PermitSourceError("CityView answered with a challenge or denial", {
          classification: "blocked",
          code: "source_access_denied",
          status: response.status,
        });
      }
      if (!response.ok) {
        throw new PermitSourceError(`CityView returned HTTP ${response.status}`, {
          classification: response.status >= 500 ? "transient" : "permanent",
          code: "cityview_http_status",
          status: response.status,
        });
      }
      pacer.ok();
      return text;
    }
  }

  const propertyUrl = (parcel) =>
    new URL(
      `/Property/PropertyReview?searchKey=desc&searchValue=${encodeURIComponent(parcel)}`,
      config.baseUrl,
    ).toString();

  return {
    key: "cityview",
    async probe() {
      const html = await get(new URL("/Property", config.baseUrl).toString());
      return { status: "ready", ok: /Property/i.test(html), baseUrl: config.baseUrl };
    },

    async searchParcel(rawParcelIdentifier, request = {}) {
      const parcel = normalizeParcelIdentifierForFormat(config.parcelIdentifierFormat, rawParcelIdentifier);
      const html = await get(propertyUrl(parcel));
      const parsed = parseCityViewPropertyPage(html, { baseUrl: config.baseUrl, sections: config.applicationSections });
      if (parsed.found && parsed.parcel?.toUpperCase() !== parcel) {
        throw new PermitSourceError(`CityView returned parcel ${parsed.parcel} for ${parcel}`, {
          classification: "permanent",
          code: "cityview_parcel_mismatch",
        });
      }
      if (parsed.found && !/Permit Applications/.test(html)) {
        throw new PermitSourceError("CityView property page has no permit section", {
          classification: "permanent",
          code: "cityview_contract_changed",
        });
      }
      const unique = [...new Map(parsed.references.map((r) => [r.recordNumber, r])).values()];
      if (unique.length > config.maximumDetailRecords) {
        throw new PermitSourceError(
          `CityView lists ${unique.length} applications; configured limit is ${config.maximumDetailRecords}`,
          { classification: "permanent", code: "cityview_result_limit_exceeded" },
        );
      }
      const references = unique.map((reference) => ({
        ...reference,
        requestedParcelIdentifier: parcel,
        requestedPropertyId: request.requestedPropertyId ?? null,
      }));
      const listed = config.applicationSections.reduce((sum, title) => sum + (parsed.counts[title] ?? 0), 0);
      return Object.assign(references, {
        reconciliation: {
          reported: parsed.found ? listed : 0,
          extracted: references.length,
          propertyFound: parsed.found,
          sectionCounts: parsed.counts,
        },
      });
    },

    async fetchPermitDetail(reference) {
      const page = parseCityViewStatusPage(await get(reference.detailUrl));
      if (!page) {
        throw new PermitSourceError(`CityView has no status page for ${reference.recordNumber}`, {
          classification: "permanent",
          code: "cityview_permit_not_found",
        });
      }
      return normalizeCityViewPermit(page, reference, context);
    },

    async close() {},
  };
}
