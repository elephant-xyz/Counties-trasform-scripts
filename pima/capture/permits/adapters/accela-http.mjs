// Plain-HTTP transport for Accela Citizen Access: the same pages and page
// methods the portal's own scripts call, without scripts, styles, images,
// widgets or templates. One session per in-flight task, because Accela keeps
// the "current record" for its page methods in the session.
import * as cheerio from "cheerio";

import { PermitSourceError } from "../errors.mjs";

const USER_AGENT =
  "ElephantOraclePermitHarvester/1.0 (+https://elephant.xyz; public-records-research)";
const PARCEL_FIELD = "ctl00$PlaceHolderMain$generalSearchForm$txtGSParcelNo";
const DATE_FIELDS = [
  "ctl00$PlaceHolderMain$generalSearchForm$txtGSStartDate",
  "ctl00$PlaceHolderMain$generalSearchForm$txtGSEndDate",
];
const SEARCH_TARGET = "ctl00$PlaceHolderMain$btnNewSearch";
const INSPECTION_LIST = "$InspectionList$";
const INSPECTIONS_TARGET = `ctl00$PlaceHolderMain${INSPECTION_LIST}btnRefreshGridView`;
const CONDITION_LIST = "$capConditions$";
const MAXIMUM_LIST_PAGES = 400;

export function formFields(html) {
  const $ = cheerio.load(html);
  const fields = new URLSearchParams();
  $("form").first().find("input, select, textarea").each((_, element) => {
    const field = $(element);
    const name = field.attr("name");
    const type = (field.attr("type") ?? "").toLowerCase();
    if (!name || ["submit", "button", "image", "file"].includes(type)) return;
    if (["checkbox", "radio"].includes(type) && field.attr("checked") === undefined) {
      return;
    }
    if (element.tagName === "select") {
      const option = field.find("option[selected]").first();
      fields.set(
        name,
        (option.length ? option : field.find("option").first()).attr("value") ?? "",
      );
      return;
    }
    fields.set(name, element.tagName === "textarea" ? field.text() : (field.attr("value") ?? ""));
  });
  return fields;
}

// A record page has one pager per list; `list` picks the list to follow.
export function nextPageTarget(html, list = "") {
  const $ = cheerio.load(html);
  return (
    $("a")
      .filter((_, anchor) => /^next\s*>?$/i.test($(anchor).text().trim()))
      .toArray()
      .map((anchor) => /__doPostBack\('([^']+)'/.exec($(anchor).attr("href") ?? "")?.[1])
      .find((target) => target?.includes(list)) ?? null
  );
}

export function paidFeeArguments(html) {
  const match =
    /PageMethods\.DisplayFeePaid\("1",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)"/.exec(
      html,
    );
  return match
    ? {
        pageNum: "1",
        moduleName: match[1],
        reportName: match[2],
        receiptNbr: match[3],
        reportID: match[4],
        displayReceiptReport: match[5],
      }
    : null;
}

export function createAccelaHttpClient({ config, pacer, rateLimited, options = {} }) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const idle = [];

  async function request(session, inputUrl, { body = null, json = false } = {}) {
    let url = inputUrl;
    let payload = body;
    for (let attempt = 1, hops = 0; ; ) {
      await pacer.wait();
      const headers = {
        "user-agent": USER_AGENT,
        cookie: [...session.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      };
      if (payload !== null) {
        headers["content-type"] = json
          ? "application/json; charset=utf-8"
          : "application/x-www-form-urlencoded";
        // Accela rejects form posts without these (cross-site request check).
        headers.referer = session.referer ?? url;
        headers.origin = new URL(url).origin;
      }
      const response = await fetchImpl(url, {
        method: payload === null ? "GET" : "POST",
        redirect: "manual",
        headers,
        body: payload ?? undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      for (const cookie of response.headers.getSetCookie?.() ?? []) {
        const [pair] = cookie.split(";");
        const separator = pair.indexOf("=");
        if (separator > 0) {
          session.cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1));
        }
      }
      if (response.status === 429) {
        await response.arrayBuffer();
        const retryAfter = response.headers.get("retry-after");
        pacer.limited(retryAfter);
        if (attempt >= 4) throw rateLimited(retryAfter);
        attempt += 1;
        continue;
      }
      if (response.status >= 502 && response.status <= 504 && attempt < 4) {
        // Gateway blips: wait and retry instead of failing the parcel.
        await response.arrayBuffer();
        await new Promise((resolve) => setTimeout(resolve, 30_000 * attempt));
        attempt += 1;
        continue;
      }
      pacer.ok();
      if (response.status >= 300 && response.status < 400) {
        await response.arrayBuffer();
        if (++hops > 5) {
          throw new PermitSourceError("Accela redirect loop", {
            classification: "transient",
            code: "accela_redirect_loop",
          });
        }
        url = new URL(response.headers.get("location"), url).toString();
        payload = null;
        continue;
      }
      const text = await response.text();
      if (!response.ok) {
        throw new PermitSourceError(`Accela returned HTTP ${response.status}`, {
          classification: response.status >= 500 ? "transient" : "permanent",
          code: "accela_http_status",
          status: response.status,
        });
      }
      if (/Potential cross-site request forgery/i.test(text)) {
        throw new PermitSourceError("Accela rejected the form post", {
          classification: "permanent",
          code: "accela_form_rejected",
        });
      }
      if (!json) session.referer = url;
      return { url, text };
    }
  }

  async function withSession(operation) {
    const session = idle.pop() ?? { cookies: new Map(), searchPage: null, referer: null };
    try {
      return await operation(session);
    } finally {
      idle.push(session);
    }
  }

  return {
    // Returns every result page of one parcel search (or a direct record hit).
    search(parcelIdentifier, maximumPages) {
      return withSession(async (session) => {
        if (!session.searchPage?.text.includes(PARCEL_FIELD)) {
          session.searchPage = await request(session, config.baseUrl);
        }
        const fields = formFields(session.searchPage.text);
        fields.set("__EVENTTARGET", SEARCH_TARGET);
        fields.set("__EVENTARGUMENT", "");
        fields.set(PARCEL_FIELD, parcelIdentifier);
        for (const field of DATE_FIELDS) fields.set(field, "");
        let page = await request(session, config.baseUrl, { body: fields.toString() });
        const pages = [page];
        while (!/\/Cap\/CapDetail\.aspx/i.test(page.url)) {
          const target = nextPageTarget(page.text);
          if (!target) break;
          if (pages.length >= maximumPages) {
            throw new PermitSourceError(
              "Accela pagination exceeded the configured page limit",
              { classification: "permanent", code: "accela_page_limit_exceeded" },
            );
          }
          const next = formFields(page.text);
          next.set("__EVENTTARGET", target);
          next.set("__EVENTARGUMENT", "");
          page = await request(session, config.baseUrl, { body: next.toString() });
          pages.push(page);
        }
        session.searchPage = page;
        return pages;
      });
    },

    // The record page plus every section its scripts load.
    detail(detailUrl) {
      return withSession(async (session) => {
        const record = await request(session, detailUrl);
        const method = async (name, payload) => {
          const { text } = await request(
            session,
            new URL(`CapDetail.aspx/${name}`, record.url).toString(),
            { body: JSON.stringify(payload), json: true },
          );
          return JSON.parse(text).d ?? "";
        };
        const moduleName = config.module;
        const processing = await method("GetProcessingData", {
          agencyCode: config.agencyCode,
          moduleName,
        });
        const related = await method("GetBuildCapTree", { moduleName, isShowAll: "false" });
        const unpaidFees = await method("DisplayFeeNoPaid", { pageNum: "1", moduleName });
        const paidArguments = paidFeeArguments(record.text);
        const paidFees = paidArguments ? await method("DisplayFeePaid", paidArguments) : "";
        session.referer = record.url;
        const postBack = async (html, target) => {
          const fields = formFields(html);
          fields.set("__EVENTTARGET", target);
          fields.set("__EVENTARGUMENT", "");
          return (await request(session, record.url, { body: fields.toString() })).text;
        };
        // Lists show a few rows per page. Pages can be megabytes each, so keep
        // only their parsed rows.
        const wholeList = async (html, list, parse) => {
          const rows = parse(html);
          let target = nextPageTarget(html, list);
          for (let pageCount = 2; target; pageCount += 1) {
            if (pageCount > MAXIMUM_LIST_PAGES) {
              throw new PermitSourceError("Accela record list exceeded the page limit", {
                classification: "permanent",
                code: "accela_list_limit_exceeded",
              });
            }
            html = await postBack(html, target);
            rows.push(...parse(html));
            target = nextPageTarget(html, list);
          }
          return rows;
        };
        const conditions = await wholeList(record.text, CONDITION_LIST, parseAccelaConditions);
        const inspections = await wholeList(
          await postBack(record.text, INSPECTIONS_TARGET),
          INSPECTION_LIST,
          parseAccelaInspections,
        );
        session.searchPage = null;
        return { record, processing, related, unpaidFees, paidFees, conditions, inspections };
      });
    },
  };
}

function plainText(html) {
  const $ = cheerio.load(html ?? "");
  $("script, style, noscript").remove();
  $("span, div, td, th, label, li, p, br").after(" ");
  return $.root().text().replace(/\s+/g, " ").trim();
}

function isoDate(value) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value ?? "");
  return match
    ? `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`
    : null;
}

export function parseAccelaWorkflow(html) {
  const text = plainText(html);
  const steps = [...text.matchAll(
    /Marked as (.+?) on (\d{1,2}\/\d{1,2}\/\d{4})(?: by (.+?))?(?= Comment:| Due on| Marked as| [A-Z][A-Za-z ]+ Due on|$)/g,
  )].map((match) => ({
    status: match[1].trim(),
    date: isoDate(match[2]),
    by: match[3]?.trim() ?? null,
  }));
  return { text, steps };
}

export function parseAccelaInspections(html) {
  const text = plainText(html);
  const start = text.search(/Upcoming You have|Upcoming \(|Completed \(/);
  if (start < 0) return [];
  return text
    .slice(start)
    .split(/ View Details/)
    .map((chunk) =>
      /(?:^|\) | - \d+ |; [A-Za-z]+ - \d+ )?([A-Z][A-Za-z /-]*?) (\d{2,6} [^()]+?) \((\d+)\) (?:Result by|Cancelled by|Scheduled|Requested)[^:]*: (.*?) on (\d{1,2}\/\d{1,2}\/\d{4}|TBD)/.exec(
        chunk,
      ),
    )
    .filter(Boolean)
    .filter((match, index, all) => all.findIndex((other) => other[3] === match[3]) === index)
    .map((match) => ({
      inspectionType: match[2].trim(),
      inspectionDate: isoDate(match[5]),
      result: match[1].trim(),
      inspectionId: match[3],
      inspector: match[4].trim(),
    }));
}

export function parseAccelaConditions(html) {
  const $ = cheerio.load(html ?? "");
  return $("[id$=lblGeneralConditionsInfo]")
    .toArray()
    .map((element) => {
      const lines = $(element).children("div").toArray().map((line) => plainText($.html(line)));
      const [status, severity, date] = (lines.pop() ?? "").split("|").map((part) => part.trim());
      return {
        name: lines.shift() ?? null,
        description: lines.join(" ") || null,
        status: status || null,
        severity: severity || null,
        date: isoDate(date),
      };
    });
}

// The "Record Details" tab: its labelled application fields and its full text
// (contacts, owner, parcel, lot and subdivision).
export function parseAccelaRecordDetails(html) {
  const $ = cheerio.load(html ?? "");
  const applicationInformation = [];
  let group = null;
  $("[id$=tbASIList]")
    .find(".MoreDetail_ItemTitle, .ACA_SmLabelBolder, span.ACA_SmLabel")
    .each((_, element) => {
      const text = plainText($.html(element));
      if ($(element).hasClass("MoreDetail_ItemTitle")) group = text;
      else if ($(element).hasClass("ACA_SmLabelBolder")) {
        applicationInformation.push({ group, label: text.replace(/:$/, ""), value: null });
      } else if (applicationInformation.length) applicationInformation.at(-1).value = text || null;
    });
  return { text: plainText($.html($("#tab-record_detail"))), applicationInformation };
}

export function parseAccelaRelated(html, ownRecordNumber) {
  const $ = cheerio.load(html ?? "");
  return [
    ...new Set(
      $("#tableCapTreeList tr")
        .toArray()
        .map((row) => $(row).find("td").first().text().replace(/\s+/g, " ").trim())
        .filter((value) => /^[A-Z0-9][A-Z0-9./_-]{3,}$/.test(value) && value !== ownRecordNumber),
    ),
  ];
}

export function parseAccelaFeeTotal(...htmlSections) {
  let total = null;
  for (const html of htmlSections) {
    const text = plainText(html);
    const match = /Total (?:paid )?fees?:?\s*\$\s*([\d,]+(?:\.\d{2})?)/i.exec(text);
    if (match) total = (total ?? 0) + Number(match[1].replaceAll(",", ""));
  }
  return total;
}

const firstDate = (steps, pattern) =>
  steps.find((step) => pattern.test(step.status) && step.date)?.date ?? null;

// Adds the sections the record page loads separately; keeps their full text.
export function enrichAccelaRecord(record, sections) {
  const workflow = parseAccelaWorkflow(sections.processing);
  const inspections = sections.inspections.filter(
    (row, index, all) => all.findIndex((other) => other.inspectionId === row.inspectionId) === index,
  );
  const passedFinal = inspections
    .filter((inspection) => /final/i.test(inspection.inspectionType) && /pass|approved/i.test(inspection.result ?? ""))
    .map((inspection) => inspection.inspectionDate)
    .filter(Boolean)
    .sort();
  return {
    ...record,
    permit_issue_date:
      record.permit_issue_date ?? firstDate(workflow.steps, /^(permit )?issued$/i),
    application_received_date:
      record.application_received_date ??
      firstDate(workflow.steps, /^(submitted|accepted|received|application accepted)$/i),
    final_inspection_date: record.final_inspection_date ?? passedFinal.at(-1) ?? null,
    completion_date:
      record.completion_date ?? firstDate(workflow.steps, /^(final|finaled|completed?)$/i),
    permit_close_date:
      record.permit_close_date ?? firstDate(workflow.steps, /^closed?$/i),
    fee: record.fee ?? parseAccelaFeeTotal(sections.unpaidFees, sections.paidFees),
    inspections: inspections.map(({ inspectionType, inspectionDate, result }) => ({
      inspectionType,
      inspectionDate,
      result,
    })),
    relatedRecords: parseAccelaRelated(sections.related, record.permit_number),
    sourcePayload: {
      ...record.sourcePayload,
      workflow: workflow.steps,
      workflowText: workflow.text,
      inspectionDetails: inspections,
      recordDetails: parseAccelaRecordDetails(sections.record.text),
      conditions: sections.conditions,
      feesText: [plainText(sections.unpaidFees), plainText(sections.paidFees)]
        .filter(Boolean)
        .join(" | "),
    },
  };
}
