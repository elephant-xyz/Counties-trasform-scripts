#!/usr/bin/env node
/**
 * Register (or verify) the Cobb Accela Citizen Access account in the Cobb
 * permit browser, then poll until login works (email verification).
 *
 *   node accela-account.mjs [--login-only]
 *   node accela-account.mjs --reuse-tab   (re-login in the existing Accela tab)
 *
 * --reuse-tab (2026-12-01): log in again in the harvester's own aca-prod tab
 * (one tab per portal; no new tab, the tab is left open). Login only, no
 * registration. Any challenge/CAPTCHA on the page or in the login panel is
 * never touched: the user is notified and the script exits 4.
 *
 * Credentials: the two files named by COBB_ACCELA_LOGIN_FILE and
 * COBB_ACCELA_ACCOUNT_FILE (see ./accela-credentials.mjs). Values are never
 * logged or printed; only field names and states are.
 *
 * Writes <ORACLE_RUNTIME_DIR>/data/permit-browser/accela-account-status.json with the status.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { guardContextDialogs, handleOwnDialogs, ignoreDialogRaces, pickPortalTab, PORTAL_HOSTS } from "./permit-browser/common.mjs";

import {
  ensureClear,
  makeLogger,
  notifyUser,
  classifyPage,
  OutageError,
} from "./permit-challenge.mjs";
import { readAccelaCredentials } from "./accela-credentials.mjs";
import { RUNTIME_DIR } from "./oracle-runtime.mjs";

const BASE = "https://aca-prod.accela.com/COBBCO";
const STATE = path.join(RUNTIME_DIR, "data/permit-browser/accela-account-status.json");
const log = makeLogger(path.join(RUNTIME_DIR, "data/logs/permit-browser-harvest.log"));
const { sec, acct } = readAccelaCredentials();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORTAL = "accela";

function saveState(patch) {
  mkdirSync(path.dirname(STATE), { recursive: true });
  let current = {};
  try {
    current = JSON.parse(readFileSync(STATE, "utf8"));
  } catch {}
  writeFileSync(STATE, `${JSON.stringify({ ...current, ...patch, updatedAt: new Date().toISOString() }, null, 2)}\n`);
}

async function waitForUp(page) {
  for (;;) {
    try {
      const response = await page.goto(`${BASE}/Default.aspx`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await ensureClear(page, { portal: PORTAL, status: response?.status() ?? null, log });
      return;
    } catch (error) {
      if (!(error instanceof OutageError) && !/timeout|net::/i.test(error.message)) throw error;
      log("accela_waiting_for_origin", { detail: error.message.slice(0, 120) });
      saveState({ status: "waiting-for-accela-origin", lastError: error.message.slice(0, 200) });
      await sleep(5 * 60_000);
    }
  }
}

/** True when the page shows a logged-in ACA session. */
async function isLoggedIn(page) {
  return page.evaluate(() => {
    const t = document.body?.innerText ?? "";
    return /\bLog ?out\b|\bSign ?out\b|Account Management|My Records|Collections \(/i.test(t) &&
      !/\bRegister for an Account\b/.test(t.split("\n").slice(0, 15).join("\n"));
  });
}

async function tryLogin(page) {
  const response = await page.goto(`${BASE}/Login.aspx`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (REUSE_TAB) await stopOnCaptcha(page, null);
  await ensureClear(page, { portal: PORTAL, status: response?.status() ?? null, log });
  await page.waitForTimeout(3000);
  if (await isLoggedIn(page)) return { ok: true };
  // The ACA login form lives in the Angular login-panel iframe.
  const frame = page.frames().find((f) => /login-panel/i.test(f.url())) ?? page.mainFrame();
  const userField = frame.locator('input[name="username"], #username').first();
  const pass = frame.locator('input[type="password"]').first();
  try {
    await userField.waitFor({ state: "visible", timeout: 20_000 });
  } catch {
    return { ok: false, reason: "login-form-not-found" };
  }
  if (REUSE_TAB) await stopOnCaptcha(page, frame);
  await userField.fill(acct.username ?? sec.email);
  await pass.fill(acct.password ?? sec.password);
  await frame.getByRole("button", { name: /SIGN IN/i }).click();
  await page.waitForTimeout(10_000);
  if (REUSE_TAB) await stopOnCaptcha(page, page.frames().find((f) => /login-panel/i.test(f.url())) ?? null);
  await ensureClear(page, { portal: PORTAL, log });
  if (await isLoggedIn(page)) return { ok: true };
  const message = await frame
    .evaluate(() =>
      [...document.querySelectorAll("[class*=rror], [class*=message], [role=alert], .p-error")]
        .filter((e) => e.offsetParent && e.innerText.trim())
        .map((e) => e.innerText.trim().slice(0, 200))
        .join(" | "),
    )
    .catch(() => "");
  return { ok: false, reason: message || "not-logged-in" };
}

async function fillStep1(page) {
  await page.fill("#txbUserName", acct.username);
  await page.fill("#txbEmail", sec.email);
  await page.fill("#txbPassword1", (acct.password ?? sec.password));
  await page.fill("#txbPassword2", (acct.password ?? sec.password));
  await page.locator("#txbPassword2").blur();
  await page.locator("text=Step 1 of 2").click({ force: true });
  await page.locator("#div_ddlQuestion .p-dropdown-trigger").click();
  await page.waitForTimeout(600);
  await page.locator("[role=option]", { hasText: acct.security_question }).click();
  await page.fill("#txbAnswer", acct.security_answer);
  if ((await page.getAttribute("#cbDisclaimer input", "aria-checked")) !== "true") {
    await page.locator("#cbDisclaimer .p-checkbox-box").click();
  }
  await page.waitForTimeout(1500);
}

/** Describe visible form fields (labels and required flags, never values). */
async function describeFields(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("input, select, textarea")]
      .filter((e) => e.offsetParent && !["hidden", "submit", "button", "checkbox", "radio"].includes(e.type) && e.id !== "txtSearchCondition")
      .map((e) => {
        const label = (document.querySelector(`label[for="${e.id}"]`)?.innerText || e.getAttribute("aria-label") || e.name || e.id || "").replace(/\s+/g, " ").trim();
        return { id: e.id, type: e.type, label, required: e.required || e.getAttribute("aria-required") === "true" || /\*/.test(label), filled: !!e.value };
      }),
  );
}

function valueForLabel(label) {
  const [first, ...rest] = String(sec.full_name).trim().split(/\s+/);
  const l = label.toLowerCase();
  if (/first name/.test(l)) return first;
  if (/last name/.test(l)) return rest.at(-1) ?? first;
  if (/e-?mail/.test(l)) return sec.email;
  if (/phone|mobile|cell/.test(l)) return String(sec.phone).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (/^full name|^name\b/.test(l)) return sec.full_name;
  return null;
}

async function register(page) {
  const response = await page.goto(`${BASE}/CommunityView/account/new`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await ensureClear(page, { portal: PORTAL, status: response?.status() ?? null, log });
  await page.waitForSelector("#txbUserName", { timeout: 60_000 });
  await fillStep1(page);
  const cont = page.getByRole("button", { name: "CONTINUE" });
  if (await cont.isDisabled()) {
    const fields = await describeFields(page);
    return { ok: false, stage: "step1", reason: "continue-disabled", fields };
  }
  await cont.click();
  await page.waitForTimeout(6000);
  await ensureClear(page, { portal: PORTAL, log });
  const pageText = await page.evaluate(() => document.body.innerText);
  if (/already (?:been )?(?:registered|in use|exists|taken)/i.test(pageText)) {
    return { ok: false, stage: "step1", reason: "already-registered" };
  }
  // Step 2: contact details. Fill only required fields we have data for.
  const fields = await describeFields(page);
  log("accela_register_step2_fields", { fields: fields.map(({ label, required, type }) => ({ label, required, type })) });
  const unknownRequired = [];
  for (const field of fields) {
    if (!field.required || field.filled) continue;
    const value = valueForLabel(field.label);
    if (value == null) {
      unknownRequired.push(field.label);
      continue;
    }
    const target = page.locator(`[id="${field.id}"]`);
    if (field.type === "select-one") await target.selectOption({ label: value }).catch(() => unknownRequired.push(field.label));
    else await target.fill(value);
  }
  if (unknownRequired.length) {
    return { ok: false, stage: "step2", reason: "required-fields-without-data", unknownRequired };
  }
  const submit = page.getByRole("button", { name: /CONTINUE|SUBMIT|REGISTER|FINISH|CREATE/i }).first();
  await submit.click();
  await page.waitForTimeout(8000);
  await ensureClear(page, { portal: PORTAL, log });
  const after = await page.evaluate(() => document.body.innerText.slice(0, 3000));
  const ok = /verif|confirm|activation|check your e-?mail|successfully|registration (?:is )?complete/i.test(after);
  return { ok, stage: "submitted", reason: ok ? "submitted" : "no-confirmation-text" };
}

const REUSE_TAB = process.argv.includes("--reuse-tab");

class CaptchaStop extends Error {}

/** --reuse-tab: a challenge or CAPTCHA anywhere on the login page -> notify and stop (never touched). */
async function stopOnCaptcha(page, frame) {
  const state = await classifyPage(page);
  const inPanel = frame && frame !== page.mainFrame()
    ? await frame.evaluate(() => !!document.querySelector('iframe[src*="recaptcha"], iframe[src*="challenges.cloudflare"], .g-recaptcha, .cf-turnstile, [name="g-recaptcha-response"]')).catch(() => false)
    : false;
  if (state.kind !== "clear" || inPanel) {
    const what = inPanel ? "CAPTCHA in the login panel" : `${state.vendor ?? state.kind}: ${state.detail}`;
    log("accela_login_captcha_stop", { what, url: page.url() });
    saveState({ status: "login-captcha", what });
    await notifyUser(`Accela login shows a CAPTCHA/challenge (${what}); harvester re-login stopped, please log in by hand`);
    throw new CaptchaStop(what);
  }
}

/** --reuse-tab: one login attempt in the existing Accela tab; never opens or closes a tab. */
async function reuseTabLogin(ctx) {
  const page = pickPortalTab(ctx.pages(), PORTAL_HOSTS.accela).keep;
  if (!page) throw new Error("no existing aca-prod.accela.com tab to reuse");
  handleOwnDialogs(page, { portal: "accela-account", log });
  try {
    const attempt = await tryLogin(page);
    saveState({ status: attempt.ok ? "login-ok" : "login-failed", lastLoginReason: attempt.reason ?? null, via: "reuse-tab" });
    log(attempt.ok ? "accela_login_ok" : "accela_login_failed", { via: "reuse-tab", reason: attempt.reason ?? null });
    process.exitCode = attempt.ok ? 0 : 3;
  } catch (error) {
    if (error instanceof CaptchaStop) {
      process.exitCode = 4;
      return;
    }
    throw error;
  }
}

async function main() {
  const loginOnly = process.argv.includes("--login-only");
  ignoreDialogRaces(log);
  const browser = await chromium.connectOverCDP(process.env.COBB_CDP_URL ?? "http://127.0.0.1:9333");
  // Never auto-close dialogs on tabs that are not ours (other harvesters', the user's).
  const ctx = guardContextDialogs(browser.contexts()[0]);
  if (REUSE_TAB) {
    await reuseTabLogin(ctx);
    // Leave the tab open (it is the harvester's); just drop this CDP connection.
    process.exit(process.exitCode ?? 0);
  }
  const page = handleOwnDialogs(await ctx.newPage(), { portal: "accela-account", log });
  try {
    await waitForUp(page);
    let first = await tryLogin(page);
    if (first.ok) {
      saveState({ status: "login-ok", registered: true });
      log("accela_login_ok", {});
      return;
    }
    if (!loginOnly) {
      const result = await register(page);
      log("accela_register_result", { ok: result.ok, stage: result.stage, reason: result.reason, unknownRequired: result.unknownRequired ?? null });
      saveState({ status: `register-${result.reason}`, stage: result.stage, unknownRequired: result.unknownRequired ?? null });
      if (!result.ok && result.reason !== "already-registered") {
        await notifyUser(`Accela registration stopped at ${result.stage}: ${result.reason}`, { urgency: "normal" });
        process.exitCode = 2;
        return;
      }
      if (result.ok) await notifyUser("Click the Accela verification email for the Cobb permit account");
    }
    const deadline = Date.now() + 2 * 60 * 60_000;
    for (;;) {
      const attempt = await tryLogin(page);
      if (attempt.ok) {
        saveState({ status: "login-ok", registered: true });
        log("accela_login_ok", {});
        return;
      }
      saveState({ status: "waiting-for-email-verification", lastLoginReason: attempt.reason });
      log("accela_login_pending", { reason: attempt.reason });
      if (Date.now() > deadline) {
        saveState({ status: "login-timeout" });
        process.exitCode = 3;
        return;
      }
      await sleep(30_000);
    }
  } finally {
    await page.close().catch(() => {});
  }
}

main().catch((error) => {
  log("accela_account_failed", { message: error.message.split("\n")[0] });
  process.exit(1);
});
