// Offline lexicon pre-check for one transformed property bundle ({filename: json}).
// Walks the data-group root -> relationship schemas -> class schemas exactly as the
// published manifest links them, validates every reached file with a JSON-Schema subset
// (type, enum, const, required, properties, additionalProperties, pattern, minimum, maximum,
// minItems, items, oneOf, anyOf, allOf, format date), and reports unreached files.
// A pre-check only: `elephant-cli validate` is the acceptance test.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const GATEWAYS = ["https://gateway.pinata.cloud/ipfs", "https://ipfs.io/ipfs", "https://dweb.link/ipfs"];

export function createSchemaStore(cacheDir, manifest) {
  mkdirSync(cacheDir, { recursive: true });
  const memory = new Map();
  return {
    manifest,
    async get(cid) {
      if (memory.has(cid)) return memory.get(cid);
      const file = path.join(cacheDir, `${cid}.json`);
      if (!existsSync(file)) {
        let body = null;
        for (const gateway of GATEWAYS) {
          try {
            const response = await fetch(`${gateway}/${cid}`);
            if (response.ok) { body = await response.text(); break; }
          } catch { /* try the next gateway */ }
        }
        if (body === null) throw new Error(`schema ${cid} unavailable from every gateway`);
        writeFileSync(file, body);
      }
      const schema = JSON.parse(readFileSync(file, "utf8"));
      memory.set(cid, schema);
      return schema;
    },
  };
}

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const typeMatches = (v, t) => t === typeOf(v) || (t === "number" && typeof v === "number");

export function validateValue(value, schema, at = "$", errors = []) {
  if (!schema || typeof schema !== "object") return errors;
  if (schema.allOf) for (const s of schema.allOf) validateValue(value, s, at, errors);
  if (schema.oneOf) {
    const passing = schema.oneOf.filter((s) => validateValue(value, s, at, []).length === 0).length;
    if (passing !== 1) errors.push(`${at}: matches ${passing} oneOf options (needs exactly 1)`);
  }
  if (schema.anyOf && !schema.anyOf.some((s) => validateValue(value, s, at, []).length === 0)) {
    errors.push(`${at}: matches no anyOf option`);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeMatches(value, t))) {
      errors.push(`${at}: type ${typeOf(value)} not in ${types.join("|")}`);
      return errors;
    }
  }
  if (schema.enum && !schema.enum.some((e) => e === value)) errors.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if ("const" in schema && schema.const !== value) errors.push(`${at}: != const ${JSON.stringify(schema.const)}`);
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${at}: ${JSON.stringify(value)} fails pattern ${schema.pattern}`);
    if (schema.format === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errors.push(`${at}: ${value} is not a date`);
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) errors.push(`${at}: ${value} < minimum ${schema.minimum}`);
    if (typeof schema.maximum === "number" && value > schema.maximum) errors.push(`${at}: ${value} > maximum ${schema.maximum}`);
    if (schema.format === "currency" && Math.round(value * 100) !== value * 100) errors.push(`${at}: ${value} has more than 2 decimals`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) errors.push(`${at}: ${value.length} items < minItems ${schema.minItems}`);
    if (schema.items) value.forEach((item, i) => validateValue(item, schema.items, `${at}[${i}]`, errors));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${at}: missing required ${key}`);
    const props = schema.properties ?? {};
    for (const [key, v] of Object.entries(value)) {
      if (props[key]) validateValue(v, props[key], `${at}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${at}: additional property ${key}`);
    }
  }
  return errors;
}

const linkTarget = (ref) => (ref && typeof ref["/"] === "string" ? ref["/"].replace(/^\.\//, "") : null);

/** @returns {Promise<{errors: string[], reached: string[], unused: string[]}>} */
export async function precheckBundle(files, store) {
  const errors = [];
  const reached = new Set();
  const roots = Object.entries(files).filter(([, v]) => v && typeof v.label === "string" && v.relationships);
  if (!roots.length) errors.push("no data-group root found");
  for (const [rootName, root] of roots) {
    reached.add(rootName);
    const groupCid = store.manifest[root.label]?.ipfsCid;
    if (!groupCid) { errors.push(`${rootName}: unknown data group ${root.label}`); continue; }
    const group = await store.get(groupCid);
    const rootKeys = Object.keys(root).sort().join(",");
    if (rootKeys !== "label,relationships") errors.push(`${rootName}: root keys must be exactly label,relationships (got ${rootKeys})`);
    for (const [key, refValue] of Object.entries(root.relationships)) {
      const relDef = group.properties?.relationships?.properties?.[key];
      if (!relDef) { errors.push(`${rootName}: relationship ${key} not in ${root.label}`); continue; }
      const relCid = relDef.cid ?? relDef.items?.cid;
      const relSchema = relCid ? await store.get(relCid) : null;
      const refs = Array.isArray(refValue) ? refValue : [refValue];
      if (Array.isArray(refValue) && !(relDef.type === "array" || relDef.type?.includes?.("array"))) errors.push(`${key}: array given for a single relationship`);
      for (const ref of refs) {
        const relFile = linkTarget(ref);
        const rel = files[relFile];
        if (!rel) { errors.push(`${key}: missing relationship file ${relFile}`); continue; }
        reached.add(relFile);
        const extra = Object.keys(rel).filter((k) => k !== "from" && k !== "to");
        if (extra.length) errors.push(`${relFile}: relationship has extra keys ${extra.join(",")}`);
        for (const end of ["from", "to"]) {
          const target = linkTarget(rel[end]);
          if (!files[target]) { errors.push(`${relFile}.${end}: missing entity ${target}`); continue; }
          reached.add(target);
          const classCid = relSchema?.properties?.[end]?.cid;
          if (!classCid) { errors.push(`${relFile}.${end}: relationship schema has no class cid`); continue; }
          const classSchema = await store.get(classCid);
          for (const e of validateValue(files[target], classSchema, target)) errors.push(e);
        }
      }
    }
  }
  const unused = Object.keys(files).filter((f) => !reached.has(f));
  for (const f of unused) errors.push(`Unused data JSON file: ${f}`);
  return { errors: [...new Set(errors)], reached: [...reached], unused };
}
