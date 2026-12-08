// One parsed copy of input.html for the five scripts.
//
// Parsing a large Duval page (a multi-building parcel is over 1 MB) costs about 3 s per parse inside Transform's
// sandbox, and each of the five scripts parsed it on its own. In a glued Transform handler the scripts share one
// module cache, so the first script's parse is reused by the other four; run on their own (one process per script)
// each one still parses for itself. The scripts only read the document (no remove, append, attr or text setters),
// so sharing it cannot change what any of them writes.
//
// Id lookups. cheerio answers $("#id ...") by testing every element of the document, which on a page with
// 100+ buildings is about 0.1 s per call inside the sandbox, and the scripts make about 40 of them. The `$` given
// out here answers a selector that starts with a document-unique id the same way from that one element:
//   $("#x")          -> the element with id x
//   $("#x tr"), $("#x > tr"), $("#x .a li span") -> $(element with id x).find(<the same selector>)
// The second form tests the very same selector, only over the element's descendants, where every match must lie
// (each match has the element with id x as an ancestor, and there is only one). Anything else (an id used more than
// once or not at all, a selector list, a pseudo-class, an escape, a second argument) goes to cheerio as before.
//
// Tag lookups. $(row).find("td") compiles the selector on every call, and the scripts make thousands of them (one per
// table row). On one element, find("<tag>") is answered by walking its descendants in document order and keeping
// the elements with that tag name, which is what cheerio's selector engine does for a plain tag name.
const cheerio = require("cheerio");

const ID_SELECTOR = /^#([A-Za-z_][A-Za-z0-9_-]*)(?:$|(?=[ \t\n>])[ \t\n]*>?[ \t\n]*(?=[^ \t\n>+~]))/;
const FALLBACK_CHARS = /[,:\\]/;
const TAG_SELECTOR = /^[a-z][a-z0-9]*$/;

let cachedHtml = null;
let cachedDom = null;

function isElement(node) {
  return node.type === "tag" || node.type === "script" || node.type === "style";
}

// id -> the element with that id, or null when more than one element has it. Walks the document the way cheerio's
// selector engine does (into the children of elements only), so it sees exactly the elements a selector can match.
function indexIds(root) {
  const ids = new Map();
  const stack = (root.children || []).slice().reverse();
  while (stack.length) {
    const node = stack.pop();
    if (!isElement(node)) continue;
    const id = node.attribs && node.attribs.id;
    if (typeof id === "string") ids.set(id, ids.has(id) ? null : node);
    const kids = node.children;
    if (kids) for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return ids;
}

// The elements under `node` named `name`, in document order, walking into elements only (as the selector engine does).
function descendantsNamed(node, name) {
  const found = [];
  const stack = [];
  const push = (kids) => {
    if (kids) for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  };
  push(node.children);
  while (stack.length) {
    const el = stack.pop();
    if (!isElement(el)) continue;
    if (el.name === name) found.push(el);
    push(el.children);
  }
  return found;
}

function withFastLookups($) {
  const find = $.fn.find;
  // $.fn is this document's own prototype (cheerio makes one per load), so other documents keep cheerio's find.
  $.fn.find = function (selector) {
    if (arguments.length === 1 && this.length === 1 && typeof selector === "string" && TAG_SELECTOR.test(selector)) {
      return this._make(descendantsNamed(this[0], selector));
    }
    return find.apply(this, arguments);
  };

  let ids = null;
  function dom(selector) {
    if (arguments.length === 1 && typeof selector === "string") {
      const m = ID_SELECTOR.exec(selector);
      if (m && !FALLBACK_CHARS.test(selector)) {
        if (!ids) ids = indexIds($.root()[0]);
        const el = ids.get(m[1]);
        if (el) {
          return m[0].length === selector.length ? $(el) : $(el).find(selector);
        }
      }
    }
    return $.apply(this, arguments);
  }
  Object.setPrototypeOf(dom, $);
  Object.assign(dom, $);
  return dom;
}

// Building sections. The page repeats a building once per unit address: "Building 1" at 8299 W BEAVER ST Unit 21,
// then "Building 1" again at Unit 11, and so on (0062170400R shows its 4 buildings 11 times). The copies are the same
// markup apart from the repeater item in the ids and the two site address lines. buildingSections($) returns the
// "#details_buildings .actualBuildingData" sections in page order, leaving out a section only when an earlier one
// has the same "Building N" header and the same markup once those two differences are set aside. Sections that
// differ in anything else (type, year, value, areas, elements, attributes, traverse) stay, even under one number.
// The site address lines are not read by any script, so leaving out a copy drops no value the output uses.
const REPEATER_ITEM = /repeaterBuilding_ctl\d+_/g;
const SITE_ADDRESS_LINE = /(<span\b[^>]*\bid="[^"]*lblBuildingSiteAddressLine\d*"[^>]*>)[^<]*(<\/span>)/g;

let sectionsFor = null;
let cachedSections = null;

// The text of the nearest h3 before the section among its siblings (the page's "Building N" header), or "".
function buildingHeader($, el) {
  for (let node = el.prev; node; node = node.prev) {
    if (node.type === "tag" && node.name === "h3") return $(node).text().replace(/\s+/g, " ").trim();
  }
  return "";
}

function buildingSections($) {
  if (sectionsFor === $ && cachedSections) return $(cachedSections);
  // Serialising a section is slow on a 100+ building page, so only sections that share a header are compared.
  const markup = new Map();
  const markupOf = (el) => {
    if (!markup.has(el)) {
      markup.set(el, $.html(el).replace(REPEATER_ITEM, "repeaterBuilding_").replace(SITE_ADDRESS_LINE, "$1$2"));
    }
    return markup.get(el);
  };
  const keptByHeader = new Map();
  const kept = [];
  $("#details_buildings .actualBuildingData").each((_, el) => {
    const header = buildingHeader($, el);
    const earlier = keptByHeader.get(header);
    if (earlier && earlier.some((other) => markupOf(other) === markupOf(el))) return;
    if (earlier) earlier.push(el);
    else keptByHeader.set(header, [el]);
    kept.push(el);
  });
  sectionsFor = $;
  cachedSections = kept;
  return $(kept);
}

function loadDom(html) {
  if (cachedDom && cachedHtml === html) return cachedDom;
  cachedDom = withFastLookups(cheerio.load(html));
  cachedHtml = html;
  return cachedDom;
}

module.exports = { loadDom, buildingSections, buildingHeader };
