// Cobb County, GA (qPublic AppID 1051) — ownerMapping.js
// Owner and buyer mapping, run inside data_extractor.js on the page it parsed
// once (parse-once: the page is never re-read or re-parsed here). Produces:
//   - the current owner block (name lines, mailing address, last-updated date)
//   - every sale's grantor and grantee strings
//   - parsed parties (person or company) for the current owner and each grantee
// Names that cannot be parsed into lexicon-valid person names stay raw only.
//
// The CLI still runs this file as the first of the five scripts; run that way
// it only defines `mapOwners` and does nothing else.

const PARSER_VERSION = "cobb-qpublic-owner-v1";
// qPublic stores owner, grantor and grantee names in 40-character fields.
const NAME_FIELD_WIDTH = 40;

const txt = (s) => (s == null ? "" : String(s)).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

const COMPANY_RE = new RegExp(
  [
    "\\bLLC\\b", "\\bL\\.?L\\.?C\\b", "\\bINC\\b", "\\bINCORPORATED\\b", "\\bCORP\\b", "\\bCORPORATION\\b",
    "\\bCO\\b", "\\bCOMPANY\\b", "\\bLTD\\b", "\\bLP\\b", "\\bLLP\\b", "\\bPLLC\\b", "\\bPC\\b",
    "\\bTRUST\\b", "\\bTRUSTEES?\\b", "\\bTR\\b", "\\bESTATE\\b", "\\bEST OF\\b", "\\bBANK\\b",
    "\\bASSOCIATION\\b", "\\bASSN\\b", "\\bASSOC\\b", "\\bPARTNERS\\b", "\\bPARTNERSHIP\\b",
    "\\bHOLDINGS?\\b", "\\bPROPERT(Y|IES)\\b", "\\bPROPCO\\b", "\\bINVESTMENTS?\\b", "\\bGROUP\\b",
    "\\bFUND\\b", "\\bCAPITAL\\b", "\\bVENTURES?\\b", "\\bENTERPRISES?\\b", "\\bREALTY\\b",
    "\\bHOMES\\b", "\\bBUILDERS?\\b", "\\bDEVELOPMENT\\b", "\\bCHURCH\\b", "\\bMINISTRIES\\b",
    "\\bCOUNTY\\b", "\\bCITY OF\\b", "\\bSTATE OF\\b", "\\bAUTHORITY\\b", "\\bBOARD\\b",
    "\\bDEPARTMENT\\b", "\\bDEPT\\b", "\\bSCHOOL\\b", "\\bDISTRICT\\b", "\\bUNITED STATES\\b",
    "\\bUSA\\b", "\\bFEDERAL\\b", "\\bNATIONAL\\b", "\\bMORTGAGE\\b", "\\bFINANCIAL\\b",
    "\\bHOUSING\\b", "\\bAPARTMENTS?\\b", "\\bRESIDENTIAL\\b", "\\bCOMMUNITIES\\b", "\\bSERVICES\\b",
    "\\bMANAGEMENT\\b", "\\bSOLUTIONS\\b", "\\bREIT\\b", "\\bSECRETARY\\b",
    "\\bFOUNDATION\\b", "\\bCLUB\\b", "\\bHOSPITAL\\b", "\\bMEDICAL\\b", "\\bUNIVERSITY\\b",
    "\\bCOLLEGE\\b", "\\bGOVERNMENT\\b", "\\bHUD\\b", "\\bFANNIE\\b", "\\bFREDDIE\\b", "\\bFNMA\\b",
  ].join("|"),
  "i",
);

const SUFFIXES = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV", MD: "MD", ESQ: "Esq.", PHD: "PhD" };
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;

function titleWord(w) {
  return w
    .toLowerCase()
    .replace(/(^|[ \-'])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
}

function cleanName(s) {
  return txt(s).replace(/\s*,\s*/g, " ").replace(/\.$/, "");
}

// Parse "LAST FIRST [MIDDLE...] [SUFFIX]" into a lexicon person, or null.
function personFromTokens(tokens, sharedLast) {
  const toks = tokens.filter(Boolean).map((t) => t.replace(/[.]/g, ""));
  let suffix = null;
  if (toks.length && SUFFIXES[toks[toks.length - 1].toUpperCase()]) {
    suffix = SUFFIXES[toks.pop().toUpperCase()];
  }
  let last;
  let rest;
  if (sharedLast) {
    last = sharedLast;
    rest = toks;
  } else {
    if (toks.length < 2) return null;
    last = toks[0];
    rest = toks.slice(1);
  }
  if (!rest.length) return null;
  const first = titleWord(rest[0]);
  const middle = rest.length > 1 ? titleWord(rest.slice(1).join(" ")) : null;
  const lastName = titleWord(last);
  if (!NAME_RE.test(first) || !NAME_RE.test(lastName)) return null;
  if (middle && !MIDDLE_RE.test(middle)) return null;
  return {
    type: "person",
    first_name: first,
    last_name: lastName,
    middle_name: middle,
    suffix_name: suffix,
  };
}

// Split an owner string into parties. Returns { parties, unparsed } where
// unparsed lists fragments kept only as raw text.
function parseParties(raw, opts = {}) {
  const out = { parties: [], unparsed: [] };
  const name = cleanName(raw);
  if (!name) return out;
  if (COMPANY_RE.test(name)) {
    out.parties.push({ type: "company", name });
    return out;
  }
  const chunks = name.split(/\s*&\s*|\s+AND\s+/i).map(txt).filter(Boolean);
  let sharedLast = null;
  chunks.forEach((chunk, idx) => {
    const isLast = idx === chunks.length - 1;
    if (isLast && opts.truncated) {
      // The final name was cut at the 40-character field width; its last
      // token may be incomplete, so it is not turned into a person.
      out.unparsed.push({ fragment: chunk, reason: "possibly truncated at 40-character field width" });
      return;
    }
    const tokens = chunk.split(" ").filter(Boolean);
    let person = null;
    if (idx === 0) {
      person = personFromTokens(tokens, null);
      if (person) sharedLast = tokens[0];
    } else if (
      sharedLast &&
      (tokens.length === 1 || (tokens.length === 2 && tokens[1].replace(/\./g, "").length === 1))
    ) {
      // "BARFIELD DANIEL M & MARY K": co-owner shares the first owner's last name.
      person = personFromTokens(tokens, sharedLast);
    } else {
      person = personFromTokens(tokens, null);
    }
    if (person) out.parties.push(person);
    else out.unparsed.push({ fragment: chunk, reason: "not parseable as LAST FIRST [MIDDLE]" });
  });
  return out;
}

function parseCityStZip(s) {
  const m = txt(s).match(/^(.*?)\s+([A-Z]{2})\s+(\d{5})(?:[\s-]?(\d{4}))?$/);
  if (!m) return { city: null, state: null, zip: null, zip4: null };
  return { city: txt(m[1]) || null, state: m[2], zip: m[3], zip4: m[4] || null };
}

// page: the parsed report from data_extractor.js ({ $, section, grid, ... }).
// Each value is noted with the page element it was read from (page.note), so data_extractor.js can record what
// every written field was mapped from.
function mapOwners(page) {
  const { $ } = page;
  const note = page.note || ((obj) => obj);
  const result = { parser_version: PARSER_VERSION, owner: null, sales_parties: [] };

  const ownerSec = page.section("Owner");
  if (ownerSec) {
    const spanEl = (suffix) => ownerSec.find(`span[id$="${suffix}"]`).first();
    const span = (suffix) => {
      const el = spanEl(suffix);
      return el.length ? txt(el.text()) : "";
    };
    // Owner name 1 renders as a <span> (..._lblSearch) or, when it links to an
    // owner search, as an <a> (..._lnkSearch).
    const name1El = ownerSec
      .find('[id*="sprLnkOwnerName1"], [id$="lblOwnerName1"]')
      .filter((i, el) => txt($(el).text()) !== "")
      .first();
    const name1 = txt(name1El.text());
    const name2El = spanEl("sprLblOwnerName2_lblSuppressed");
    const extraLabels = ["sprLblOwnerTitle_lblSuppressed", "sprLblOwnerMultiple_lblSuppressed", "sprLblJanuaryOwner_lblSuppressed"]
      .map((k) => [k.replace(/^sprLbl|_lblSuppressed$/g, ""), span(k)])
      .filter(([, v]) => v);
    const name2 = span("sprLblOwnerName2_lblSuppressed");
    const addr1 = span("lblAddress1");
    const addr2 = span("lblAddress2");
    const cityStZip = span("lblCityStZip");
    const updated = (span("lblUpdated").match(/(\d{1,2}\/\d{1,2}\/\d{4})/) || [])[1] || null;
    let fullName = name1;
    let careOf = null;
    let secondOwnerLine = null;
    if (name2) {
      if (/^C\/O\b/i.test(name2) || /^ATTN\b/i.test(name2)) careOf = name2;
      else if (/(&|\bAND)$/i.test(name1)) fullName = `${name1} ${name2}`; // continuation after trailing & / AND
      else if (name1.length >= NAME_FIELD_WIDTH) fullName = name1 + name2; // continuation of a cut name
      else secondOwnerLine = name2;
    }
    const parsed = parseParties(fullName, { truncated: false });
    const fullNameFrom = fullName === name1 ? name1El.get() : [...name1El.get(), ...name2El.get()];
    parsed.parties.forEach((p) => note(p, "name", fullNameFrom));
    // parties of the owner name (an independent second owner line is not included)
    const fullNameParties = [...parsed.parties];
    if (secondOwnerLine) {
      const p2 = parseParties(secondOwnerLine, { truncated: false });
      p2.parties.forEach((p) => note(p, "name", name2El.get()));
      parsed.parties.push(...p2.parties);
      parsed.unparsed.push(...p2.unparsed);
    }
    const mailing = {
      line_1: addr1 || null,
      line_2: addr2 || null,
      city_state_zip: cityStZip || null,
      ...parseCityStZip(cityStZip),
    };
    note(mailing, "line_1", spanEl("lblAddress1").get());
    note(mailing, "line_2", spanEl("lblAddress2").get());
    note(mailing, "city_state_zip", spanEl("lblCityStZip").get());
    result.owner = {
      name_line_1: name1,
      name_line_2: name2 || null,
      full_name: fullName,
      care_of: careOf,
      mailing_address: mailing,
      owner_info_last_updated: updated,
      other_lines: Object.fromEntries(extraLabels),
      parties: parsed.parties,
      full_name_parties: fullNameParties,
      unparsed: parsed.unparsed,
    };
  }

  const salesSec = page.section("Sales Information");
  if (salesSec) {
    salesSec.find("table[id$='gvwSales']").each((i, t) => {
      page.grid(t).rows.forEach((r, idx) => {
        const grantee = r["Grantee"] || "";
        const grantor = r["Grantor"] || "";
        const parsed = parseParties(grantee, { truncated: grantee.length >= NAME_FIELD_WIDTH });
        if (page.at) parsed.parties.forEach((p) => note(p, "name", page.at(r, "Grantee")));
        result.sales_parties.push({
          index: idx + 1,
          sale_date: r["Sale Date"] || null,
          grantor,
          grantee,
          grantee_truncated: grantee.length >= NAME_FIELD_WIDTH,
          grantor_truncated: grantor.length >= NAME_FIELD_WIDTH,
          grantee_parties: parsed.parties,
          grantee_unparsed: parsed.unparsed,
        });
      });
    });
  }

  return result;
}

module.exports = { mapOwners, PARSER_VERSION };
