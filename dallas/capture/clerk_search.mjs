// Run many in-app searches on dallas.tx.publicsearch.us in one real-Chrome session and
// append each raw result (query key, numRecords, docs) as one JSONL line. Resumable:
// keys already present in the output are skipped. Stops (exit 3) on a human check.
// Usage: node clerk_search.mjs <queries.jsonl {key, path}> <out.jsonl> [delayMs]
import { createRequire } from "node:module";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
const require = createRequire(process.env.ORACLE_RUNTIME_DIR + "/package.json");
const puppeteer = require("puppeteer-core");

const [qfile, out, delayArg] = process.argv.slice(2);
const delay = Number(delayArg ?? 1500);
const done = new Set(existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).key) : []);
const queries = readFileSync(qfile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((q) => !done.has(q.key));
console.log(`todo ${queries.length}, done ${done.size}`);
const CHALLENGE = /Verify you are human|Performing security verification|needs to review the security of your connection/i;

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: false, args: ["--window-size=1365,900"], defaultViewport: { width: 1365, height: 900 },
});
let page, cdp;
const sent = new Map(); // correlationId -> query
let waiter = null;
let current = 0;
async function open() {
  if (page) await page.close().catch(() => {});
  page = await browser.newPage();
  cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  cdp.on("Network.webSocketFrameSent", (e) => {
    try { const m = JSON.parse(e.response.payloadData); if (m.type?.startsWith("@kofile/FETCH_DOCUMENTS/")) sent.set(m.correlationId, { __seq: current }); } catch {}
  });
  cdp.on("Network.webSocketFrameReceived", (e) => {
    const t = e.response.payloadData;
    if (!waiter || !(t.includes("FETCH_DOCUMENTS_FULFILLED") || t.includes("FETCH_DOCUMENTS_REJECTED"))) return;
    waiter(t);
  });
  await page.goto("https://dallas.tx.publicsearch.us/", { waitUntil: "networkidle2" }).catch(() => {});
  try { await page.waitForFunction(() => Boolean(globalThis.socket), { timeout: 60000 }); }
  catch {
    const text = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    if (CHALLENGE.test(text)) { console.error("HUMAN CHECK — stopping"); await browser.close(); process.exit(3); }
    throw new Error("socket not ready");
  }
}
let seq = 0;
async function run(q) {
  const mark = ++seq;
  const res = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiter = null; reject(new Error("timeout")); }, 45000);
    waiter = (t) => {
      const m = JSON.parse(t);
      // Accept only a response to a request sent after this query's navigation.
      if ((sent.get(m.correlationId)?.__seq ?? 0) !== mark) return;
      clearTimeout(timer); waiter = null; resolve(m);
    };
  });
  current = mark;
  await page.evaluate((p) => { history.pushState({}, "", p); dispatchEvent(new PopStateEvent("popstate")); }, q.path);
  return res;
}
await open();
let n = 0, fails = 0;
for (const q of queries) {
  let m;
  for (let attempt = 0; attempt < 3 && !m; attempt++) {
    try { m = await run(q); }
    catch (e) {
      const text = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
      if (CHALLENGE.test(text)) { console.error("HUMAN CHECK — stopping"); await browser.close(); process.exit(3); }
      await open();
    }
  }
  if (!m) { fails++; console.error("failed", q.key); continue; }
  const data = m.payload?.data ?? {}; const meta = m.payload?.meta ?? data.meta ?? {};
  const docs = (data.byOrder ?? []).map((id) => data.byHash[id]).map((d) => ({
    docId: d.docId, instrumentNumber: d.instrumentNumber, docTypeCode: d.docTypeCode, docType: d.docType,
    recordedDate: d.recordedDate, instrumentDate: d.instrumentDate, grantor: d.grantor, grantee: d.grantee,
    legals: (d.legals ?? []).filter((l) => l.description).map((l) => ({ sub: l.developmentName, lot: l.lot, block: l.block, desc: l.description, town: l.township })),
  }));
  appendFileSync(out, JSON.stringify({ key: q.key, path: q.path, type: m.type, numRecords: meta.numRecords ?? null, docs, at: new Date().toISOString() }) + "\n");
  if (++n % 25 === 0) console.log(`${n}/${queries.length}`);
  await new Promise((r) => setTimeout(r, delay));
}
console.log(`done ${n}, failed ${fails}`);
await browser.close();
