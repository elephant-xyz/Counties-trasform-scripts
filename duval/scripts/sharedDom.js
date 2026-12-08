// One parsed copy of input.html for the five scripts.
//
// Parsing a large Duval page (a multi-building parcel is over 1 MB) costs about 3 s per parse inside Transform's
// sandbox, and each of the five scripts parsed it on its own. In a glued Transform handler the scripts share one
// module cache, so the first script's parse is reused by the other four; run on their own (one process per script)
// each one still parses for itself. The scripts only read the document (no remove, append, attr or text setters),
// so sharing it cannot change what any of them writes.
const cheerio = require("cheerio");

let cachedHtml = null;
let cachedDom = null;

function loadDom(html) {
  if (cachedDom && cachedHtml === html) return cachedDom;
  cachedDom = cheerio.load(html);
  cachedHtml = html;
  return cachedDom;
}

module.exports = { loadDom };
