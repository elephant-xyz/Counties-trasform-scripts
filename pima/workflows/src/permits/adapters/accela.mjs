import { existsSync } from "node:fs";

import * as cheerio from "cheerio";
import { z } from "zod";

import {
  createStablePermitId,
  normalizedPermitRecordSchema,
} from "../contracts.mjs";
import {
  normalizeParcelIdentifierForFormat,
  normalizeSourcePayload,
} from "../normalization.mjs";
import { PermitSourceError } from "../errors.mjs";
import { createAccelaHttpClient, enrichAccelaRecord } from "./accela-http.mjs";

const SELECTORS = Object.freeze({
  parcel: "#ctl00_PlaceHolderMain_generalSearchForm_txtGSParcelNo",
  startDate: "#ctl00_PlaceHolderMain_generalSearchForm_txtGSStartDate",
  endDate: "#ctl00_PlaceHolderMain_generalSearchForm_txtGSEndDate",
  submit: "#ctl00_PlaceHolderMain_btnNewSearch",
});
const RESULT_LINKS = 'a[href*="/Cap/CapDetail.aspx"]';
const SKIPPED_RESOURCES = new Set(["image", "stylesheet", "font", "media"]);
const NO_RECORDS_PATTERN =
  /no records found|no record was found|search returned no results/i;

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  agencyCode: z.string().min(1),
  module: z.string().min(1).default("Building"),
  contentFrameName: z.string().min(1).nullable().default(null),
  minimumDelayMs: z.number().int().min(0).default(0),
  transport: z.enum(["browser", "http"]).default("browser"),
  maximumSearchPages: z.number().int().min(1).max(200).default(5),
  maximumDetailRecords: z.number().int().min(1).max(2_000).default(100),
  detailFingerprintVersion: z.string().min(1).default("accela-v1"),
  parcelIdentifierFormat: z
    .enum(["duval-re", "broward-folio", "pima-parcel"])
    .default("broward-folio"),
});

function text(value) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

function dateFromText(value, label) {
  const match = new RegExp(
    `${label}\\s*:?\\s*(\\d{1,2}/\\d{1,2}/\\d{4})`,
    "i",
  ).exec(value);
  if (!match) return null;
  const parsed = new Date(match[1]);
  return Number.isNaN(parsed.valueOf())
    ? null
    : parsed.toISOString().slice(0, 10);
}

function recordNumberFromUrl(url) {
  const parsed = new URL(url);
  const parts = ["capID1", "capID2", "capID3"]
    .map((key) => parsed.searchParams.get(key))
    .filter(Boolean);
  return parts.length === 3 ? parts.join("-") : null;
}

export function parseAccelaSearchPage(
  html,
  { pageUrl, sourcePage = 1 } = {},
) {
  const $ = cheerio.load(html);
  const summary = text(
    $(".ACA_SmLabel")
      .toArray()
      .map((element) => $(element).text())
      .join(" "),
  );
  const reportedTotal = Number(
    (/of\s+(\d+)\s+records?\s+found/i.exec(summary ?? "") ??
      /Showing\s+\d+-\d+\s+of\s+(\d+)(?![\d+])/i.exec(summary ?? ""))?.[1] ?? NaN,
  );
  const references = [];
  $('a[href*="/Cap/CapDetail.aspx"]').each((_, element) => {
    const anchor = $(element);
    const href = anchor.attr("href");
    if (!href) return;
    const detailUrl = new URL(href, pageUrl).toString();
    const row = anchor.closest("tr");
    const cells = row
      .find("td")
      .toArray()
      .map((cell) => text($(cell).text()));
    // Agencies order the grid differently; prefer the header names.
    const headers = row
      .closest("table")
      .find("tr")
      .toArray()
      .map((tr) => $(tr).children("th, td").toArray().map((c) => text($(c).text())))
      .find((names) => names.includes("Record Number"));
    const column = (...names) => {
      const index = headers?.findIndex((name) => names.includes(name)) ?? -1;
      return index >= 0 ? (cells[index] ?? null) : undefined;
    };
    references.push({
      sourceRecordId:
        text(anchor.text()) ?? recordNumberFromUrl(detailUrl) ?? detailUrl,
      recordNumber: text(anchor.text()),
      detailUrl,
      date: column("Date") ?? null,
      address: column("Address") ?? (headers ? null : (cells[2] ?? null)),
      description:
        column("Description", "Project Name") ?? (headers ? null : (cells[3] ?? null)),
      status: column("Status") ?? (headers ? null : (cells[4] ?? null)),
      recordType: column("Record Type") ?? (headers ? null : (cells[5] ?? null)),
      sourcePage,
    });
  });
  // Unsubmitted applications are counted and listed, but have no record page.
  const drafts = $('[id$="lblPermitNumber"]')
    .toArray()
    .filter((element) => /^\d{2}TMP-/.test($(element).text().trim()) && !$(element).closest("a").length)
    .length;
  return {
    references,
    drafts,
    reportedTotal: Number.isInteger(reportedTotal) ? reportedTotal : null,
    noRecords: NO_RECORDS_PATTERN.test(text($("body").text()) ?? ""),
    hasNext: $('a[href*="__doPostBack"]').toArray().some((element) =>
      /^next\s*>?$/i.test(text($(element).text()) ?? ""),
    ),
  };
}

export function normalizeAccelaPermitDetail(
  html,
  reference,
  {
    countyKey = "broward",
    countyName = "Broward",
    jurisdiction,
    config,
    requestedParcelIdentifier,
    requestedPropertyId = null,
  },
) {
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();
  $("span, div, td, label").after(" ");
  const rawText = text($("body").text()) ?? "";
  const header =
    /Record\s+([A-Z0-9][A-Z0-9./_-]+)\s*:\s*(.*?)\s+Record Status:\s*(.*?)(?:Click here|Add to (?:Existing )?Collection|Work Location|Record Details|$)/i.exec(
      rawText,
    );
  const permitNumber =
    header?.[1] ?? reference.recordNumber ?? reference.sourceRecordId;
  const permitType = text(header?.[2]) ?? reference.recordType;
  const status = text(header?.[3]) ?? reference.status;
  const sourceParcel =
    /Parcel Number:?\s*([A-Z0-9-]{8,20})/i.exec(rawText)?.[1]
      ?.replace(/[-\s]/g, "")
      .toUpperCase() ?? null;
  // The parcel search returns every record linked to the parcel, but the
  // detail page shows only the record's primary parcel (often a neighbouring
  // lot); that parcel is kept in sourcePayload.sourceParcelIdentifier.
  const workAddress =
    text(/Work Location\s+(.*?)(?:\*|Record Details)/i.exec(rawText)?.[1]) ??
    reference.address;
  const description =
    text(
      /Project Description:\s*(.*?)(?:Owner:|More Details|Estimated Job Value|Parcel Number|$)/i.exec(
        rawText,
      )?.[1],
    ) ?? reference.description;
  const licensedProfessional = text(
    /Licensed Professional:\s*(.*?)(?:Project Description|More Details|$)/i.exec(
      rawText,
    )?.[1],
  );
  const license = text(
    /\b(?:License|License Number|State License)\s*:?\s*([A-Z0-9-]{4,30})/i.exec(
      licensedProfessional ?? "",
    )?.[1],
  );
  const contractorBusinessName = licensedProfessional
    ? text(
        licensedProfessional.replace(
          /\b(?:License|License Number|State License)\s*:?\s*[A-Z0-9-]{4,30}\b/i,
          "",
        ),
      )
    : null;
  const valueText =
    /Estimated Job Value\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(
      rawText,
    )?.[1] ?? null;
  const estimatedValue = valueText
    ? Number(valueText.replaceAll(",", ""))
    : null;

  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({
      countyKey,
      jurisdictionKey: jurisdiction.key,
      sourceRecordId: permitNumber,
    }),
    property_id: requestedPropertyId,
    parcel_identifier: requestedParcelIdentifier,
    permit_number: permitNumber,
    improvement_type: permitType,
    improvement_status: status,
    improvement_action: null,
    permit_issue_date: dateFromText(rawText, "Issued Date"),
    application_received_date: dateFromText(
      rawText,
      "Application Submitted",
    ),
    final_inspection_date: dateFromText(rawText, "Final Inspection"),
    permit_close_date: dateFromText(rawText, "Closed Date"),
    completion_date: dateFromText(rawText, "Completion Date"),
    expiration_date: dateFromText(rawText, "Expiration Date"),
    opened_date:
      dateFromText(rawText, "Opened Date") ??
      dateFromText(`Date ${reference.date ?? ""}`, "Date"),
    source_system: config.sourceSystem,
    county_name: countyName,
    project_description: description,
    description,
    estimated_job_value:
      Number.isFinite(estimatedValue) && estimatedValue >= 0
        ? estimatedValue
        : null,
    fee: null,
    countyKey,
    jurisdictionKey: jurisdiction.key,
    sourceRecordId: permitNumber,
    sourceUrl: reference.detailUrl,
    requestedParcelIdentifier,
    requestedPropertyId,
    workAddress,
    isRoofPermit: /roof/i.test(
      `${permitType ?? ""} ${description ?? ""}`,
    ),
    contractors: contractorBusinessName
      ? [
          {
            businessName: contractorBusinessName,
            licenseNumber: license,
            qualifierName: null,
            sourceRole: "licensed professional",
            phone: null,
            email: null,
          },
        ]
      : [],
    inspections: [],
    relatedRecords: [],
    sourcePayload: normalizeSourcePayload({
      agencyCode: config.agencyCode,
      module: config.module,
      sourceParcelIdentifier: sourceParcel,
      applicant: text(
        /Applicant:\s*(.*?)(?:Licensed Professional|Project Description|$)/i.exec(
          rawText,
        )?.[1],
      ),
      detailFingerprintVersion: config.detailFingerprintVersion,
    }),
  });
}

// Spacing shared by every worker on one egress. A 429 pauses all requests for
// the source's Retry-After and doubles the spacing; each run of clean requests
// eases it back toward the configured minimum.
export function createAdaptivePacer({
  minimumDelayMs,
  maximumDelayMs = 60_000,
  easeAfter = 50,
}) {
  let delayMs = minimumDelayMs;
  let nextAt = 0;
  let clean = 0;
  return {
    get delayMs() {
      return delayMs;
    },
    async wait() {
      const now = Date.now();
      const at = Math.max(now, nextAt);
      nextAt = at + delayMs;
      if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
    },
    ok() {
      clean += 1;
      if (clean >= easeAfter && delayMs > minimumDelayMs) {
        delayMs = Math.max(minimumDelayMs, Math.round(delayMs * 0.8));
        clean = 0;
      }
    },
    limited(retryAfterSeconds) {
      clean = 0;
      delayMs = Math.min(maximumDelayMs, Math.max(delayMs * 2, 1_000));
      const seconds = Number(retryAfterSeconds) || 60;
      nextAt = Math.max(nextAt, Date.now() + seconds * 1_000 + delayMs);
    },
  };
}

// Sites are paced separately; tenants behind one host share that host's limit.
const pacersByHost = new Map();
export function pacerForHost(url, minimumDelayMs) {
  const host = new URL(url).host;
  if (!pacersByHost.has(host)) {
    pacersByHost.set(host, createAdaptivePacer({ minimumDelayMs }));
  }
  return pacersByHost.get(host);
}

function rateLimited(retryAfter) {
  return new PermitSourceError("Accela rate limit (HTTP 429)", {
    classification: "transient",
    code: "retryable_http_status",
    status: 429,
    cause: { retryAfter },
  });
}

export function createAccelaAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  let browserPromise;

  async function browser() {
    const executablePath =
      options.chromiumExecutablePath ??
      [
        process.env.CHROME_EXECUTABLE_PATH?.trim(),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
      ]
        .filter(Boolean)
        .find((candidate) => existsSync(candidate));
    if (!options.browser && !executablePath) {
      throw new PermitSourceError(
        "Accela requires CHROME_EXECUTABLE_PATH or installed Chrome/Chromium",
        {
          classification: "blocked",
          code: "accela_browser_unavailable",
        },
      );
    }
    browserPromise ??= options.browser
      ? Promise.resolve(options.browser)
      : (await import("puppeteer-core")).default.launch({
          executablePath,
          headless: true,
          args: ["--no-sandbox", "--disable-setuid-sandbox"],
        });
    return browserPromise;
  }

  const pacer =
    options.pacer ?? pacerForHost(config.baseUrl, config.minimumDelayMs);
  const http =
    config.transport === "http"
      ? createAccelaHttpClient({ config, pacer, rateLimited, options })
      : null;

  // Any 429 on the page (document, postback or script) pauses the pacer.
  function checkRateLimit(page) {
    if (page.rateLimitedAfter === undefined) return pacer.ok();
    const retryAfter = page.rateLimitedAfter;
    page.rateLimitedAfter = undefined;
    pacer.limited(retryAfter);
    throw rateLimited(retryAfter);
  }

  async function load(page, url, attempts = 4) {
    for (let attempt = 1; ; attempt += 1) {
      await pacer.wait();
      await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: options.timeoutMs ?? 60_000,
      });
      try {
        return checkRateLimit(page);
      } catch (error) {
        if (attempt >= attempts) throw error;
      }
    }
  }

  async function openPage({ staticOnly = false } = {}) {
    const page = await (await browser()).newPage();
    await page.setRequestInterception(true);
    page.on("response", (response) => {
      if (response.status() === 429) {
        page.rateLimitedAfter = response.headers()["retry-after"] ?? null;
      }
    });
    page.on("request", (request) =>
      SKIPPED_RESOURCES.has(request.resourceType()) ||
      (staticOnly && request.resourceType() !== "document")
        ? request.abort()
        : request.continue(),
    );
    return page;
  }

  // Accela search and paging are in-place postbacks; wait for the result
  // links to change (or a no-records marker) instead of a navigation.
  async function settle(page, dom, action) {
    const timeout = options.timeoutMs ?? 60_000;
    const links = (selector) =>
      [...document.querySelectorAll(selector)].map((link) => link.href).join("|");
    const prior = await dom.evaluate(links, RESULT_LINKS);
    await pacer.wait();
    await Promise.allSettled([
      Promise.any([
        dom.waitForNavigation({ waitUntil: "domcontentloaded", timeout }),
        dom.waitForFunction(
          (selector, before, pattern) =>
            [...document.querySelectorAll(selector)]
              .map((link) => link.href)
              .join("|") !== before ||
            new RegExp(pattern, "i").test(document.body?.innerText ?? ""),
          { timeout, polling: 200 },
          RESULT_LINKS,
          prior,
          NO_RECORDS_PATTERN.source,
        ),
      ]),
      action(),
    ]);
    checkRateLimit(page);
  }

  async function context(page) {
    if (!config.contentFrameName) return page;
    await page.waitForFrame(
      (frame) => frame.name() === config.contentFrameName,
      { timeout: options.timeoutMs ?? 60_000 },
    );
    return page.frames().find(
      (frame) => frame.name() === config.contentFrameName,
    );
  }

  async function openSearch() {
    const page = await openPage();
    try {
      await load(page, config.baseUrl);
    } catch (error) {
      await page.close();
      throw error;
    }
    const dom = await context(page);
    if (!dom) {
      await page.close();
      throw new PermitSourceError("Accela content frame is unavailable", {
        classification: "blocked",
        code: "accela_content_frame_unavailable",
      });
    }
    try {
      await dom.waitForSelector(SELECTORS.parcel, {
        timeout: options.timeoutMs ?? 60_000,
      });
    } catch {
      await page.close();
      throw new PermitSourceError(
        "Accela public parcel search form is unavailable",
        {
          classification: "blocked",
          code: "accela_search_contract_changed",
        },
      );
    }
    return { page, dom };
  }

  function finishSearch(references, reportedTotal, parcelIdentifier, request) {
    const deduped = [
      ...new Map(
        references.map((reference) => [
          reference.detailUrl,
          reference,
        ]),
      ).values(),
    ];
    if (deduped.length > config.maximumDetailRecords) {
      throw new PermitSourceError(
        `Accela returned ${deduped.length} records; configured limit is ${config.maximumDetailRecords}`,
        {
          classification: "permanent",
          code: "accela_result_limit_exceeded",
        },
      );
    }
    if (reportedTotal !== null && deduped.length !== reportedTotal) {
      throw new PermitSourceError(
        `Accela reported ${reportedTotal} records but ${deduped.length} unique detail links were extracted`,
        {
          classification: "permanent",
          code: "accela_reconciliation_mismatch",
        },
      );
    }
    const result = deduped.map((reference) => ({
        ...reference,
        requestedParcelIdentifier: parcelIdentifier,
        requestedPropertyId: request.requestedPropertyId ?? null,
      }));
    return Object.assign(result, {
      reconciliation: {
        reported: reportedTotal,
        extracted: deduped.length,
      },
    });
  }

  function directReference(html, url, sourcePage) {
    const directText = text(cheerio.load(html)("body").text());
    const recordNumber =
      /Record\s+([A-Z0-9][A-Z0-9./_-]+)/i.exec(directText ?? "")?.[1] ??
      recordNumberFromUrl(url);
    if (!recordNumber) {
      throw new PermitSourceError(
        "Accela direct detail redirect has no stable record number",
        {
          classification: "permanent",
          code: "accela_direct_detail_identity_missing",
        },
      );
    }
    return {
      sourceRecordId: recordNumber,
      recordNumber,
      detailUrl: url,
      date: null,
      address: null,
      description: null,
      status: null,
      recordType: null,
      sourcePage,
    };
  }

  async function searchOverHttp(parcelIdentifier, request) {
    const pages = await http.search(parcelIdentifier, config.maximumSearchPages);
    const references = [];
    let reportedTotal = null;
    let drafts = 0;
    for (const [index, page] of pages.entries()) {
      if (/\/Cap\/CapDetail\.aspx/i.test(page.url)) {
        references.push(directReference(page.text, page.url, index + 1));
        reportedTotal = 1;
        break;
      }
      const parsed = parseAccelaSearchPage(page.text, {
        pageUrl: page.url,
        sourcePage: index + 1,
      });
      references.push(...parsed.references);
      drafts += parsed.drafts;
      // Long lists say "100+" until the last page.
      reportedTotal = parsed.reportedTotal ?? reportedTotal;
      if (index === pages.length - 1 && references.length + drafts === 0 && !parsed.noRecords) {
        throw new PermitSourceError(
          "Accela returned neither records nor a no-records marker",
          { classification: "permanent", code: "accela_ambiguous_empty_result" },
        );
      }
    }
    return finishSearch(
      references,
      reportedTotal === null ? null : reportedTotal - drafts,
      parcelIdentifier,
      request,
    );
  }

  function detailContext(reference) {
    return {
      countyKey: options.countyKey ?? "broward",
      countyName: options.countyName ?? "Broward",
      jurisdiction,
      config,
      requestedParcelIdentifier: reference.requestedParcelIdentifier,
      requestedPropertyId: reference.requestedPropertyId,
    };
  }

  return {
    key: "accela",
    async probe() {
      const { page } = await openSearch();
      await page.close();
      return {
        status: "ready",
        ok: true,
        agencyCode: config.agencyCode,
      };
    },

    async searchParcel(rawParcelIdentifier, request = {}) {
      const parcelIdentifier = normalizeParcelIdentifierForFormat(
        config.parcelIdentifierFormat,
        rawParcelIdentifier,
      );
      if (http) return searchOverHttp(parcelIdentifier, request);
      const { page, dom } = await openSearch();
      try {
        for (const selector of [SELECTORS.startDate, SELECTORS.endDate]) {
          if (await dom.$(selector)) {
            // No change event: it fires a postback that can reset the form.
            await dom.$eval(selector, (element) => {
              element.value = "";
            });
          }
        }
        await dom.type(SELECTORS.parcel, parcelIdentifier);
        // Never let an empty search read as "no records".
        const typed = await dom.$eval(
          SELECTORS.parcel,
          (element) => element.value,
        );
        if (typed.trim().toUpperCase() !== parcelIdentifier) {
          throw new PermitSourceError(
            "Accela search ran without the requested parcel",
            { classification: "transient", code: "accela_search_input_lost" },
          );
        }
        await settle(page, dom, () => dom.click(SELECTORS.submit));

        const references = [];
        let reportedTotal = null;
        for (let sourcePage = 1; ; sourcePage += 1) {
          const pageHtml = await dom.content();
          if (/\/Cap\/CapDetail\.aspx/i.test(dom.url())) {
            references.push(directReference(pageHtml, dom.url(), sourcePage));
            reportedTotal = 1;
            break;
          }
          const parsed = parseAccelaSearchPage(pageHtml, {
            pageUrl: dom.url(),
            sourcePage,
          });
          references.push(...parsed.references);
          reportedTotal ??= parsed.reportedTotal;
          if (!parsed.hasNext) {
            if (references.length === 0 && !parsed.noRecords) {
              throw new PermitSourceError(
                "Accela returned neither records nor a no-records marker",
                {
                  classification: "permanent",
                  code: "accela_ambiguous_empty_result",
                },
              );
            }
            break;
          }
          if (sourcePage >= config.maximumSearchPages) {
            throw new PermitSourceError(
              "Accela pagination exceeded the configured page limit",
              {
                classification: "permanent",
                code: "accela_page_limit_exceeded",
              },
            );
          }
          await settle(page, dom, () =>
            dom.evaluate(() => {
              const next = [...document.querySelectorAll("a")].find((anchor) =>
                /^next\s*>?$/i.test(anchor.textContent?.trim() ?? ""),
              );
              next?.click();
            }),
          );
        }

        return finishSearch(references, reportedTotal, parcelIdentifier, request);
      } finally {
        await page.close();
      }
    },

    async fetchPermitDetail(reference) {
      if (http) {
        const sections = await http.detail(reference.detailUrl);
        return normalizedPermitRecordSchema.parse(
          enrichAccelaRecord(
            normalizeAccelaPermitDetail(
              sections.record.text,
              reference,
              detailContext(reference),
            ),
            sections,
          ),
        );
      }
      // Detail pages are server-rendered: load the document only.
      const page = await openPage({ staticOnly: true });
      try {
        await load(page, reference.detailUrl);
        return normalizeAccelaPermitDetail(
          await page.content(),
          reference,
          {
            countyKey: options.countyKey ?? "broward",
            countyName: options.countyName ?? "Broward",
            jurisdiction,
            config,
            requestedParcelIdentifier:
              reference.requestedParcelIdentifier,
            requestedPropertyId: reference.requestedPropertyId,
          },
        );
      } finally {
        await page.close();
      }
    },

    async close() {
      if (!options.browser && browserPromise) {
        await (await browserPromise).close();
      }
    },
  };
}
