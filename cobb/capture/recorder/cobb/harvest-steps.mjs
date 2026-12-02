/** Cobb work steps: save the app's landing page once, then the generic phases over Landmark. */
import { Phases } from "../wc-lib/phases.mjs";
import { makeApi } from "./landmark.mjs";
import { DIR, saveDiscovery } from "./common.mjs";

const api = makeApi();
const phases = new Phases({ api, dir: DIR });

export async function step(ctx) {
  if (!ctx.st.landingSaved) {
    saveDiscovery("01-app-landing.html", await ctx.page.content());
    ctx.st.landingSaved = true;
    ctx.log("discover_landing", { url: ctx.page.url() });
    ctx.save();
    return {};
  }
  return phases.step(ctx);
}

export async function summary(ctx) {
  return { needsDev: ctx.st.needsDev ?? null, downChecks: (ctx.st.downChecks ?? []).slice(-5), ...phases.summary(ctx) };
}
