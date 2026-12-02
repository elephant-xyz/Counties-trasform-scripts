/**
 * Cobb County GA Superior Court Clerk - Real Estate, Pioneer Landmark Web.
 * https://superiorcourtclerk.cobbcounty.gov/landmark  (-> /LandmarkWeb/)
 *
 * The app answered every client with an ASP.NET 500 over Thanksgiving; the
 * runner loads the entry page at most once an hour (entryEveryMs) until it
 * renders. A plain disclaimer "Accept" (no CAPTCHA) is clicked and logged; any
 * CAPTCHA (reCAPTCHA / Turnstile / hCaptcha) goes to the human wait instead.
 */
import { DIR, ORIGIN, saveDiscovery } from "./common.mjs";
import * as harvest from "./harvest-steps.mjs";

/** Pure classifier over a DOM snapshot (unit-tested). */
export function classifyLandmark({ url, title, body, captcha, acceptVisible }) {
  if (!/^https:\/\/superiorcourtclerk\.cobbcounty\.gov\//i.test(url)) return "offsite";
  const text = `${title ?? ""} ${body ?? ""}`;
  if (/Server Error in '\/LandmarkWeb' Application|Runtime Error|HTTP Error 50\d|Service Unavailable|Bad Gateway|502 Bad|503 Service|504 Gateway/i.test(text)) return "down";
  if (captcha) return "captcha";
  if (acceptVisible) return "plain";
  // The app is served at /LandmarkWeb/... and (since 2026-11-30) its home page also at /landmark; clerk WordPress pages: go back to the app.
  if (!/^https:\/\/[^/]+\/landmark(web)?(\/|$|[?#])/i.test(url)) return "offsite";
  return "ready";
}

export const site = {
  name: "cobb",
  dir: DIR,
  host: /^https:\/\/superiorcourtclerk\.cobbcounty\.gov\//i,
  entryUrl: `${ORIGIN}/landmark`,
  entryEveryMs: 60 * 60_000,
  humanMessage: "Cobb Landmark: a CAPTCHA appeared - please solve it in the Cobb tab",

  async gateState(page) {
    const url = page.url();
    if (!this.host.test(url)) return "offsite";
    const dom = await page.evaluate(() => {
      const vis = (e) => !!e && e.offsetParent !== null && getComputedStyle(e).visibility !== "hidden";
      const captcha = [...document.querySelectorAll("iframe")].some(
        (f) => /recaptcha|hcaptcha|challenges\.cloudflare|turnstile/i.test(f.src) && vis(f) && f.getBoundingClientRect().width > 30,
      );
      const accept = [...document.querySelectorAll("a,button,input[type=button],input[type=submit]")].find(
        (e) => vis(e) && /^\s*(i\s+)?accept\s*$/i.test(e.innerText || e.value || ""),
      );
      return { title: document.title, body: (document.body?.innerText ?? "").slice(0, 1500), captcha, acceptVisible: Boolean(accept) };
    });
    return classifyLandmark({ url, ...dom });
  },

  captureBodies(st) {
    return !st.h?.cursor; // until the index walk starts
  },

  async acceptPlain(ctx) {
    const { page, log } = ctx;
    const text = await page.evaluate(() => (document.body?.innerText ?? "").slice(0, 3000));
    saveDiscovery("00-disclaimer.txt", text);
    const btn = page.locator("a,button,input[type=button],input[type=submit]").filter({ hasText: /^\s*(i\s+)?accept\s*$/i }).first();
    if (await btn.count()) await btn.click({ timeout: 15_000 });
    else await page.locator("input[value='Accept' i]").first().click({ timeout: 15_000 });
    log("disclaimer_text_saved", { chars: text.length });
  },

  async step(ctx) {
    return harvest.step(ctx);
  },
  async summary(ctx) {
    return harvest.summary(ctx);
  },
};

