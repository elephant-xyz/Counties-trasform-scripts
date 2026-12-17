// Test double of `elephant-map`, the glued handler's elephant-cli `map` bound to the page capture. Like map, it
// selects in cheerio's default (HTML5) parse of the page, the parse `elephant-cli units` lists, and returns the
// selection's trimmed text. Each call is appended to map-calls.ndjson in the working directory. A selector that does
// not select exactly one element throws, failing the script.
const fs = require("fs");
const cheerio = require("cheerio");

const $ = cheerio.load(fs.readFileSync("input.html", "utf8"));

module.exports = (selector, target) => {
  const selection = $(selector);
  if (selection.length !== 1) throw new Error(`map: ${selector} selects ${selection.length} elements`);
  const text = selection.text().trim();
  fs.appendFileSync("map-calls.ndjson", `${JSON.stringify({ selector, target, text })}\n`);
  return text;
};
