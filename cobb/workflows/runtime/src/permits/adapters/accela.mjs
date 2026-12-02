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

const SELECTORS = Object.freeze({
  parcel: "#ctl00_PlaceHolderMain_generalSearchForm_txtGSParcelNo",
  startDate: "#ctl00_PlaceHolderMain_generalSearchForm_txtGSStartDate",
  endDate: "#ctl00_PlaceHolderMain_generalSearchForm_txtGSEndDate",
  submit: "#ctl00_PlaceHolderMain_btnNewSearch",
});
const NO_RECORDS_PATTERN =
  /no records found|no record was found|search returned no results|returned no results/i;
// Agencies can restrict a module to registered users; ACA then redirects every
// search and detail URL to Login.aspx. That is an access gate, not an empty result.
const LOGIN_REQUIRED_PATTERN =
  /requires registration and\/or login|please login to continue/i;

// Accela's hosted ACA sits behind Cloudflare. A burst of page loads from one
// IP is answered with "Access denied | aca-prod.accela.com used Cloudflare to
// restrict access". That is a stop signal: never retry around it.
const EDGE_DENIED_PATTERN =
  /<title>\s*Access denied \|[^<]*<\/title>|used Cloudflare to restrict access/i;

export function isAccelaEdgeDenied(html) {
  return EDGE_DENIED_PATTERN.test(String(html ?? ""));
}

function edgeDeniedError() {
  return new PermitSourceError(
    "Accela edge (Cloudflare) denied access to this IP; stop the run and do not retry until it clears",
    { classification: "blocked", code: "accela_edge_access_denied" },
  );
}

export function isAccelaLoginGate(url, html) {
  return (
    /\/Login\.aspx/i.test(String(url ?? "")) ||
    LOGIN_REQUIRED_PATTERN.test(String(html ?? ""))
  );
}

function loginRequiredError(config) {
  return new PermitSourceError(
    `Accela ${config.agencyCode} ${config.module} module requires a registered login for search and record detail`,
    { classification: "blocked", code: "accela_login_required" },
  );
}

const configSchema = z.object({
  sourceSystem: z.string().min(1),
  baseUrl: z.string().url(),
  agencyCode: z.string().min(1),
  module: z.string().min(1).default("Building"),
  contentFrameName: z.string().min(1).nullable().default(null),
  maximumSearchPages: z.number().int().min(1).max(10).default(5),
  maximumDetailRecords: z.number().int().min(1).max(200).default(100),
  detailFingerprintVersion: z.string().min(1).default("accela-v1"),
  countyKey: z.string().min(1).optional(),
  countyName: z.string().min(1).optional(),
  parcelIdentifierFormat: z
    .enum(["duval-re", "broward-folio", "digits-11"])
    .default("broward-folio"),
  timeoutMs: z.number().int().min(1000).max(180000).optional(),
  // Skip images, stylesheets, fonts and media: fewer requests per parcel and
  // nothing the parser reads.
  blockResourceTypes: z
    .array(z.enum(["image", "stylesheet", "font", "media"]))
    .default(["image", "stylesheet", "font", "media"]),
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
    /of\s+(\d+)\s+records?\s+found/i.exec(summary ?? "")?.[1] ??
      /Showing\s+\d+\s*-\s*\d+\s+of\s+(\d+)/i.exec(
        text($("body").text()) ?? "",
      )?.[1] ??
      NaN,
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
    references.push({
      sourceRecordId:
        text(anchor.text()) ?? recordNumberFromUrl(detailUrl) ?? detailUrl,
      recordNumber: text(anchor.text()),
      detailUrl,
      address: cells[2] ?? null,
      description: cells[3] ?? null,
      status: cells[4] ?? null,
      recordType: cells[5] ?? null,
      sourcePage,
    });
  });
  return {
    references,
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
  const rawText = text($("body").text()) ?? "";
  const header =
    /Record\s+([A-Z0-9][A-Z0-9./_-]+)\s*:\s*(.*?)\s+Record Status:\s*(.*?)(?:Click here|Work Location|Record Details|$)/i.exec(
      rawText,
    );
  // ACA renders the record header in stable label ids; the text regex is the
  // fallback for agencies whose template relabels "Record" (Cobb prints
  // "Case Number" / "Record Number").
  const permitNumber =
    text($("#ctl00_PlaceHolderMain_lblPermitNumber").text()) ??
    header?.[1] ??
    reference.recordNumber ??
    reference.sourceRecordId;
  const permitType =
    text($("#ctl00_PlaceHolderMain_lblPermitType").text()) ??
    text(header?.[2]) ??
    reference.recordType ??
    null;
  const status =
    text($("#ctl00_PlaceHolderMain_lblRecordStatus").text()) ??
    text(header?.[3]) ??
    reference.status ??
    null;
  const sourceParcel =
    /Parcel Number\s+([A-Z0-9-]{10,20})/i.exec(rawText)?.[1]
      ?.replace(/[-\s]/g, "")
      .toUpperCase() ?? null;
  if (sourceParcel && sourceParcel !== requestedParcelIdentifier) {
    throw new PermitSourceError(
      `Accela detail parcel ${sourceParcel} differs from requested parcel`,
      { classification: "permanent", code: "accela_parcel_mismatch" },
    );
  }
  const workAddress =
    text(/Work Location\s+(.*?)(?:\*|Record Details)/i.exec(rawText)?.[1]) ??
    reference.address ??
    null;
  const description =
    text(
      /Project Description:\s*(.*?)(?:More Details|Estimated Job Value|Parcel Number|$)/i.exec(
        rawText,
      )?.[1],
    ) ?? reference.description ??
    null;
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
    opened_date: dateFromText(rawText, "Opened Date"),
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

export function createAccelaAdapter(jurisdiction, options = {}) {
  const config = configSchema.parse(jurisdiction.adapterConfig);
  const countyKey = config.countyKey ?? options.countyKey ?? "broward";
  const countyName = config.countyName ?? options.countyName ?? "Broward";
  const timeoutMs = options.timeoutMs ?? config.timeoutMs ?? 60_000;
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

  async function context(page) {
    if (!config.contentFrameName) return page;
    await page.waitForFrame(
      (frame) => frame.name() === config.contentFrameName,
      { timeout: timeoutMs },
    );
    return page.frames().find(
      (frame) => frame.name() === config.contentFrameName,
    );
  }

  async function newPage() {
    const page = await (await browser()).newPage();
    if (config.blockResourceTypes.length > 0) {
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        if (request.isInterceptResolutionHandled?.()) return;
        if (config.blockResourceTypes.includes(request.resourceType())) {
          request.abort().catch(() => {});
        } else {
          request.continue().catch(() => {});
        }
      });
    }
    return page;
  }

  async function openSearch() {
    const page = await newPage();
    await page.goto(config.baseUrl, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const landing = await page.content();
    if (isAccelaEdgeDenied(landing)) {
      await page.close();
      throw edgeDeniedError();
    }
    if (isAccelaLoginGate(page.url(), landing)) {
      await page.close();
      throw loginRequiredError(config);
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
        timeout: timeoutMs,
      });
    } catch {
      const html = await page.content().catch(() => "");
      const url = page.url();
      const title = await page.title().catch(() => null);
      await page.close();
      if (isAccelaEdgeDenied(html)) throw edgeDeniedError();
      if (isAccelaLoginGate(url, html)) throw loginRequiredError(config);
      // A page that loaded without the parcel field is either a slow or error
      // page (retry) or a changed form (fail closed after retries are spent).
      throw new PermitSourceError(
        `Accela parcel search form did not render (url=${url}, title=${title ?? ""})`,
        {
          classification: "transient",
          code: "accela_search_form_unavailable",
        },
      );
    }
    return { page, dom };
  }

  async function searchOutcomeSignature(dom) {
    return dom.evaluate(() => {
      if (/CapDetail\.aspx|Login\.aspx/i.test(location.href)) {
        return { outcome: true };
      }
      if (/Access denied/i.test(document.title)) return { outcome: true };
      const fresh =
        window.__elephantSearchPending !== true ||
        window.__elephantEndRequest === true;
      if (!fresh) return { outcome: false };
      const body = document.body?.innerText ?? "";
      return {
        outcome:
          /returned no results|no records found|Showing\s+\d+\s*-\s*\d+\s+of\s+\d+|records? found/i.test(
            body,
          ) ||
          Boolean(document.querySelector('a[href*="/Cap/CapDetail.aspx"]')),
      };
    });
  }

  async function waitForSearchOutcome(dom) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      let outcome = false;
      try {
        ({ outcome } = await searchOutcomeSignature(dom));
      } catch {
        // The execution context is replaced during a full navigation.
      }
      if (outcome) {
        // Let a navigation that is already under way settle before parsing.
        await dom
          .waitForFunction(() => document.readyState !== "loading", {
            timeout: timeoutMs,
          })
          .catch(() => {});
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new PermitSourceError("Accela search produced no outcome before timeout", {
      classification: "transient",
      code: "accela_search_timeout",
    });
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
      const { page, dom } = await openSearch();
      try {
        for (const selector of [SELECTORS.startDate, SELECTORS.endDate]) {
          if (await dom.$(selector)) {
            await dom.$eval(selector, (element) => {
              element.value = "";
              element.dispatchEvent(new Event("change", { bubbles: true }));
            });
          }
        }
        await dom.type(SELECTORS.parcel, parcelIdentifier);
        // ACA answers either with a full navigation (a single match redirects
        // to CapDetail) or with an UpdatePanel partial postback (result grid or
        // a no-results message), so wait for an outcome, not a navigation.
        // ACA keeps the session's previous result grid on CapHome, so a
        // result is accepted only from a new document (full postback) or
        // after the ASP.NET AJAX request ends (partial postback).
        await dom.evaluate(() => {
          window.__elephantSearchPending = true;
          window.__elephantEndRequest = false;
          try {
            // eslint-disable-next-line no-undef
            Sys.WebForms.PageRequestManager.getInstance().add_endRequest(() => {
              window.__elephantEndRequest = true;
            });
          } catch {
            // No ASP.NET AJAX on the page: only full postbacks are possible.
          }
        });
        await dom.click(SELECTORS.submit);
        await waitForSearchOutcome(dom);
        const outcomeHtml = await dom.content();
        if (isAccelaEdgeDenied(outcomeHtml)) throw edgeDeniedError();
        if (isAccelaLoginGate(dom.url(), outcomeHtml)) {
          throw loginRequiredError(config);
        }

        const references = [];
        let reportedTotal = null;
        for (let sourcePage = 1; ; sourcePage += 1) {
          const pageHtml = await dom.content();
          if (/\/Cap\/CapDetail\.aspx/i.test(dom.url())) {
            const direct = cheerio.load(pageHtml);
            const recordNumber =
              text(direct("#ctl00_PlaceHolderMain_lblPermitNumber").text()) ??
              recordNumberFromUrl(dom.url());
            if (!recordNumber) {
              throw new PermitSourceError(
                "Accela direct detail redirect has no stable record number",
                {
                  classification: "permanent",
                  code: "accela_direct_detail_identity_missing",
                },
              );
            }
            references.push({
              sourceRecordId: recordNumber,
              recordNumber,
              detailUrl: dom.url(),
              address: null,
              description: null,
              status: null,
              recordType: null,
              sourcePage,
            });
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
          const previousFirst = parsed.references[0]?.detailUrl ?? null;
          await Promise.allSettled([
            dom.waitForFunction(
              (first) => {
                const anchor = document.querySelector(
                  'a[href*="/Cap/CapDetail.aspx"]',
                );
                return anchor && anchor.href !== first;
              },
              { timeout: timeoutMs },
              previousFirst,
            ),
            dom.evaluate(() => {
              const next = [...document.querySelectorAll("a")].find((anchor) =>
                /^next\s*>?$/i.test(anchor.textContent?.trim() ?? ""),
              );
              next?.click();
            }),
          ]);
        }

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
      } finally {
        await page.close();
      }
    },

    async fetchPermitDetail(reference) {
      const page = await newPage();
      try {
        await page.goto(reference.detailUrl, {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        });
        const detailHtml = await page.content();
        if (isAccelaEdgeDenied(detailHtml)) throw edgeDeniedError();
        if (isAccelaLoginGate(page.url(), detailHtml)) {
          throw loginRequiredError(config);
        }
        return normalizeAccelaPermitDetail(
          detailHtml,
          reference,
          {
            countyKey,
            countyName,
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
