// node --test capture/permits/permit-browser/tabs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { PORTAL_HOSTS, pickPortalTab } from "../../capture/permits/permit-browser/common.mjs";

const page = (url) => ({ url: () => url });

test("reuses the first tab on the portal host and flags the rest as duplicates", () => {
  const user = page("https://example.com/");
  const kennesaw = page("https://kennesaw.portal.iworq.net/KENNESAW/permits/601");
  const m1 = page("https://www.sagesgov.com/marietta-ga/portal/search.aspx");
  const m2 = page("https://www.sagesgov.com/marietta-ga/Portal/Search.aspx?ErrorCode=CRIT");
  const accela = page("https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?Module=Building");
  const pages = [user, m1, kennesaw, m2, accela];

  const m = pickPortalTab(pages, PORTAL_HOSTS.marietta);
  assert.equal(m.keep, m1);
  assert.deepEqual(m.duplicates, [m2]);

  const a = pickPortalTab(pages, PORTAL_HOSTS.accela);
  assert.equal(a.keep, accela);
  assert.deepEqual(a.duplicates, []);
});

test("never matches other hosts and opens nothing itself", () => {
  const pages = [page("about:blank"), page("https://kennesaw.portal.iworq.net/"), page("https://www.google.com/?q=aca-prod.accela.com/")];
  for (const host of Object.values(PORTAL_HOSTS)) {
    assert.deepEqual(pickPortalTab(pages, host), { keep: null, duplicates: [] });
  }
});
