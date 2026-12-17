// Cobb County, GA (qPublic AppID 1051) — structureMapping.js
// Structure mapping, run inside data_extractor.js on the page it parsed once:
// one entry per improvement card (Residential Improvement Information and
// Commercial Improvement Information), with the lexicon `structure` fields the
// page supports and the raw card values. Unmapped source codes are kept raw
// with a warning; nothing throws on a code.
//
// The CLI still runs this file as the second of the five scripts; run that
// way it only defines `mapStructures` and does nothing else.

const PARSER_VERSION = "cobb-qpublic-structure-v1";

const txt = (s) => (s == null ? "" : String(s)).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

const toInt = (v) => {
  const n = parseInt(String(v || "").replace(/[,$\s]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};
const toNum = (v) => {
  const n = parseFloat(String(v || "").replace(/[,$\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

const EXTERIOR_WALL = {
  BRICK: { exterior_wall_material_primary: "Brick" },
  STUCCO: { exterior_wall_material_primary: "Stucco" },
  // FRAME is the construction type, not the cladding: framing only, the
  // exterior wall material stays null (raw kept in source_payload).
  FRAME: { primary_framing_material: "Wood Frame" },
  "ALUM/VINYL": { exterior_wall_material_primary: "Vinyl Siding" },
  // Concrete masonry block: both the cladding and the load-bearing wall.
  BLOCK: { exterior_wall_material_primary: "Concrete Block", primary_framing_material: "Concrete Block" },
  // Masonry trim or one to three brick/stone sides over frame: the frame
  // cladding material is not stated, so only the framing is mapped.
  "FRAME W/MAS TRIM": { primary_framing_material: "Wood Frame" },
  "1 SIDE BRICK OR STONE": {},
  "2 SIDE BRICK OR STONE": {},
  "3 SIDE BRICK OR STONE": {},
};
const STYLE = {
  RANCH: { architectural_style_type: "Ranch" },
  "TWO STORY": {},
  "BI-LEVEL": {},
  "SPLIT LEVEL": {},
  "1 1/2 STORY": {},
  STUDIO: {},
  TOWNHOME: { attachment_type: "Attached" },
  CONDOMINIUM: { attachment_type: "Attached" },
};
const BASEMENT = {
  FULL: { foundation_type: "Full Basement" },
  PART: { foundation_type: "Partial Basement" },
  CRAWL: { foundation_type: "Crawl Space" },
  NONE: {},
};

const STRUCTURE_REQUIRED_NULLS = [
  "architectural_style_type", "attachment_type", "exterior_wall_material_primary",
  "exterior_wall_material_secondary", "exterior_wall_condition", "exterior_wall_insulation_type",
  "flooring_material_primary", "flooring_material_secondary", "subfloor_material", "flooring_condition",
  "interior_wall_structure_material", "interior_wall_surface_material_primary",
  "interior_wall_surface_material_secondary", "interior_wall_finish_primary", "interior_wall_finish_secondary",
  "interior_wall_condition", "roof_covering_material", "roof_underlayment_type", "roof_structure_material",
  "roof_design_type", "roof_condition", "roof_age_years", "gutters_material", "gutters_condition",
  "roof_material_type", "foundation_type", "foundation_material", "foundation_waterproofing",
  "foundation_condition", "ceiling_structure_material", "ceiling_surface_material", "ceiling_insulation_type",
  "ceiling_height_average", "ceiling_condition", "exterior_door_material", "interior_door_material",
  "window_frame_material", "window_glazing_type", "window_operation_type", "window_screen_material",
  "primary_framing_material", "secondary_framing_material", "structural_damage_indicators",
];

function mapCode(table, field, raw, warnings) {
  const key = txt(raw).toUpperCase();
  if (!key) return {};
  if (Object.prototype.hasOwnProperty.call(table, key)) return table[key];
  warnings.push({ field, raw: key, reason: "unmapped source code; kept raw" });
  return {};
}

// page: the parsed report from data_extractor.js ({ $, section, cards, ... }).
// Each structure field is noted with the card cell it was read from (page.note).
function mapStructures(page) {
  const warnings = [];
  const note = page.note || ((obj) => obj);
  // Assigns a code's mapped fields, each read from card cell `label`.
  const assignCode = (s, c, table, label) => {
    const fields = mapCode(table, label, c[label], warnings);
    Object.assign(s, fields);
    Object.keys(fields).forEach((k) => note(s, k, [c, label]));
  };
  const residential = page.cards(page.section("Residential Improvement Information"));
  const commercial = page.cards(page.section("Commercial Improvement Information"));

  const structures = residential.map((c) => {
    const s = {};
    STRUCTURE_REQUIRED_NULLS.forEach((k) => (s[k] = null));
    assignCode(s, c, EXTERIOR_WALL, "Exterior Wall");
    assignCode(s, c, STYLE, "Style");
    assignCode(s, c, BASEMENT, "Basement");
    const stories = toNum(c["Stories"]);
    if (stories != null && stories > 0) {
      s.number_of_stories = stories;
      note(s, "number_of_stories", [c, "Stories"]);
    }
    const finBsmt = toInt(c["Finished Bsmt Sqft"]);
    if (finBsmt != null && finBsmt > 0) {
      s.finished_basement_area = finBsmt;
      note(s, "finished_basement_area", [c, "Finished Bsmt Sqft"]);
    }
    return { card: toInt(c.Card) || 1, kind: "residential", structure: s, raw: c };
  });

  const result = {
    parser_version: PARSER_VERSION,
    residential_cards: residential,
    commercial_cards: commercial,
    structures,
    warnings,
  };
  return result;
}

module.exports = { mapStructures, PARSER_VERSION };
