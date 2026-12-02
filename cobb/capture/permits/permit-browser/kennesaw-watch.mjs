#!/usr/bin/env node
/**
 * Passive watcher for the Kennesaw iWorQ tab (/KENNESAW/permits/601) in the
 * Cobb permit browser. It never searches: the invisible reCAPTCHA rejects
 * automated clicks, so the user may click Search once by hand. When the tab
 * shows result rows, the watcher records what the portal returned (headers,
 * sample rows, pager, whether paging links carry the reCAPTCHA token) to
 * runtime/data/permit-browser/kennesaw/manual-search.json and the harvest
 * log, then exits. Run as: systemd-run --user --unit cobb-kennesaw-watch ...
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

import { makeLogger } from "../permit-challenge.mjs";
import { RUNTIME_DIR } from "./snapshot.mjs";
import { guardContextDialogs, handleOwnDialogs, ignoreDialogRaces } from "./common.mjs";

const OUT = path.join(RUNTIME_DIR, "data/permit-browser/kennesaw/manual-search.json");
const log = makeLogger(path.join(RUNTIME_DIR, "data/logs/permit-browser-harvest.log"));
const URL_601 = "https://kennesaw.portal.iworq.net/KENNESAW/permits/601";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  ignoreDialogRaces(log);
  const browser = await chromium.connectOverCDP(process.env.COBB_CDP_URL ?? "http://127.0.0.1:9333");
  // Never auto-close dialogs on tabs that are not ours (other harvesters', the user's).
  const ctx = guardContextDialogs(browser.contexts()[0]);
  let page = ctx.pages().find((p) => /portal\.iworq\.net\/KENNESAW\/permits\/601/.test(p.url()));
  if (!page) {
    page = ctx.pages().find((p) => /iworq\.net/.test(p.url())) ?? (await ctx.newPage());
    await page.goto(URL_601, { waitUntil: "domcontentloaded", timeout: 90_000 });
  }
  handleOwnDialogs(page, { portal: "kennesaw", log });
  log("kennesaw_watch_start", { url: page.url() });
  for (;;) {
    await sleep(5000);
    if (page.isClosed()) {
      page = ctx.pages().find((p) => /iworq\.net/.test(p.url()));
      if (!page) {
        log("kennesaw_watch_tab_gone", {});
        process.exit(0);
      }
      handleOwnDialogs(page, { portal: "kennesaw", log });
    }
    const r = await page
      .evaluate(() => {
        const redact = (s) => String(s ?? "").replace(/g-recaptcha-response=[^&]+/, "g-recaptcha-response=<token>");
        return {
          url: redact(location.href),
          rows: document.querySelectorAll("table tbody tr").length,
          header: [...document.querySelectorAll("table thead th")].map((t) => t.innerText.trim()),
          sample: [...document.querySelectorAll("table tbody tr")].slice(0, 10).map((tr) => tr.innerText.replace(/\s+/g, " ").slice(0, 300)),
          pager: [...document.querySelectorAll(".pagination a, .pagination li")].map((a) => a.innerText.trim()).slice(-8),
          pageLinks: [...document.querySelectorAll(".pagination a")].slice(0, 4).map((a) => redact(a.getAttribute("href")).slice(0, 300)),
          pageLinksCarryToken: [...document.querySelectorAll(".pagination a")].some((a) => /g-recaptcha-response=/.test(a.getAttribute("href") ?? "")),
          info: (document.body.innerText.match(/Showing[^\n]*/i) || [""])[0],
        };
      })
      .catch(() => null);
    if (r && r.rows > 0) {
      mkdirSync(path.dirname(OUT), { recursive: true });
      writeFileSync(OUT, `${JSON.stringify({ at: new Date().toISOString(), ...r }, null, 2)}\n`);
      log("kennesaw_manual_search_captured", { rows: r.rows, header: r.header, pager: r.pager, pageLinksCarryToken: r.pageLinksCarryToken, info: r.info });
      process.exit(0);
    }
  }
}

main().catch((error) => {
  log("kennesaw_watch_failed", { message: error.message.split("\n")[0] });
  process.exit(1);
});
