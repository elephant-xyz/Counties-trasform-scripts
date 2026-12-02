// Probe dallas.tx.publicsearch.us: run one in-app search and dump the raw fulfilled frame's
// meta (statistics: doc types, years) plus a few sample docs. Fails closed on a human check.
// Usage: node clerk_probe.mjs '<results path with query>' <out.json>
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(process.env.ORACLE_RUNTIME_DIR + "/package.json");
const puppeteer = require("puppeteer-core");

const [target, out] = process.argv.slice(2);
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: false, args: ["--window-size=1365,900"], defaultViewport: { width: 1365, height: 900 },
});
try {
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  const frames = [];
  cdp.on("Network.webSocketFrameReceived", (e) => {
    const t = e.response.payloadData;
    if (t.includes("FETCH_DOCUMENTS_FULFILLED") || t.includes("FETCH_DOCUMENTS_REJECTED")) frames.push(t);
  });
  await page.goto("https://dallas.tx.publicsearch.us/", { waitUntil: "networkidle2" }).catch(() => {});
  try {
    await page.waitForFunction(() => Boolean(globalThis.socket), { timeout: 60000 });
  } catch {
    const text = await page.evaluate(() => document.body?.innerText ?? "");
    console.error("NO SOCKET; page text sample:", text.slice(0, 300));
    process.exit(3);
  }
  await page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, target);
  for (let i = 0; i < 60 && frames.length === 0; i++) await new Promise((r) => setTimeout(r, 1000));
  if (!frames.length) { console.error("no response"); process.exit(2); }
  const msg = JSON.parse(frames[frames.length - 1]);
  const data = msg.payload?.data ?? {};
  const meta = msg.payload?.meta ?? data.meta ?? {};
  const docs = (data.byOrder ?? []).map((id) => data.byHash[id]);
  writeFileSync(out, JSON.stringify({ type: msg.type, meta, sample: docs.slice(0, 5), n: docs.length }, null, 1));
  console.log(msg.type, "numRecords", meta.numRecords, "docs", docs.length, "statKeys", Object.keys(meta.statistics ?? {}));
} finally {
  await browser.close();
}
