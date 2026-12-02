// Load each permit portal in a fresh Chrome context on this Mac, record what it shows (challenge or real page), screenshot.
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = path.join(process.env.COBB_PROBE_DIR ?? path.resolve("portal-probe"), new Date().toISOString().replace(/[:.]/g, "-"));
await mkdir(out, { recursive: true });
const portals = {
  accela: "https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx?module=Building&TabName=Building",
  marietta: "https://www.sagesgov.com/marietta-ga/portal/search.aspx",
  kennesaw600: "https://kennesaw.portal.iworq.net/KENNESAW/permits/600",
  kennesaw601: "https://kennesaw.portal.iworq.net/KENNESAW/permits/601",
  austell: "https://austellga.portal.opengov.com/search",
  smyrna: "https://smyrnaga.portal.opengov.com",
};
const only = process.argv.slice(2);
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--disable-blink-features=AutomationControlled", "--no-first-run", "--no-default-browser-check"],
});
for (const [name, url] of Object.entries(portals)) {
  if (only.length && !only.includes(name)) continue;
  const context = await browser.newContext({ userAgent: UA, locale: "en-US", timezoneId: "America/New_York", viewport: { width: 1366, height: 900 } });
  await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
  const page = await context.newPage();
  const statuses = [];
  page.on("response", (r) => { if (r.request().resourceType() === "document") statuses.push(`${r.status()} ${r.url().slice(0, 120)}`); });
  const t0 = Date.now();
  let err = null;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch((e) => { err = String(e).slice(0, 200); });
  await page.waitForTimeout(12_000);
  const info = await page.evaluate(() => {
    const html = document.documentElement.outerHTML;
    const frames = [...document.querySelectorAll("iframe")].map((f) => f.src).filter(Boolean).map((s) => s.slice(0, 100));
    return {
      title: document.title,
      url: location.href,
      bytes: html.length,
      text: document.body ? document.body.innerText.replace(/\s+/g, " ").slice(0, 400) : "",
      frames,
      markers: {
        turnstile: /challenges\.cloudflare\.com\/turnstile|cf-turnstile/.test(html),
        cfChallenge: /cf-chl|challenge-platform\/h\/|Just a moment/i.test(html),
        recaptcha: /recaptcha/i.test(html),
        recaptchaInvisible: /data-size="invisible"|grecaptcha\.execute/i.test(html),
        awsWaf: /awswaf|aws-waf-token|gokuProps|challenge\.js/i.test(html),
        accessDenied: /access denied|forbidden|request blocked|you have been blocked/i.test(document.body?.innerText || ""),
        searchForm: !!document.querySelector("form input[type=text], form input:not([type]), input[type=search]"),
      },
    };
  }).catch((e) => ({ evalError: String(e).slice(0, 200) }));
  await page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {});
  const rec = { name, requested: url, err, documentResponses: statuses, ms: Date.now() - t0, ...info };
  await writeFile(path.join(out, `${name}.json`), JSON.stringify(rec, null, 2));
  console.log(JSON.stringify(rec));
  await context.close();
}
await browser.close();
console.log(JSON.stringify({ out }));
