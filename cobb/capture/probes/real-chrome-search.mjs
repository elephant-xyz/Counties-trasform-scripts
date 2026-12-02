// One real search per permit portal in a VISIBLE Google Chrome on a US desktop (a Mac), with its own persistent profile.
// No challenge is clicked or solved by automation: if a portal asks for a human, we record it and move on.
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const only = process.argv.slice(2);
const root = process.env.COBB_PROBE_DIR ?? path.resolve("portal-probe");
const out = path.join(root, `real-${new Date().toISOString().replace(/[:.]/g, "-")}`);
await mkdir(out, { recursive: true });
const profileDir = process.env.COBB_BROWSER_PROFILE_DIR;
if (!profileDir) throw new Error("set COBB_BROWSER_PROFILE_DIR to a dedicated Chrome profile folder");
const ctx = await chromium.launchPersistentContext(profileDir, {
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: false,
  viewport: { width: 1280, height: 860 },
  locale: "en-US",
  timezoneId: "America/New_York",
  args: ["--disable-blink-features=AutomationControlled", "--no-first-run", "--no-default-browser-check"],
  ignoreDefaultArgs: ["--enable-automation"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const results = [];
const apiHits = [];
page.on("response", (r) => {
  const u = r.url();
  if (/viewpointcloud\.com\/v2\/[^/]+\/(search|records|locations)|\/search\?|iworq\.net\/.*permits.*(search|\?)/i.test(u)) apiHits.push(`${r.status()} ${u.slice(0, 140)}`);
});
const shot = (n) => page.screenshot({ path: path.join(out, `${n}.png`) }).catch(() => {});
const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, " ")).catch(() => "");
const turnstileState = () => page.evaluate(() => ({
  frames: [...document.querySelectorAll("iframe")].filter((f) => /challenges\.cloudflare/.test(f.src)).length,
  tokens: [...document.querySelectorAll('input[name="cf-turnstile-response"]')].map((i) => (i.value ? "token" : "empty")),
})).catch(() => ({}));

async function opengov(slug) {
  apiHits.length = 0;
  await page.goto(`https://${slug}.portal.opengov.com/search`, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForTimeout(5000);
  const box = page.getByPlaceholder(/Search for an address/i).first();
  await box.click();
  await box.pressSequentially("Main", { delay: 150 });
  await page.waitForTimeout(15_000);
  const t = await text();
  const ts = await turnstileState();
  await shot(slug);
  const searching = /Searching\.\.\./.test(t);
  return { portal: slug, outcome: searching ? "stuck-searching" : "results-or-other", turnstile: ts, apiHits: [...apiHits], text: t.slice(0, 500) };
}

async function kennesaw601() {
  apiHits.length = 0;
  await page.goto("https://kennesaw.portal.iworq.net/KENNESAW/permits/601", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForTimeout(4000);
  const selects = page.locator("select");
  const n = await selects.count();
  let picked = null;
  for (let i = 0; i < n; i += 1) {
    const opts = await selects.nth(i).locator("option").allTextContents();
    const hit = opts.find((o) => /address/i.test(o));
    if (hit) { await selects.nth(i).selectOption({ label: hit.trim() }).catch(() => {}); picked = hit.trim(); break; }
  }
  const input = page.locator('input[type="text"], input:not([type])').first();
  await input.click().catch(() => {});
  await input.pressSequentially("Chastain", { delay: 120 }).catch(() => {});
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: /^search$/i }).first().click().catch(async () => { await input.press("Enter").catch(() => {}); });
  await page.waitForTimeout(12_000);
  const t = await text();
  const rows = await page.locator("table tbody tr").count().catch(() => -1);
  await shot("kennesaw601");
  const challenge = /recaptcha|robot|verify/i.test(await page.evaluate(() => [...document.querySelectorAll("iframe")].map((f) => f.src).join(" ")).catch(() => ""));
  return { portal: "kennesaw601", searchBy: picked, outcome: rows > 0 ? `rows=${rows}` : "no-rows", visibleChallengeFrame: challenge, url: page.url(), text: t.slice(0, 600) };
}

async function marietta() {
  await page.goto("https://www.sagesgov.com/marietta-ga/portal/search.aspx", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForTimeout(6000);
  const hasBox = await page.locator('iframe[src*="recaptcha/api2/anchor"]').count();
  await shot("marietta");
  return { portal: "marietta", outcome: hasBox ? "checkbox-needs-human (not clicked)" : "no-checkbox-seen", text: (await text()).slice(0, 300) };
}

async function accela() {
  await page.goto("https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx?module=Building&TabName=Building", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForTimeout(6000);
  await shot("accela");
  const t = await text();
  return { portal: "accela", outcome: /requires registration and\/or login/i.test(t) ? "login-required (no credentials on this Mac)" : "search-form-visible", url: page.url() };
}

const plan = { kennesaw601, austellga: () => opengov("austellga"), smyrnaga: () => opengov("smyrnaga"), marietta, accela };
for (const [name, fn] of Object.entries(plan)) {
  if (only.length && !only.includes(name)) continue;
  const r = await fn().catch((e) => ({ portal: name, outcome: "error", error: String(e).slice(0, 300) }));
  results.push(r);
  console.log(JSON.stringify(r));
}
await writeFile(path.join(out, "results.json"), JSON.stringify(results, null, 2));
await ctx.close();
console.log(JSON.stringify({ out }));
