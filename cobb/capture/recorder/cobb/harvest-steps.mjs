/** Cobb work steps: save the app's landing page once, then the generic phases over Landmark. */
import { Phases } from "../wc-lib/phases.mjs";
import { IMAGE_CONFIG, ImagesUnavailable, makeApi, readImageConfig } from "./landmark.mjs";
import { saveDiscovery } from "./common.mjs";
import { NeedsDev, SessionExpired } from "../wc-lib/runner.mjs";
import { nowIso, writeJsonAtomic } from "../wc-lib/core.mjs";

const DIR = new URL(".", import.meta.url).pathname;
const api = makeApi();

/**
 * Images are optional (only if free): a viewer that needs a login/purchase, shows a CAPTCHA, or answers
 * in a shape the code does not know stops IMAGES only (h.images.stopped + desktop notification); the
 * index walk keeps going. Remove h.images.stopped from state.json (unit stopped) to retry images.
 */
class ImagesStopped extends Error {}
const fetchImages = api.fetchImages;
async function stopImages(ctx, row, e) {
  const kind = e instanceof ImagesUnavailable ? "unavailable" : "needs_dev";
  const h = ctx.st.h;
  h.images.stopped = `${kind}: ${String(e.message).slice(0, 240)} at ${nowIso()}`;
  ctx.log("images_stopped", { kind, key: row.key, reason: String(e.message).slice(0, 300) });
  ctx.save();
  await ctx.notify(`cobb recorder: images stopped (${kind}) - ${String(e.message).slice(0, 160)}; index continues`);
  throw new ImagesStopped(e.message);
}
api.fetchImages = async (ctx, row) => {
  try {
    return await fetchImages(ctx, row);
  } catch (e) {
    if (!(e instanceof ImagesUnavailable || e instanceof NeedsDev)) throw e;
    return stopImages(ctx, row, e);
  }
};
// The batched path (image-config.json page concurrency, 2026-12-02) stops images the same way, and also
// sets page concurrency to 1 so a later retry starts from the bottom of the ramp.
const fetchImagesBatch = api.fetchImagesBatch;
api.fetchImagesBatch = async (ctx, rows) => {
  try {
    return await fetchImagesBatch(ctx, rows);
  } catch (e) {
    if (!(e instanceof ImagesUnavailable || e instanceof NeedsDev)) throw e;
    const cfg = readImageConfig();
    if (Number(cfg.concurrency) > 1) {
      const stepDown = { at: nowIso(), from: Number(cfg.concurrency), to: 1, kinds: [e instanceof ImagesUnavailable ? "unavailable" : "needs_dev"] };
      writeJsonAtomic(IMAGE_CONFIG, { ...cfg, concurrency: 1, lastStepDown: stepDown });
      ctx.log("ramp_stop", stepDown);
    }
    return stopImages(ctx, rows[0], e);
  }
};
const phases = new Phases({ api, dir: DIR });

export async function step(ctx) {
  if (!ctx.st.landingSaved) {
    saveDiscovery("01-app-landing.html", await ctx.page.content());
    ctx.st.landingSaved = true;
    ctx.log("discover_landing", { url: ctx.page.url() });
    ctx.save();
    return {};
  }
  // Landmark wants its disclaimer accepted once per ASP.NET session before any search
  // (plain modal, no CAPTCHA: Accept -> POST /Search/SetDisclaimer -> the UI navigates to
  // /LandmarkWeb/search/index). Open the modal here; the runner's "plain" gate clicks Accept.
  const url = ctx.page.url();
  if (!/\/LandmarkWeb\/search\//i.test(url)) {
    await ctx.pacer.wait(); // LaunchDisclaimer POSTs SetDisclaimer itself if this session already accepted
    const opened = await ctx.page.evaluate(() => {
      if (typeof LaunchDisclaimer !== "function" || !document.querySelector("#disclaimer")) return false;
      LaunchDisclaimer("searchCriteriaDocuments");
      return true;
    });
    if (!opened) throw new SessionExpired(`not on the Landmark home or search page (${url.slice(0, 120)})`);
    ctx.log("disclaimer_opened", { url: url.slice(0, 160) });
    return { idleMs: 4000 };
  }
  try {
    return await phases.step(ctx);
  } catch (e) {
    if (e instanceof ImagesStopped) return {};
    throw e;
  }
}

export async function summary(ctx) {
  return { needsDev: ctx.st.needsDev ?? null, downChecks: (ctx.st.downChecks ?? []).slice(-5), ...phases.summary(ctx) };
}
