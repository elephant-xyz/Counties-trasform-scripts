// Ad-hoc paced probe through the portal tab (dev aid): node opengov-try.mjs <portal> <path1> [path2...]
import { chromium } from "playwright-core";
import { OpenGovClient, API, OPENGOV_PORTALS } from "./opengov.mjs";
const [key, ...paths] = process.argv.slice(2);
const browser = await chromium.connectOverCDP(process.env.COBB_CDP_URL ?? "http://127.0.0.1:9333");
const log = (e, f) => console.log(JSON.stringify({ e, ...f }));
const c = new OpenGovClient({ key, ctx: browser.contexts()[0], log });
for (const p of paths) {
  try {
    const j = await c.get(`${API}/${OPENGOV_PORTALS[key].tenant}${p}`);
    const d = Array.isArray(j?.data) ? j.data : [];
    const ids = d.map((x) => Number(x.id));
    const nonDraft = d.filter((x) => x.attributes?.recordNo).length;
    console.log(JSON.stringify({ p, n: d.length, nonDraft, max: Math.max(...ids), min: Math.min(...ids), meta: j?.meta, last: j?.links?.last?.replace(API, "").slice(0, 200), sample: d.slice(0, 2).map((x) => x.attributes?.recordNo) }));
  } catch (e) { console.log(JSON.stringify({ p, err: e.message, status: e.status })); }
}
process.exit(0);
