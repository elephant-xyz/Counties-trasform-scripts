// One search on an OpenGov portal (Austell / Smyrna) in a fresh Chrome on this Mac. No challenge is clicked or solved:
// if Turnstile asks for interaction we record it and stop.
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const [slug, query = "Main"] = process.argv.slice(2);
const out = path.join(process.env.COBB_PROBE_DIR ?? path.resolve("portal-probe"), `opengov-${slug}-${Date.now()}`);
await mkdir(out, { recursive: true });
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true,
  args: ["--disable-blink-features=AutomationControlled", "--no-first-run"] });
const context = await browser.newContext({ userAgent: UA, locale: "en-US", timezoneId: "America/New_York", viewport: { width: 1366, height: 900 } });
await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
const page = await context.newPage();
const api = [];
page.on("response", async (r) => {
  const u = r.url();
  if (/viewpointcloud|opengov\.com\/api|\/api\//.test(u) && r.request().resourceType() !== "document") {
    let body = "";
    try { body = (await r.text()).slice(0, 300); } catch {}
    api.push({ status: r.status(), method: r.request().method(), url: u.slice(0, 160), hasTurnstileHeader: Object.keys(r.request().headers()).some((h) => /turnstile|cf-/i.test(h)), body });
  }
});
await page.goto(`https://${slug}.portal.opengov.com/search`, { waitUntil: "domcontentloaded", timeout: 45_000 });
await page.waitForTimeout(6000);
const box = page.getByPlaceholder(/Search for an address/i).first();
await box.click().catch(() => {});
await box.pressSequentially(query, { delay: 120 }).catch((e) => console.error('type failed', String(e).slice(0,150)));
await page.waitForTimeout(1500);
await page.waitForTimeout(4000); await box.press("Enter").catch(() => {});
await page.waitForTimeout(12000);
const state = await page.evaluate(() => ({
  url: location.href,
  text: document.body.innerText.replace(/\s+/g, " ").slice(0, 700),
  turnstileFrames: [...document.querySelectorAll("iframe")].map((f) => f.src).filter((s) => /turnstile|challenges\.cloudflare/.test(s)).length,
  turnstileInputs: [...document.querySelectorAll('input[name="cf-turnstile-response"]')].map((i) => (i.value ? `token(${i.value.length})` : "empty")),
}));
await page.screenshot({ path: path.join(out, "after-search.png"), fullPage: false });
const rec = { slug, query, ...state, api };
await writeFile(path.join(out, "result.json"), JSON.stringify(rec, null, 2));
console.log(JSON.stringify(rec, null, 1));
await browser.close();
