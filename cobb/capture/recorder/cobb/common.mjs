import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DIR = path.dirname(new URL(import.meta.url).pathname);
export const ORIGIN = "https://superiorcourtclerk.cobbcounty.gov";
export const APP = `${ORIGIN}/LandmarkWeb`;

export function saveDiscovery(name, value) {
  const d = path.join(DIR, "discovery");
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, name), typeof value === "string" ? value : `${JSON.stringify(value, null, 1)}\n`);
}
