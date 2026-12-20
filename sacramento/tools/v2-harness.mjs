// Offline stand-in for `elephant-cli transform --transform-version 2` used only for local
// iteration before the real CLI is installed. It reproduces the CLI's Transform v2 contract
// as read from elephant-cli src/lib/transform-v2.ts (main @ 0876091):
// - writeJson(name, value): snake_case stem, unique, metadata injected
//   (request_identifier from parcel.json; source_http_request kept or filled from parcel.json)
// - writeRelationship({type,name,from,to}): both ends written before, file = {from,to} links
// - the data-group root collects relationships by type; array vs single per the group schema.
// It is NOT an acceptance test: `elephant-cli validate` against the live manifest is.

import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

/**
 * @param {string} inputDir  directory holding parcel.json, address.json, captures.json, captures/
 * @param {string} handlerPath
 * @param {object} groupSchema  County data-group JSON schema (for cardinality)
 * @returns {Promise<{files: Record<string, object>, warnings: string[]}>}
 */
export async function runTransformV2(inputDir, handlerPath, groupSchema, { dataGroup = "County", groupCid } = {}) {
  const readJson = (p) => JSON.parse(readFileSync(path.join(inputDir, p), "utf8"));
  const captures = readJson("captures.json");
  const address = readJson("address.json");
  const parcel = readJson("parcel.json");
  const request = parcel.source_http_request;
  const id = parcel.request_identifier;
  if (!request) throw new Error("parcel.json missing source_http_request");
  if (!id) throw new Error("parcel.json missing request_identifier");

  const files = {};
  const entities = new Set();
  const relationships = new Map();
  const warnings = [];
  const readCapture = async (name) => {
    const entry = captures.captures.find((c) => c.name === name);
    if (!entry) throw new Error(`Unknown capture: ${name}`);
    return readFileSync(path.join(inputDir, entry.path), "utf8");
  };
  const writeJson = async (name, value) => {
    if (!NAME.test(name)) throw new Error(`Invalid output name "${name}"`);
    if (files[`${name}.json`]) throw new Error(`Duplicate output name: ${name}`);
    entities.add(name);
    files[`${name}.json`] = { ...value, source_http_request: value.source_http_request ?? request, request_identifier: id };
  };
  const writeRelationship = async ({ type, name, from, to }) => {
    if (!NAME.test(name)) throw new Error(`Invalid output name "${name}"`);
    if (files[`${name}.json`]) throw new Error(`Duplicate output name: ${name}`);
    if (!entities.has(from)) throw new Error(`Unknown relationship source: ${from}`);
    if (!entities.has(to)) throw new Error(`Unknown relationship target: ${to}`);
    files[`${name}.json`] = { from: { "/": `./${from}.json` }, to: { "/": `./${to}.json` } };
    const refs = relationships.get(type) ?? [];
    refs.push({ "/": `./${name}.json` });
    relationships.set(type, refs);
  };

  const mod = await import(`${pathToFileURL(handlerPath).href}?t=${Date.now()}`);
  await mod.handler({
    input: { request_identifier: id, source_http_request: request, address, parcel, captures, readCapture },
    readCapture,
    writeJson,
    writeRelationship,
    logger: { warn: (m) => warnings.push(m), info: () => {}, debug: () => {} },
  });

  const root = {};
  const relSchemas = groupSchema?.properties?.relationships?.properties ?? {};
  for (const [type, refs] of relationships) {
    const rel = relSchemas[type];
    if (!rel) throw new Error(`Relationship type "${type}" is not valid for ${dataGroup}`);
    const isArray = rel.type === "array" || (Array.isArray(rel.type) && rel.type.includes("array"));
    if (isArray) root[type] = refs;
    else {
      if (refs.length > 1) throw new Error(`Relationship type "${type}" only allows one relationship`);
      root[type] = refs[0];
    }
  }
  files[`${groupCid ?? dataGroup}.json`] = { label: dataGroup, relationships: root };
  return { files, warnings };
}
