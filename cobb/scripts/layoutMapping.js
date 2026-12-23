// Cobb County, GA (qPublic AppID 1051) — layoutMapping.js
// Layout mapping, run inside data_extractor.js on the page it parsed once:
//   - one "Building" layout per improvement card (residential or commercial)
//   - per residential card: Bedroom, Full Bathroom and Half Bathroom layouts
//     from the card counts, and one layout per Additions code that names a
//     space (porch, deck, patio, garage, basement, ...)
//   - Accessory Information items that name a space, under their card
//   - lot features from accessories (paving, fencing)
// Additions codes that describe building sections rather than spaces (frame
// overhang, bay, half story, ...) and accessories with no lexicon space stay
// raw. Unknown codes are kept raw with a warning; nothing throws on a code.
//
// The CLI still runs this file as the third of the five scripts; run that way
// it only defines `mapLayouts` and does nothing else.

const PARSER_VERSION = "cobb-qpublic-layout-v1";

const txt = (s) => (s == null ? "" : String(s)).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

const toInt = (v) => {
  const n = parseInt(String(v || "").replace(/[,$\s]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};

const LAYOUT_REQUIRED_NULLS = [
  "flooring_material_type", "size_square_feet", "has_windows", "window_design_type", "window_material_type",
  "window_treatment_type", "furnished", "paint_condition", "flooring_wear", "clutter_level", "visible_damage",
  "countertop_material", "cabinet_style", "fixture_finish_quality", "design_style", "natural_light_quality",
  "decor_elements", "pool_type", "pool_equipment", "spa_type", "safety_features", "view_type",
  "lighting_features", "condition_issues", "pool_condition", "pool_surface_type", "pool_water_quality",
];

function blankLayout(spaceType, isExterior, isFinished) {
  const l = { space_type: spaceType };
  LAYOUT_REQUIRED_NULLS.forEach((k) => (l[k] = null));
  l.is_exterior = isExterior;
  l.is_finished = isFinished;
  return l;
}

// Additions sketch codes: "<code> - <abbr> <description>".
// space: lexicon space_type; null = a building section, kept raw by design.
const ADDITION_CODES = {
  "10": { space: null, note: "one-story frame section of the main building" },
  "11": { space: "Open Porch", exterior: true, finished: false },
  "12": { space: "Enclosed Porch", exterior: false, finished: true },
  "13": { space: "Attached Garage", exterior: false, finished: false },
  "14": { space: "Storage Room", exterior: false, finished: false },
  "15": { space: null, note: "frame bay section" },
  "16": { space: null, note: "frame overhang section" },
  "17": { space: null, note: "frame half-story section" },
  "175": { space: null, note: "frame three-quarter-story section" },
  "18": { space: "Attic", exterior: false, finished: false },
  "20": { space: null, note: "one-story masonry section of the main building" },
  "23": { space: "Attached Garage", exterior: false, finished: false },
  "24": { space: "Storage Room", exterior: false, finished: false },
  "25": { space: null, note: "masonry bay section" },
  "26": { space: null, note: "masonry overhang section" },
  "275": { space: null, note: "masonry three-quarter-story section" },
  "30": { space: "Attached Carport", exterior: true, finished: false },
  "31": { space: "Deck", exterior: true, finished: false },
  "32": { space: null, note: "canopy" },
  "33": { space: "Patio", exterior: true, finished: false },
  "34": { space: "Patio", exterior: true, finished: false },
  "35": { space: "Stoop", exterior: true, finished: false },
  "41": { space: "Screened Porch", exterior: true, finished: false },
  "50": { space: "Basement", exterior: false, finished: false },
  "51": { space: "Basement", exterior: false, finished: true },
  "61": { space: "Attached Garage", exterior: false, finished: false },
};

// Accessory (outbuilding / yard item) descriptions.
const ACCESSORY = {
  "DET GARAGE": { space: "Detached Garage", exterior: false, finished: false },
  "WOOD DECK": { space: "Deck", exterior: true, finished: false },
  POOL: { space: "Outdoor Pool", exterior: true, finished: false },
  "METAL SHED": { space: "Shed", exterior: false, finished: false },
  "FRAME SHED": { space: "Shed", exterior: false, finished: false },
  "OUTDR COOK": { space: "Outdoor Kitchen", exterior: true, finished: false },
  "SCRN PORCH": { space: "Screened Porch", exterior: true, finished: false },
  "1ST FRAME": { space: null, note: "first-floor frame section of an accessory dwelling" },
  "SINGLE WID": { space: null, note: "single-wide manufactured home" },
  CANOPY: { space: null, note: "canopy" },
  "CANOPY RF-": { space: null, note: "canopy roof" },
  "PAVING ASP": { lot: { paving_type: "Asphalt" } },
  "PAVING CON": { lot: { paving_type: "Concrete" } },
  "FENCE CHLK": { lot: { fencing_type: "ChainLink" } },
  STOCKADE: { lot: { fencing_type: "Stockade" } },
  "ATTACH GAR": { space: "Attached Garage", exterior: false, finished: false },
  CARPORT: { space: "Detached Carport", exterior: true, finished: false },
  "HORSE BARN": { space: "Barn", exterior: false, finished: false },
  "BR/ST SHED": { space: "Shed", exterior: false, finished: false },
  "COMM POOL": { space: "Outdoor Pool", exterior: true, finished: false },
  // Known items with no lexicon space: kept raw.
  BILLBOARD: { space: null, note: "billboard structure" },
  "CELL TOWER": { space: null, note: "cell tower" },
  "CONC STAVE": { space: null, note: "concrete stave silo" },
  "DOCK LGT": { space: null, note: "dock (light construction)" },
  "STEEL BLDG": { space: null, note: "steel outbuilding, use not stated" },
  "POLE BLDG": { space: null, note: "pole building, use not stated" },
  "TENNIS CRT": { space: null, note: "tennis court" },
};

// Ceiling for Bedrooms, Bathrooms and Half Bathrooms on one residential card. No real
// residential card reaches 100 of one room type, so every real count still gets its layouts.
const MAX_ROOMS_PER_CARD = 100;

// page: the parsed report from data_extractor.js ({ $, section, cards, cardGrids, ... }).
// Each layout and lot field read from the page is noted with the cells it was read from (page.note); fixed values
// (a building's space type, is_exterior of a room) are not.
function mapLayouts(page) {
  const warnings = [];
  const rawKept = [];
  const note = page.note || ((obj) => obj);
  const noteAll = (obj, fields, ...sources) => {
    fields.forEach((f) => note(obj, f, ...sources));
    return obj;
  };
  const SPACE = ["space_type", "is_exterior", "is_finished"];

  const resCards = page.cards(page.section("Residential Improvement Information"));
  const comCards = page.cards(page.section("Commercial Improvement Information"));
  const additions = page.cardGrids(page.section("Additions"), "gvwAdditions");
  const accessories = page.cardGrids(page.section("Accessory Information"), "gvwOBY");

  const buildings = [];
  const byCard = new Map();
  const addBuilding = (cardNo, kind, layout) => {
    const b = { card: cardNo, kind, layout, children: [] };
    buildings.push(b);
    if (!byCard.has(cardNo)) byCard.set(cardNo, b);
    return b;
  };

  resCards.forEach((c) => {
    const cardNo = toInt(c.Card) || 1;
    const l = blankLayout("Building", false, true);
    l.building_number = cardNo;
    note(l, "building_number", [c, "Card"]);
    const sf = toInt(c["Res Sq Ft"]);
    if (sf != null && sf > 0) {
      l.size_square_feet = sf;
      l.livable_area_sq_ft = sf;
      noteAll(l, ["size_square_feet", "livable_area_sq_ft"], [c, "Res Sq Ft"]);
    }
    const yb = toInt(c["Year Built"]);
    if (yb != null && yb > 0) l.built_year = yb;
    note(l, "built_year", [c, "Year Built"]);
    const b = addBuilding(cardNo, "residential", l);
    const rooms = [
      ["Bedrooms", "Bedroom"],
      ["Bathrooms", "Full Bathroom"],
      ["Half Bathrooms", "Half Bathroom / Powder Room"],
    ];
    rooms.forEach(([label, space]) => {
      const n = toInt(c[label]) || 0;
      // One layout per room. A count above MAX_ROOMS_PER_CARD is not a real room count (a
      // malformed value would make that many layouts); no layouts are made for it and the raw
      // value is kept in the warnings.
      if (n > MAX_ROOMS_PER_CARD) {
        warnings.push({ field: label, raw: c[label], reason: `room count above ${MAX_ROOMS_PER_CARD} on card ${cardNo}; no room layouts made, kept raw` });
        return;
      }
      for (let i = 0; i < n; i += 1) b.children.push({ layout: note(blankLayout(space, false, true), "space_type", [c, label]), from: label });
    });
    const rec = toInt(c["Rec Room"]);
    if (rec != null && rec > 0) {
      const l2 = blankLayout("Game Room", false, true);
      l2.size_square_feet = rec;
      noteAll(l2, ["space_type", "size_square_feet"], [c, "Rec Room"]);
      b.children.push({ layout: l2, from: "Rec Room" });
    }
  });

  comCards.forEach((c) => {
    const cardNo = toInt(c.Card) || 1;
    const l = blankLayout("Building", false, true);
    l.building_number = cardNo;
    note(l, "building_number", [c, "Card"]);
    const sf = toInt(c["Sqft"]);
    if (sf != null && sf > 0) {
      l.size_square_feet = sf;
      l.total_area_sq_ft = sf;
      noteAll(l, ["size_square_feet", "total_area_sq_ft"], [c, "Sqft"]);
    }
    const yb = toInt(c["Year Built"]);
    if (yb != null && yb > 0) l.built_year = yb;
    note(l, "built_year", [c, "Year Built"]);
    addBuilding(cardNo, "commercial", l);
  });

  // Additions: each line's Lower/First/Second/Third cells may name a code.
  const garageFromAdditions = new Map();
  const garageCells = new Map(); // card -> the Additions cells its garage sections were read from
  additions.forEach(({ card, rows }) => {
    const b = byCard.get(card);
    rows.forEach((r) => {
      const area = toInt(r["Area"]);
      ["Lower", "First", "Second", "Third"].forEach((level) => {
        const cell = r[level];
        if (!cell) return;
        const code = (cell.match(/^(\d+)\s*-/) || [])[1];
        const def = code ? ADDITION_CODES[code] : undefined;
        if (!def) {
          warnings.push({ field: "Additions", raw: cell, reason: "unmapped additions code; kept raw" });
          return;
        }
        if (!def.space || !b) {
          rawKept.push({ field: "Additions", raw: cell, card, reason: def.note || "no building card" });
          return;
        }
        const l = noteAll(blankLayout(def.space, def.exterior, def.finished), [...SPACE, "floor_level"], [r, level]);
        if (area != null && area > 0) l.size_square_feet = area;
        note(l, "size_square_feet", [r, "Area"]);
        if (level === "First") l.floor_level = "1st Floor";
        if (level === "Second") l.floor_level = "2nd Floor";
        if (level === "Third") l.floor_level = "3rd Floor";
        if (def.space === "Attached Garage") {
          // Garage sketch sections are parts of one garage; summed below.
          garageFromAdditions.set(card, (garageFromAdditions.get(card) || 0) + (area || 0));
          garageCells.set(card, [...(garageCells.get(card) || []), [r, level], [r, "Area"]]);
          return;
        }
        b.children.push({ layout: l, from: `Additions ${level}: ${cell}` });
      });
    });
  });

  // One attached garage per card: the card's "Att Garage Sq Ft" (which is the
  // sum of the garage sketch sections), else the summed sketch sections.
  resCards.forEach((c) => {
    const cardNo = toInt(c.Card) || 1;
    const g = toInt(c["Att Garage Sq Ft"]);
    const sketch = garageFromAdditions.get(cardNo);
    const size = g != null && g > 0 ? g : sketch;
    if ((size != null || garageFromAdditions.has(cardNo)) && byCard.get(cardNo) && (size > 0 || garageFromAdditions.has(cardNo))) {
      const l = blankLayout("Attached Garage", false, false);
      if (size > 0) l.size_square_feet = size;
      // From the card's size; from the sketch sections when the card has none, or as well when they add up to it.
      const fromCard = g != null && g > 0;
      noteAll(l, ["space_type", "size_square_feet"], fromCard ? [c, "Att Garage Sq Ft"] : [], !fromCard || sketch === g ? garageCells.get(cardNo) || [] : []);
      byCard.get(cardNo).children.push({ layout: l, from: g > 0 ? "Att Garage Sq Ft" : "Additions garage sections" });
    }
  });

  const lot = {};
  const looseAccessories = [];
  accessories.forEach(({ card, rows }) => {
    rows.forEach((r) => {
      const desc = txt(r["Description"]).toUpperCase();
      const def = ACCESSORY[desc];
      const area = toInt(r["Area"]);
      const yb = toInt(r["Year Built"]);
      if (!def) {
        warnings.push({ field: "Accessory Description", raw: desc, reason: "unmapped accessory code; kept raw" });
        return;
      }
      if (def.lot) {
        if (def.lot.paving_type) {
          // The lexicon holds one paving type: keep the larger paved area.
          if (!lot.paving_area_sqft || (area || 0) > lot.paving_area_sqft) {
            lot.paving_type = def.lot.paving_type;
            lot.paving_area_sqft = area && area > 0 ? area : null;
            note(lot, "paving_type", [r, "Description"]);
            note(lot, "paving_area_sqft", [r, "Area"]);
          }
        }
        if (def.lot.fencing_type) {
          lot.fencing_type = def.lot.fencing_type;
          note(lot, "fencing_type", [r, "Description"]);
        }
        rawKept.push({ field: "Accessory", raw: `${desc} ${r["Year Built"]} ${r["Area"]}`, card, reason: "mapped to lot" });
        return;
      }
      if (!def.space) {
        rawKept.push({ field: "Accessory", raw: desc, card, reason: def.note });
        return;
      }
      const l = noteAll(blankLayout(def.space, def.exterior, def.finished), SPACE, [r, "Description"]);
      // Accessory "Area" is a unit count (1) for some items (outdoor kitchen),
      // not square feet; only areas of 10 or more are taken as square feet.
      if (area != null && area >= 10) l.size_square_feet = area;
      if (yb != null && yb > 0) l.built_year = yb;
      note(l, "size_square_feet", [r, "Area"]);
      note(l, "built_year", [r, "Year Built"]);
      const b = byCard.get(card);
      if (b) b.children.push({ layout: l, from: `Accessory: ${desc}` });
      else looseAccessories.push({ layout: l, from: `Accessory: ${desc}`, card });
    });
  });

  // Number the layouts: building k -> "k", its spaces -> "k.1", "k.2", ...
  let top = 0;
  buildings.forEach((b) => {
    top += 1;
    b.layout.space_type_index = String(top);
    b.children.forEach((ch, i) => (ch.layout.space_type_index = `${top}.${i + 1}`));
  });
  looseAccessories.forEach((a) => {
    top += 1;
    a.layout.space_type_index = String(top);
  });

  const result = {
    parser_version: PARSER_VERSION,
    buildings,
    loose_accessories: looseAccessories,
    lot,
    additions,
    accessories,
    raw_kept: rawKept,
    warnings,
  };
  return result;
}

module.exports = { mapLayouts, PARSER_VERSION };
