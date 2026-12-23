// Synthetic regression tests for the Cobb qPublic scripts bundle.
// No county capture is stored: each test builds a minimal report page with the
// same module structure as qPublic AppID 1051 and runs the five scripts in a
// temporary working directory, the way `elephant-cli transform` does. The
// page is parsed once, by data_extractor.js, with htmlparser2.
//
// Run from the repository root (cheerio must be resolvable, e.g. via NODE_PATH):
//   node --test cobb/scripts/cobb_transform.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const SCRIPTS = ["ownerMapping.js", "structureMapping.js", "layoutMapping.js", "utilityMapping.js", "data_extractor.js"];
const PARID = "99000000010";

const section = (n, title, body) =>
  `<section id="ctlBodyPane_ctl${n}_mSection"><header><div class="title">${title}</div></header><div class="module-content">${body}</div></section>`;
const twoCol = (rows) =>
  `<table class="tabular-data-two-column">${rows.map(([l, v]) => `<tr><th><strong>${l}</strong></th><td><span>${v}</span></td></tr>`).join("")}</table>`;
const gridT = (id, headers, rows) =>
  `<table class="tabular-data" id="${id}"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join("")}</tr>`)
    .join("")}</tbody></table>`;

function page({ situs = "100 TEST ST", luc = "101", cls = "R3", desc = "Residential 1 family", owner1 = "DOE JANE Q", owner2 = "", sales = [], permits = [], parcel = PARID, style = "RANCH", wall = "MYSTERY WALL", res = true, bldg = "$200,000", district = "(4) MARIETTA", acres = "0.5", landSf = "21780", acc = [["OUTDR COOK", "2020", "1"], ["PAVING ASP", "1990", "5,000"], ["ODD THING", "2000", "40"]] } = {}) {
  return `<html><body>
${section("03", "Composite Summary", twoCol([["ParcelNumber", parcel], ["PropertyAddress", situs], ["Class", `${cls} - ${desc}`], ["Acres", acres], ["LandSquareFootage", landSf], ["Neighborhood", "00000000 - TEST"], ["TaxDistrict", district], ["SubdivisionName", "TEST SUB"]]))}
${section("07", "Owner", `<span id="ctlBodyPane_ctl07_ctl01_sprLnkOwnerName1_lnkUpmSearchLinkSuppressed_lblSearch">${owner1}</span><span id="ctlBodyPane_ctl07_ctl01_sprLblOwnerName2_lblSuppressed">${owner2 ? `<br>${owner2}` : ""}</span><span id="ctlBodyPane_ctl07_ctl01_lblAddress1"><br>100 TEST ST</span><span id="ctlBodyPane_ctl07_ctl01_lblAddress2"></span><span id="ctlBodyPane_ctl07_ctl01_lblCityStZip"><br>MARIETTA GA 30060 1234</span><span id="ctlBodyPane_ctl07_ctl01_lblUpdated"><br>Owner Info Last Updated 1/2/2026</span>`)}
${section("08", "Appraised Values - Fair Market Values", gridT("ctlBodyPane_ctl08_ctl01_gvValuationHistoricalAppr", ["Year", "Property Class", "LUC", "Appraised Land", "Appraised Building Value", "Total Appraised Value"], [["2026", cls, luc, "$100,000", bldg, "$300,000"], ["2025", cls, luc, "$90,000", "$190,000", "$280,000"]]))}
${section("10", "Assessed Values - 40% of Fair Market Values", gridT("ctlBodyPane_ctl10_ctl01_gvValuationHistoricalAsmt", ["Year", "Assessed Land", "Assessed Building Value", "Total Assessed Value"], [["2026", "$40,000", "$80,000", "$120,000"], ["2025", "$36,000", "$76,000", "$112,000"]]))}
${res ? section("13", "Residential Improvement Information", twoCol([["Card", "1"], ["Stories", "2"], ["Exterior Wall", wall], ["Style", style], ["Basement", "FULL"], ["Res Sq Ft", "2000"], ["Rec Room", "0"], ["Finished Bsmt Sqft", "500"], ["Year Built", "1990"], ["Total Rooms", "7"], ["Bedrooms", "3"], ["Bathrooms", "2"], ["Half Bathrooms", "1"], ["Fireplaces", "1"], ["Att Garage Sq Ft", "400"], ["Bsmt Garage (# of Cars)", ""]])) : ""}
${section("22", "Additions", `<table id="ctlBodyPane_ctl22_ctl01_lstAdditionsMaster"><tr><td><strong>Card <span id="x_lblCard">1</span></strong>${gridT("ctlBodyPane_ctl22_ctl01_lstAdditionsMaster_ctl00_gvwAdditions", ["Line", "Lower", "First", "Second", "Third", "Area"], [["0", "", "", "", "", "2000"], ["1", "", "13 - FR GR FRAME GARAGE", "", "", "150"], ["2", "", "13 - FR GR FRAME GARAGE", "", "", "250"], ["3", "", "31 - WDDCK WOOD DECKS", "", "", "120"], ["4", "", "99 - ZZ UNKNOWN", "", "", "10"]])}</td></tr></table>`)}
${section("15", "Accessory Information", `<table id="ctlBodyPane_ctl15_ctl01_lstOBYMaster"><tr><td><strong>Card <span id="y_lblCard">1</span></strong>${gridT("ctlBodyPane_ctl15_ctl01_lstOBYMaster_ctl00_gvwOBY", ["Description", "Year Built", "Area"], acc)}</td></tr></table>`)}
${permits.length ? section("17", "Permits", gridT("ctlBodyPane_ctl17_ctl01_gvwPermits", ["Date", "Number", "Amount", "Purpose"], permits)) : ""}
${sales.length ? section("18", "Sales Information", gridT("ctlBodyPane_ctl18_ctl01_gvwSales", ["Sale Date", "Sale Price", "Instrument", "Deed Book", "Deed Page", "Sales Validity", "Grantor", "Grantee", "Recording"], sales.map((s) => [...s, `<a href="https://research.cobbsuperiorcourtclerk.com/Document/DE/${s[3]}/${s[4]}">Click Here</a>`]))) : ""}
</body></html>`;
}

// withMap: run with the elephant-map test double (test/elephant-map) on NODE_PATH, as the glued handler offers
// elephant-cli's map; its calls come back as out.mapCalls.
function run(html, { withMap = false, files = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cobb-test-"));
  const env = withMap
    ? { ...process.env, NODE_PATH: [path.join(__dirname, "test"), process.env.NODE_PATH].filter(Boolean).join(path.delimiter) }
    : process.env;
  fs.writeFileSync(path.join(dir, "input.html"), html);
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  // lexicon #225: the Seed has no request fields (its request is the input's source_http_request.json)
  fs.writeFileSync(path.join(dir, "property_seed.json"), JSON.stringify({ parcel_id: PARID }));
  fs.writeFileSync(path.join(dir, "unnormalized_address.json"), JSON.stringify({ full_address: "100 TEST ST", county_jurisdiction: "Cobb" }));
  for (const s of SCRIPTS) execFileSync(process.execPath, [path.join(__dirname, s)], { cwd: dir, stdio: "pipe", env });
  const data = path.join(dir, "data");
  const out = {};
  for (const f of fs.readdirSync(data)) out[f] = f.endsWith(".json") ? JSON.parse(fs.readFileSync(path.join(data, f), "utf8")) : fs.readFileSync(path.join(data, f), "utf8");
  const calls = path.join(dir, "map-calls.ndjson");
  if (withMap) out.mapCalls = fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  return out;
}

// The page as the Oracle capture stores it: <title> + main#maincontent only.
const trimmed = (body) => `<!doctype html><html><head><title>Report: ${PARID}</title></head><body><main id="maincontent">${body}</main></body></html>`;
// The full page around the same main: scripts (one holding markup), navigation
// with a decoy module outside main, and a footer.
const fullPage = (body) =>
  `<!DOCTYPE html><html><head><title>Report: ${PARID}</title><script>var t = "<table class='tabular-data-two-column'><tr><td>Heating</td><td>x</td></tr></table>";</script></head>` +
  `<body><form><nav>${section("99", "Composite Summary", twoCol([["ParcelNumber", "00000000000"]]))}</nav><main id="maincontent">${body}</main>` +
  `<footer><table class="tabular-data-two-column"><tr><th>Water</th><td>public</td></tr></table></footer></form><script>var u = "</main>";</script></body></html>`;
const bodyOf = (html) => html.replace(/^<html><body>\n?/, "").replace(/<\/body><\/html>$/, "");
const sameData = (a, b) => assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort()) || Object.keys(a).forEach((k) => assert.deepEqual(a[k], b[k], k));

test("trimmed and full pages give the same output; modules outside main are ignored", () => {
  const body = bodyOf(page({ sales: [["3/8/2022", "$500,000", "WD", "16000", "0001", "VALID SALE", "SELLER ONE", "DOE JANE Q"]], permits: [["01/02/2020", "P-1", "$0", "REMODEL"]] }));
  const plain = run(page({ sales: [["3/8/2022", "$500,000", "WD", "16000", "0001", "VALID SALE", "SELLER ONE", "DOE JANE Q"]], permits: [["01/02/2020", "P-1", "$0", "REMODEL"]] }));
  const t = run(trimmed(body));
  const f = run(fullPage(body));
  sameData(t, plain);
  sameData(f, plain);
  assert.equal(f["property.json"].parcel_identifier, PARID, "the decoy Composite Summary outside main is not read");
  assert.ok(!JSON.parse(f["source_payload.ndjson"]).warnings.some((w) => /Water|Heating/.test(w.field)), "tables outside main are not read");
});

test("grids written without <tbody> read like parse5 reads them (implied tbody)", () => {
  const opts = { sales: [["3/8/2022", "$500,000", "WD", "16000", "0001", "VALID SALE", "SELLER ONE", "DOE JANE Q"]], permits: [["01/02/2020", "P-1", "$0", "REMODEL"], ["02/02/2021", "P-2", "$9", "DECK"]] };
  const withTbody = run(page(opts));
  const noTbody = run(page(opts).replace(/<\/?tbody>/g, ""));
  sameData(noTbody, withTbody);
  assert.equal(withTbody["property_improvement_2.json"].permit_number, "P-2");
  assert.equal(withTbody["tax_2025.json"].property_market_value_amount, 280000);
});

test("an <img> inside <noscript> is not a photo", () => {
  const photos = section("30", "Photos", `<div><img src="a.jpg"><noscript><img src="b.jpg"></noscript></div>`);
  const out = run(page().replace("</body></html>", `${photos}</body></html>`));
  assert.equal(JSON.parse(out["source_payload.ndjson"]).photo_count, 1);
});

test("single-family report maps classes, values, layouts and provenance", () => {
  const out = run(page({ sales: [["3/8/2022", "$500,000", "WD", "16000", "0001", "VALID SALE", "SELLER ONE", "DOE JANE Q"]] }));
  assert.equal(out["property.json"].property_type, "SingleFamily");
  assert.equal(out["property.json"].property_usage_type, "Residential");
  assert.equal(out["property.json"].parcel_identifier, PARID);
  // lexicon #238: address_1 is a normalized_address (every required field, county_name Cobb, no township/range/
  // section/block), the Seed's unnormalized address is not written, and every parcel has a location
  assert.ok(!out["address.json"], "the unnormalized Seed address is not linked");
  assert.deepEqual(out["address_1.json"], { street_number: "100", street_pre_directional_text: null, street_name: "TEST",
    street_suffix_type: "St", street_post_directional_text: null, unit_identifier: null, city_name: null, state_code: "GA",
    postal_code: null, plus_four_postal_code: null, route_number: null, county_name: "Cobb", country_code: "US",
    municipality_name: out["address_1.json"].municipality_name });
  assert.deepEqual(out["location.json"], { township: null, range: null, section: null, block: null });
  assert.ok(out["relationship_property_location.json"]);
  for (const k of ["street_name", "city_name", "state_code", "postal_code"]) assert.ok(k in out["mailing_address_1.json"], k);
  assert.ok(!("unnormalized_address" in out["mailing_address_1.json"]));
  assert.equal(out["tax_2026.json"].property_market_value_amount, 300000);
  assert.equal(out["tax_2026.json"].property_assessed_value_amount, 120000);
  assert.equal(out["sales_history_1.json"].ownership_transfer_date, "2022-03-08");
  assert.equal(out["sales_history_1.json"].sale_type, "TypicallyMotivated");
  assert.equal(out["deed_1.json"].deed_type, "Warranty Deed");
  assert.equal(out["file_1.json"].original_url, "https://research.cobbsuperiorcourtclerk.com/Document/DE/16000/0001");
  assert.equal(out["person_1.json"].first_name, "Jane");
  assert.equal(out["person_1.json"].last_name, "Doe");
  assert.ok(out["relationship_person_1_has_mailing_address_1.json"]);
  const layouts = Object.entries(out).filter(([k]) => /^layout_\d+\.json$/.test(k)).map(([, v]) => v);
  assert.equal(layouts.filter((l) => l.space_type === "Bedroom").length, 3);
  const garages = layouts.filter((l) => l.space_type === "Attached Garage");
  assert.equal(garages.length, 1, "garage sketch sections become one garage");
  assert.equal(garages[0].size_square_feet, 400);
  const kitchen = layouts.find((l) => l.space_type === "Outdoor Kitchen");
  assert.equal(kitchen.size_square_feet, null, "an accessory unit count is not square feet");
  assert.equal(out["lot.json"].paving_type, "Asphalt");
  for (const [k, v] of Object.entries(out)) {
    if (!k.endsWith(".json") || k.startsWith("relationship_")) continue;
    // lexicon #225: no entity carries its request (scripts mode files no <class>_has_source_http_request yet)
    assert.ok(!("source_http_request" in v) && !("request_identifier" in v), `${k} has no request fields`);
  }
});

test("unmapped codes warn and keep raw; the parcel is not aborted", () => {
  const out = run(page({ luc: "777", cls: "Q9", desc: "Something New", permits: [["01/02/2020", "P-1", "$0", "SIGN"], ["01/03/2020", "P-2", "$5", "WEIRD"]], sales: [["1/1/2020", "$1", "ZZZ", "1", "2", "", "A", "B C"]] }));
  assert.equal(out["property.json"].property_usage_type, "Unknown");
  assert.equal(out["property.json"].property_type, "Building");
  const payload = JSON.parse(out["source_payload.ndjson"]);
  const raw = payload.warnings.map((w) => w.raw);
  for (const code of ["777", "Q9", "MYSTERY WALL", "99 - ZZ UNKNOWN", "ODD THING", "SIGN", "WEIRD", "ZZZ"]) assert.ok(raw.includes(code), `warning for ${code}`);
  assert.equal(out["property_improvement_2.json"].improvement_type, null);
  assert.equal(out["deed_1.json"].deed_type, undefined);
  assert.equal(payload.composite_summary.land_use_code, "777");
});

test("a 40-character owner name is joined with its continuation line", () => {
  const name1 = "SMITHERSON ALEXANDRA B & JOHNSON CHRISTO"; // 40 characters
  assert.equal(name1.length, 40);
  const out = run(page({ owner1: name1, owner2: "PHER", sales: [["2/2/2021", "$1", "QC", "3", "4", "", "X Y", name1]] }));
  const people = Object.entries(out).filter(([k]) => /^person_\d+\.json$/.test(k)).map(([, v]) => `${v.first_name} ${v.last_name}`);
  assert.ok(people.includes("Christopher Johnson"), people.join(","));
  assert.ok(people.includes("Alexandra Smitherson"));
});

test("a truncated grantee is not turned into a person", () => {
  const cut = "ALPHA BETA G & GAMMAWORTH DELTAFORDINAN"; // 39 chars, padded below to 40
  const g = `${cut}D`.slice(0, 40);
  const out = run(page({ owner1: "SOMEONE ELSE", sales: [["2/2/2021", "$1", "QC", "3", "4", "", "X Y", g]] }));
  const people = Object.entries(out).filter(([k]) => /^person_\d+\.json$/.test(k)).map(([, v]) => v.last_name);
  assert.deepEqual(people, ["Alpha"]);
  const payload = JSON.parse(out["source_payload.ndjson"]);
  assert.equal(payload.sales[0].grantee_unparsed.length, 1);
});

test("a page that is not this parcel's report fails closed", () => {
  assert.throws(() => run("<html><body>Just a moment...</body></html>"));
  assert.throws(() => run(page({ parcel: "11111111111" })));
});

test("LUC 614 is classified by the improvement, with a leasehold estate", () => {
  const mh = run(page({ luc: "614", desc: "National Park", res: false, acc: [["SINGLE WID", "1976", "200"], ["SCRN PORCH", "1976", "300"]] }))["property.json"];
  assert.equal(mh.property_type, "ManufacturedHousingSingleWide");
  assert.equal(mh.structure_form, "ManufacturedHousingSingleWide");
  assert.equal(mh.property_usage_type, "Residential");
  assert.equal(mh.ownership_estate_type, "Leasehold");
  const sf = run(page({ luc: "614", desc: "National Park" }))["property.json"];
  assert.equal(sf.property_type, "SingleFamily");
  assert.equal(sf.ownership_estate_type, "Leasehold");
});

test("FRAME is framing, not cladding; decided LUC and deed mappings", () => {
  const out = run(page({ wall: "FRAME", sales: [["5/5/2015", "$1", "ESTD", "9", "8", "", "A B", "DOE JANE Q"], ["4/4/2014", "$1", "TOD", "7", "6", "", "C D", "E F"]] }));
  const st = out["structure_1.json"];
  assert.equal(st.primary_framing_material, "Wood Frame");
  assert.equal(st.exterior_wall_material_primary, null);
  assert.equal(out["deed_1.json"].deed_type, "Personal Representative Deed");
  assert.equal(out["deed_2.json"].deed_type, undefined, "TOD stays raw");
  assert.equal(run(page({ luc: "605", cls: "E3" }))["property.json"].property_usage_type, "SanitariumConvalescentHome");
  assert.equal(run(page({ luc: "397", cls: "C5" }))["property.json"].property_usage_type, "LightManufacturing");
  const p301 = run(page({ luc: "301", cls: "C3" }))["property.json"];
  assert.equal(p301.property_usage_type, "Commercial");
  assert.equal(p301.property_type, "SingleFamily");
});

test("land-use pass: office condo, worship, CUVA, franchise food, strip center", () => {
  const office = run(page({ luc: "355", cls: "C3", res: false }))["property.json"];
  assert.equal(office.property_type, "Unit");
  assert.equal(office.property_usage_type, "OfficeBuilding");
  assert.equal(office.ownership_estate_type, "Condominium");
  assert.equal(run(page({ luc: "620", cls: "E2", res: false }))["property.json"].property_usage_type, "Church");
  assert.equal(run(page({ luc: "503", cls: "V5", res: false }))["property.json"].property_usage_type, "Agricultural");
  assert.equal(run(page({ luc: "325", cls: "C4", res: false }))["property.json"].property_usage_type, "Restaurant");
  assert.equal(run(page({ luc: "344", cls: "C4", res: false }))["property.json"].property_usage_type, "ShoppingCenterCommunity");
  const aux = run(page({ luc: "320", cls: "I3", res: false }))["property.json"];
  assert.equal(aux.property_type, "LandParcel");
  assert.equal(aux.property_usage_type, "Industrial");
});

test("class fallback: E1-E4 and V map, E6 and W stay Unknown with a warning", () => {
  assert.equal(run(page({ luc: "999", cls: "E4", res: false }))["property.json"].property_usage_type, "MortuaryCemetery");
  assert.equal(run(page({ luc: "999", cls: "V4", res: false }))["property.json"].property_usage_type, "Agricultural");
  for (const cls of ["E6", "W5", "B4"]) {
    const out = run(page({ luc: "999", cls, res: false }));
    assert.equal(out["property.json"].property_usage_type, "Unknown");
    assert.ok(JSON.parse(out["source_payload.ndjson"]).warnings.some((w) => w.raw === cls), cls);
  }
});

test("an exempt (E) LUC 614 parcel is never a leasehold", () => {
  const p = run(page({ luc: "614", cls: "E1", desc: "National Park" }))["property.json"];
  assert.equal(p.property_type, "SingleFamily");
  assert.equal(p.ownership_estate_type, null);
});

test("tax district variants keep the base city and get a jurisdiction type", () => {
  const cases = [
    ["(4F) MARIETTA CID", "Improvement District", "Marietta"],
    ["(6 A) SMYRNA TAD 1 ATL RD CORR(2004)", "Special District", "Smyrna"],
    ["(MX) SIX FLAGS SSD", "Special District", "Mableton"],
    ["(7Y) CUMBERLAND CID SSD2", "Improvement District", null],
    ["(8) TCID", "Improvement District", null],
    ["(9F) UNINCORPORATED - NO FIRE", "County", null],
    ["(9Y) COUNTY CSSD2", "Special District", null],
    ["(9 -N) UNINCORPORATED", "County", null],
    ["(M) MABLETON", "Municipal", "Mableton"],
  ];
  for (const [district, type, city] of cases) {
    const out = run(page({ district }));
    assert.equal(out["tax_jurisdiction.json"].jurisdiction_type, type, district);
    assert.equal(out["address_1.json"].municipality_name, city, district);
  }
});

test("accessories, block wall, joint tenancy deed and new permit purposes", () => {
  const out = run(page({
    wall: "BLOCK",
    acc: [["STOCKADE", "2000", "150"], ["HORSE BARN", "1990", "2,000"], ["CELL TOWER", "2010", "1"], ["CARPORT", "1995", "400"]],
    permits: [["01/02/2020", "P-1", "$0", "GRADING"], ["01/03/2020", "P-2", "$0", "INT IMPRV"], ["01/04/2020", "P-3", "$0", "INT DEMO"]],
    sales: [["5/5/2015", "$1", "JTD", "9", "8", "", "A B", "DOE JANE Q"], ["4/4/2014", "$1", "MP", "7", "6", "", "C D", "E F"]],
  }));
  assert.equal(out["lot.json"].fencing_type, "Stockade");
  assert.equal(out["structure_1.json"].exterior_wall_material_primary, "Concrete Block");
  assert.equal(out["structure_1.json"].primary_framing_material, "Concrete Block");
  const spaces = Object.entries(out).filter(([k]) => /^layout_\d+\.json$/.test(k)).map(([, v]) => v.space_type);
  assert.ok(spaces.includes("Barn"));
  assert.ok(spaces.includes("Detached Carport"));
  assert.equal(out["deed_1.json"].deed_type, "Joint Tenancy Deed");
  assert.equal(out["deed_2.json"].deed_type, undefined, "MP stays raw");
  assert.equal(out["property_improvement_1.json"].improvement_type, "SiteDevelopment");
  assert.equal(out["property_improvement_2.json"].improvement_type, "GeneralBuilding");
  assert.equal(out["property_improvement_3.json"].improvement_type, "Demolition");
  const warned = JSON.parse(out["source_payload.ndjson"]).warnings.map((w) => w.raw);
  assert.ok(!warned.includes("CELL TOWER"), "known no-space accessory is raw-kept, not warned");
});

test("trailing & / AND owner continuation joins into full_name for sale matching; independent line 2 stays separate", () => {
  for (const [owner1, grantee] of [
    ["SMITH JOHN &", "SMITH JOHN & JONES MARY ELIZABETH ALEXAN"],
    ["SMITH JOHN AND", "SMITH JOHN AND JONES MARY ELIZABETH ALEX"],
  ]) {
    assert.equal(grantee.length, 40);
    const out = run(page({ owner1, owner2: "JONES MARY ELIZABETH ALEXANDRA", sales: [["2/2/2021", "$1", "WD", "3", "4", "", "X Y", grantee]] }));
    const people = Object.entries(out).filter(([k]) => /^person_\d+\.json$/.test(k)).map(([, v]) => `${v.first_name} ${v.last_name}`);
    assert.deepEqual(people.sort(), ["John Smith", "Mary Jones"], owner1);
    const buyerRels = Object.keys(out).filter((k) => /^relationship_sales_history_1_has_person_\d+\.json$/.test(k));
    assert.equal(buyerRels.length, 2, `${owner1}: both owners linked as buyers`);
    const mailRels = Object.keys(out).filter((k) => /^relationship_person_\d+_has_mailing_address_1\.json$/.test(k));
    assert.equal(mailRels.length, 2, `${owner1}: both owners linked to mailing address`);
  }

  // Independent second owner line is not joined into full_name or added as a sale buyer, but still gets the mailing address.
  const sep = run(page({ owner1: "SMITH JOHN", owner2: "JONES MARY", sales: [["2/2/2021", "$1", "WD", "3", "4", "", "X Y", "SMITH JOHN"]] }));
  const sepBuyers = Object.entries(sep)
    .filter(([k]) => /^relationship_sales_history_1_has_person_\d+\.json$/.test(k))
    .map(([, rel]) => sep[rel.to["/"].replace(/^\.\//, "")])
    .map((p) => `${p.first_name} ${p.last_name}`);
  assert.deepEqual(sepBuyers, ["John Smith"]);
  const sepMail = Object.keys(sep).filter((k) => /^relationship_person_\d+_has_mailing_address_1\.json$/.test(k));
  assert.equal(sepMail.length, 2);
});

test("no house number: a LandParcel keeps its street with street_number null (option A); other types get no address", () => {
  // property_to_normalized_address: a street name always, a street number unless the property is a LandParcel
  const land = run(page({ situs: "0 TEST RD", luc: "300", cls: "C5", desc: "Commercial land", res: false }));
  assert.equal(land["property.json"].property_type, "LandParcel");
  assert.equal(land["address_1.json"].street_number, null);
  assert.equal(land["address_1.json"].street_name, "TEST");
  assert.equal(land["address_1.json"].street_suffix_type, "Rd");
  assert.ok(land["relationship_property_address_1.json"]);
  assert.ok(land["relationship_property_location.json"]);
  // vacant residential land (LUC 100) with no improvement is a LandParcel (VacantLand is deprecated): option A applies
  const vacant = run(page({ situs: "TEST RD", luc: "100", cls: "R5", desc: "Vacant residential", res: false, bldg: "$0" }));
  assert.equal(vacant["property.json"].property_type, "LandParcel");
  assert.equal(vacant["property.json"].build_status, "VacantLand");
  assert.equal(vacant["property.json"].property_usage_type, "Residential");
  assert.equal(vacant["address_1.json"].street_number, null);
  assert.equal(vacant["address_1.json"].street_name, "TEST");
  assert.ok(vacant["relationship_property_address_1.json"]);
  assert.ok(vacant["relationship_property_location.json"], "the location is written for every parcel");
  // a vacant-coded parcel with a house on it keeps its type, which needs a street number: no address
  const built = run(page({ situs: "TEST RD", luc: "100", cls: "R5", desc: "Vacant residential", res: true }));
  assert.notEqual(built["property.json"].property_type, "LandParcel");
  assert.ok(!built["address_1.json"]);
});

test("a condo whose situs has no unit: address written, condo estate held (as Clark #997); a Unit still needs one", () => {
  // The lexicon refuses property_has_address without unit_identifier for a condominium estate or apartment unit, so
  // the estate and the derived ApartmentUnit form are held and the postal address (which has no unit) is written.
  const condo = run(page({ style: "CONDOMINIUM" }));
  assert.equal(condo["property.json"].property_type, "Condominium");
  assert.equal(condo["property.json"].ownership_estate_type, null);
  assert.equal(condo["property.json"].structure_form, null);
  assert.equal(condo["address_1.json"].street_number, "100");
  assert.equal(condo["address_1.json"].unit_identifier, null);
  assert.ok(condo["relationship_property_address_1.json"]);
  assert.ok(!condo["address.json"], "the unnormalized Seed address is not linked");
  // An office condo (property_type Unit) needs its unit whatever the estate: no address without one.
  const office = run(page({ luc: "355", cls: "C3", res: false }));
  assert.equal(office["property.json"].property_type, "Unit");
  assert.equal(office["property.json"].ownership_estate_type, "Condominium");
  assert.ok(!office["address_1.json"], "no structured site address without its unit");
  assert.ok(!office["relationship_property_address_1.json"], "no County property_has_address");
  // A whole apartment complex has no unit and keeps its structured site address.
  const apt = run(page({ luc: "211", cls: "R5", desc: "Apartments" }));
  assert.equal(apt["property.json"].property_type, "Apartment");
  assert.equal(apt["address_1.json"].street_name, "TEST");
  assert.ok(apt["relationship_property_address_1.json"]);
  // A single-family home keeps its structured site address.
  const sf = run(page());
  assert.equal(sf["address_1.json"].street_number, "100");
  assert.ok(sf["relationship_property_address_1.json"]);
});

test("class 106 condo: without a unit the estate is held and the address written; with one, all kept; single-family unchanged", () => {
  // 1.0.4 (#809) wrote property_has_address with unit_identifier null while keeping the Condominium estate (invalid).
  const condo = { luc: "106", cls: "R3", desc: "Residential Condominium" };
  const noUnit = run(page(condo));
  assert.equal(noUnit["property.json"].property_type, "Condominium");
  assert.equal(noUnit["property.json"].ownership_estate_type, null);
  assert.equal(noUnit["property.json"].structure_form, null);
  assert.equal(noUnit["address_1.json"].unit_identifier, null);
  assert.ok(noUnit["relationship_property_address_1.json"]);
  assert.ok(!noUnit["address.json"], "the unnormalized Seed address is not linked");
  const withUnit = run(page({ ...condo, situs: "100 TEST ST UNIT 5" }));
  assert.equal(withUnit["address_1.json"].unit_identifier, "5");
  assert.equal(withUnit["address_1.json"].street_number, "100");
  assert.ok(withUnit["relationship_property_address_1.json"], "property_has_address kept when the situs has a unit");
  assert.equal(withUnit["property.json"].ownership_estate_type, "Condominium");
  assert.ok(!withUnit["address.json"]);
  const sf = run(page());
  assert.equal(sf["property.json"].property_type, "SingleFamily");
  assert.equal(sf["address_1.json"].street_number, "100");
  assert.equal(sf["address_1.json"].unit_identifier, null);
  assert.ok(sf["relationship_property_address_1.json"]);
  assert.ok(!sf["address.json"]);
});

test("a deed link with a stray backslash in the book is kept as a valid URI", () => {
  const out = run(page({ sales: [["2/2/2021", "$100,000", "WD", "\\2054", "362", "VALID SALE", "X Y", "DOE JANE Q"]] }));
  assert.equal(out["file_1.json"].original_url, "https://research.cobbsuperiorcourtclerk.com/Document/DE/%5C2054/362");
  const br = run(page({ sales: [["2/2/2021", "$100,000", "WD", "]1242", "155", "VALID SALE", "X Y", "DOE JANE Q"]] }));
  assert.equal(br["file_1.json"].original_url, "https://research.cobbsuperiorcourtclerk.com/Document/DE/%5D1242/155");
  const ok = run(page({ sales: [["2/2/2021", "$100,000", "WD", "14899", "2037", "VALID SALE", "X Y", "DOE JANE Q"]] }));
  assert.equal(ok["file_1.json"].original_url, "https://research.cobbsuperiorcourtclerk.com/Document/DE/14899/2037");
});

test("with elephant-cli map, every written value read from the page is mapped from its cell; output unchanged", () => {
  const opts = {
    owner1: "DOE JANE Q &",
    owner2: "DOE JOHN",
    sales: [["3/8/2022", "$500,000", "WD", "16000", "0001", "VALID SALE", "SELLER ONE", "DOE JANE Q & DOE JOHN"]],
    permits: [["01/02/2020", "P-1", "$0", "NEW BLDG"]],
    acc: [["WOOD DECK", "2015", "200"], ["PAVING ASP", "1990", "5,000"], ["FENCE CHLK", "1990", "100"]],
  };
  const plain = run(page(opts));
  const { mapCalls, ...mapped } = run(page(opts), { withMap: true });
  sameData(mapped, plain);
  const from = (entity, field) => mapCalls.filter((c) => c.target.entity === entity && c.target.field === field).map((c) => c.text);
  assert.deepEqual(from("property", "parcel_identifier"), [PARID]);
  assert.deepEqual(from("property", "property_type"), ["101", "R3"], "the LUC and the year's class");
  assert.deepEqual(from("property", "livable_floor_area"), ["2000"]);
  assert.deepEqual(from("address_1", "street_name"), ["100 TEST ST"]);
  assert.deepEqual(from("address_1", "municipality_name"), ["(4) MARIETTA"]);
  assert.deepEqual(from("lot", "lot_size_acre"), ["0.5"]);
  assert.deepEqual(from("lot", "paving_type"), ["PAVING ASP"]);
  assert.deepEqual(from("lot", "paving_area_sqft"), ["5,000"]);
  assert.deepEqual(from("lot", "fencing_type"), ["FENCE CHLK"]);
  assert.deepEqual(from("tax_2026", "tax_year"), ["2026", "2026"], "the Appraised and the Assessed row");
  assert.deepEqual(from("tax_2026", "property_market_value_amount"), ["$300,000"]);
  assert.deepEqual(from("tax_2025", "property_assessed_value_amount"), ["$112,000"]);
  assert.deepEqual(from("tax_jurisdiction", "jurisdiction_name"), ["(4) MARIETTA"]);
  assert.deepEqual(from("sales_history_1", "purchase_price_amount"), ["$500,000"]);
  assert.deepEqual(from("deed_1", "book"), ["16000"]);
  assert.deepEqual(from("file_1", "original_url"), ["Click Here"], "the deed link (its href is a unit under it)");
  assert.deepEqual(from("person_1", "first_name"), ["DOE JANE Q &", "DOE JOHN", "DOE JANE Q & DOE JOHN"], "the owner name lines the buyer was parsed from, and the grantee they complete");
  assert.deepEqual(from("mailing_address_1", "postal_code"), ["MARIETTA GA 30060 1234"]);
  assert.ok(mapCalls.filter((c) => c.target.entity === "mailing_address_1").every((c) => c.target.class === "normalized_address"));
  assert.deepEqual(from("structure_1", "foundation_type"), ["FULL"]);
  assert.deepEqual(from("structure_1", "number_of_stories"), ["2"]);
  const layoutsFrom = (field) => mapCalls.filter((c) => /^layout_\d+$/.test(c.target.entity) && c.target.field === field).map((c) => c.text);
  assert.deepEqual(layoutsFrom("space_type").filter((t) => t === "3").length, 3, "each of the 3 bedrooms from the Bedrooms count");
  assert.ok(layoutsFrom("space_type").includes("31 - WDDCK WOOD DECKS"));
  assert.ok(layoutsFrom("space_type").includes("WOOD DECK"));
  assert.ok(layoutsFrom("size_square_feet").includes("400"), "the attached garage from Att Garage Sq Ft");
  assert.ok(["150", "250"].every((a) => layoutsFrom("size_square_feet").includes(a)), "and from the garage sections that add up to it");
  assert.deepEqual(from("property_improvement_1", "improvement_type"), ["NEW BLDG", "101", "R3"], "NEW BLDG reads the class too");
  assert.deepEqual(from("property_improvement_1", "permit_number"), ["P-1"]);
  // fixed values are not read from the page; the Seed's address and parcel are not the script's to map
  assert.deepEqual(from("property_improvement_1", "improvement_status"), []);
  assert.deepEqual(from("address_1", "country_code"), []);
  assert.ok(!mapCalls.some((c) => ["address", "parcel"].includes(c.target.entity)));
  // every mapped entity is written, and every field mapped has a value
  for (const c of mapCalls) {
    const written = mapped[`${c.target.entity}.json`];
    assert.ok(written, `${c.target.entity} is written`);
    assert.ok(written[c.target.field] != null, `${c.target.entity}.${c.target.field} has a value`);
  }
});

test("with elephant-cli map, rows written without <tbody> are selected in the tbody HTML5 implies", () => {
  const opts = { permits: [["01/02/2020", "P-1", "$0", "REMODEL"], ["02/02/2021", "P-2", "$9", "DECK"]] };
  const { mapCalls } = run(page(opts).replace(/<\/?tbody>/g, ""), { withMap: true });
  const permit2 = mapCalls.find((c) => c.target.entity === "property_improvement_2" && c.target.field === "permit_number");
  assert.equal(permit2.text, "P-2");
  assert.match(permit2.selector, /> tbody > tr:nth-of-type\(2\) >/);
});

test("with elephant-cli map, a value the page shows twice is mapped from both places only when they agree", () => {
  // The current-year tables repeat the newest history row; one cell here disagrees (Appraised Land).
  const current = (id, headers, row) => gridT(id, headers, [row]);
  const html = page({ sales: [["3/8/2022", "$500,000", "WD", "16000", "0001", "VALID SALE", "SELLER ONE", "ROE RICHARD"]] })
    .replace('<table class="tabular-data" id="ctlBodyPane_ctl08_ctl01_gvValuationHistoricalAppr"', `${current("ctlBodyPane_ctl08_ctl01_gvValuationAppr", ["Year", "Property Class", "LUC", "Appraised Land", "Appraised Building Value", "Total Appraised Value"], ["2026", "R3", "101", "$99,999", "$200,000", "$300,000"])}<table class="tabular-data" id="ctlBodyPane_ctl08_ctl01_gvValuationHistoricalAppr"`)
    .replace('<table class="tabular-data" id="ctlBodyPane_ctl10_ctl01_gvValuationHistoricalAsmt"', `${current("ctlBodyPane_ctl10_ctl01_gvValuationAsmt", ["Year", "Assessed Land", "Assessed Building Value", "Total Assessed Value"], ["2026", "$40,000", "$80,000", "$120,000"])}<table class="tabular-data" id="ctlBodyPane_ctl10_ctl01_gvValuationHistoricalAsmt"`)
    .replace('["Att Garage Sq Ft", "400"]', '["Att Garage Sq Ft", "500"]')
    .replace("<td><span>400</span></td>", "<td><span>500</span></td>");
  const plain = run(html);
  const { mapCalls, ...mapped } = run(html, { withMap: true });
  sameData(mapped, plain);
  const sel = (entity, field) => mapCalls.filter((c) => c.target.entity === entity && c.target.field === field).map((c) => c.selector);
  const inCurrent = (s) => s.startsWith("#ctlBodyPane_ctl08_ctl01_gvValuationAppr ") || s.startsWith("#ctlBodyPane_ctl10_ctl01_gvValuationAsmt ");
  assert.equal(sel("tax_2026", "property_market_value_amount").filter(inCurrent).length, 1, "the same total in both tables");
  assert.equal(sel("tax_2026", "property_assessed_value_amount").filter(inCurrent).length, 1);
  assert.equal(sel("tax_2026", "property_land_amount").filter(inCurrent).length, 0, "a disagreeing cell is not a source");
  assert.equal(sel("tax_2025", "property_market_value_amount").filter(inCurrent).length, 0, "no current row for 2025");
  assert.equal(sel("property", "property_type").filter(inCurrent).length, 2, "the year's LUC and class, shown twice");
  // the card's garage (500) is not the sum of its sections (150 + 250): only the card is a source
  const garage = mapCalls.filter((c) => /^layout_\d+$/.test(c.target.entity) && c.target.field === "size_square_feet").map((c) => c.text);
  assert.ok(garage.includes("500") && !garage.includes("150") && !garage.includes("250"));
  // a buyer who is not the owner is read from the grantee alone
  assert.deepEqual(mapCalls.filter((c) => c.target.entity === "person_1" && c.target.field === "last_name").map((c) => c.text), ["ROE RICHARD"]);
});

test("a building/unit slash pair keeps both parts as the unit (BLDG/UNIT 600/630, SUITE/UNIT 4/2)", () => {
  for (const [situs, unit] of [["3225 TEST RD BLDG/UNIT 600/630", "600 UNIT 630"], ["625 TEST LN SUITE/UNIT 4/2", "4 UNIT 2"]]) {
    const out = run(page({ situs, luc: "106", cls: "R3", desc: "Residential condominium" }));
    assert.equal(out["property.json"].ownership_estate_type, "Condominium", situs);
    assert.ok(out["address_1.json"], situs);
    assert.equal(out["address_1.json"].unit_identifier, unit, situs);
    assert.equal(out["address_1.json"].street_name, "TEST", situs);
  }
  // a single designator is unchanged
  const one = run(page({ situs: "100 TEST ST UNIT 5", luc: "106", cls: "R3", desc: "Residential condominium" }));
  assert.equal(one["address_1.json"].unit_identifier, "5");
});

// The split adds the parcel's rows of the Tax Assessor's daily parcel layer as captures/gis-taxassessorsdaily.json.
const LAYER_FILE = "captures/gis-taxassessorsdaily.json";
const layerRow = (a) => ({ page: 0, attributes: { OBJECTID: 1, PIN: PARID, PARID, ACRES: 0, ACRE_DEEDED: 0, LAND_SQFT: null, LOTNUM: null, BLOCK: " ", ...a } });
const layerDoc = (...rows) => ({ source: { source: "gis-taxassessorsdaily", capture_id: "test" }, features: rows });

test("assessor layer: lot and block go to location; acreage fills only what the report prints as 0", () => {
  const zero = page({ acres: "0", landSf: "0", acc: [] });
  const before = run(zero);
  assert.equal(before["lot.json"], undefined, "a report with Acres 0 and no paving or fencing gives no lot");
  assert.deepEqual(before["location.json"], { township: null, range: null, section: null, block: null });

  const out = run(zero, { files: { [LAYER_FILE]: layerDoc(layerRow({ ACRES: 0.309, LAND_SQFT: 13461, LOTNUM: "121F", BLOCK: "A " })) } });
  assert.deepEqual(out["location.json"], { township: null, range: null, section: null, block: "A", lot: "121F" });
  assert.equal(out["lot.json"].lot_size_acre, 0.309);
  assert.equal(out["lot.json"].lot_area_sqft, null, "the layer's LAND_SQFT is another measure; not used");
  assert.equal(out["lot.json"].lot_type, "GreaterThanOneQuarterAcre");
  const payload = JSON.parse(out["source_payload.ndjson"]);
  assert.equal(payload.assessor_layer.lot_size_acre_from, "gis-taxassessorsdaily");
  assert.equal(payload.assessor_layer.rows.length, 1);
  // everything else is what the report alone gives
  const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !["location.json", "lot.json", "relationship_property_lot.json", "source_payload.ndjson"].includes(k)));
  assert.deepEqual(strip(out), strip(before));
});

test("assessor layer: a report value is never replaced; a differing layer value is only noted", () => {
  const out = run(page(), { files: { [LAYER_FILE]: layerDoc(layerRow({ ACRES: 0.49, LAND_SQFT: 21000, LOTNUM: "7", BLOCK: null })) } });
  assert.equal(out["lot.json"].lot_size_acre, 0.5);
  assert.equal(out["lot.json"].lot_area_sqft, 21780);
  assert.deepEqual(out["location.json"], { township: null, range: null, section: null, block: null, lot: "7" });
  const w = JSON.parse(out["source_payload.ndjson"]).warnings.map((x) => x.field);
  assert.deepEqual(w.filter((f) => f.startsWith("gis-")), ["gis-taxassessorsdaily.ACRES"]);
  // the report's Acres is ACRES cut to 3 decimals: 0.5009 is the same value
  const same = run(page(), { files: { [LAYER_FILE]: layerDoc(layerRow({ ACRES: 0.5009 })) } });
  assert.deepEqual(JSON.parse(same["source_payload.ndjson"]).warnings.filter((x) => x.field.startsWith("gis-")), []);
  // without the layer, the output is the one main gives
  const plain = run(page());
  assert.deepEqual(plain["lot.json"], out["lot.json"]);
});

test("assessor layer: rows of another parcel, a condo unit on its building's polygon, rows that disagree", () => {
  const zero = page({ acres: "0", landSf: "", acc: [] });
  const other = run(zero, { files: { [LAYER_FILE]: layerDoc(layerRow({ PIN: "99000000020", PARID: "99000000020", ACRES: 2, LOTNUM: "9" })) } });
  assert.equal(other["lot.json"], undefined);
  assert.deepEqual(other["location.json"], { township: null, range: null, section: null, block: null });
  // a condo unit: its row is drawn on the building's polygon (PIN 99000009010), whose ACRES is not the unit's lot
  const unit = run(zero, { files: { [LAYER_FILE]: layerDoc(layerRow({ PIN: "99000009010", ACRES: 0.0346, LOTNUM: "12", BLOCK: "C" })) } });
  assert.equal(unit["lot.json"], undefined);
  assert.deepEqual(unit["location.json"], { township: null, range: null, section: null, block: "C", lot: "12" });
  const split = run(zero, { files: { [LAYER_FILE]: layerDoc(layerRow({ ACRES: 1.2, LOTNUM: "3", BLOCK: "B" }), layerRow({ OBJECTID: 2, ACRES: 1.4, LOTNUM: "3", BLOCK: "B" })) } });
  assert.deepEqual(split["location.json"], { township: null, range: null, section: null, block: "B", lot: "3" });
  assert.equal(split["lot.json"], undefined, "two rows with different ACRES give no acreage");
  const lotDisagree = run(zero, { files: { [LAYER_FILE]: layerDoc(layerRow({ LOTNUM: "3" }), layerRow({ OBJECTID: 2, LOTNUM: "4" })) } });
  assert.deepEqual(lotDisagree["location.json"], { township: null, range: null, section: null, block: null });
});

test("assessor layer, with elephant-cli map: each layer value is mapped from its row's attribute; page mapping unchanged", () => {
  const zero = page({ acres: "0", landSf: "0", acc: [] });
  const files = { [LAYER_FILE]: layerDoc(layerRow({ PIN: "99000000099", PARID: "99000000099", LOTNUM: "1" }), layerRow({ OBJECTID: 2, ACRES: 0.309, LOTNUM: "121F", BLOCK: "A" })) };
  const out = run(zero, { withMap: true, files });
  const layerCalls = out.mapCalls.filter((c) => c.capture);
  assert.deepEqual(layerCalls.map((c) => [c.target.entity, c.target.field, c.path.join("/"), c.value]), [
    ["location", "block", "features/1/attributes/BLOCK", "A"],
    ["location", "lot", "features/1/attributes/LOTNUM", "121F"],
    ["lot", "lot_size_acre", "features/1/attributes/ACRES", 0.309],
    ["lot", "lot_type", "features/1/attributes/ACRES", 0.309],
  ]);
  const plain = run(zero, { withMap: true });
  assert.deepEqual(out.mapCalls.filter((c) => !c.capture), plain.mapCalls);
});
