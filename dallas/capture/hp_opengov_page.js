// Highland Park OpenGov location sweep: paste/inject into a highlandparktx.portal.opengov.com tab in the
// user's Chrome (signed in or not). Walks /locations/<id> with the app's own router (no reloads), reads the
// location + record models the page loaded, keeps them in window.__hp. A COPY button copies every
// not-yet-exported id as one bundle for scripts/hp_opengov_capture.py import-bundle.
// Start: __hpRun(from, to[, pauseMs]) (fire and forget); progress: __hpStatus(); stop: __hp.stop = true.
(() => {
  const c = Ember.Namespace.NAMESPACES.find((n) => n.__container__).__container__;
  const store = c.lookup('service:store');
  const router = c.lookup('service:router');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (m) => {
    const o = { id: m.id };
    m.eachAttribute((a) => {
      let v = m.get(a);
      if (v === null || v === undefined || v === '' || /UserID$/.test(a)) return;
      if (v instanceof Date) v = v.toISOString();
      else if (typeof v === 'object') v = JSON.parse(JSON.stringify(v));
      o[a] = v;
    });
    return o;
  };
  const sha256 = async (s) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
      .map((b) => b.toString(16).padStart(2, '0')).join('');
  const base = location.origin;
  window.__hp = window.__hp || { data: {}, exported: {}, stop: false, running: false, last: null, errors: 0 };

  // Success/failure comes from the transition itself, never from router.currentURL: after a 404 the
  // URL stays /errors/not-found while the next transition is still loading, so URL polling marked
  // real ids as 404. A rejected transition is a failed id; a resolved one is a real location once a
  // routeDidChange for it has fired and the store holds the model.
  let changes = 0;
  router.on('routeDidChange', () => { changes++; });

  async function one(id) {
    const url = `${base}/locations/${id}`;
    const before = changes;
    let state = 'timeout';
    try {
      await router.transitionTo('location', String(id));
      for (let i = 0; i < 60; i++) {
        if (changes > before && router.currentRouteName === 'location' && store.peekRecord('location', String(id))) {
          state = 'ok'; break;
        }
        await sleep(150);
      }
    } catch (e) {
      const st = e && (e.status || (e.errors && e.errors[0] && e.errors[0].status));
      state = String(st) === '403' ? 'forbidden' : String(st) === '404' ? 'not-found' : 'error';
    }
    if (state !== 'ok') return { url, status: state, fetched_at: new Date().toISOString() };
    // let the records table settle (same row count twice in a row)
    let rows = -1;
    for (let i = 0; i < 20; i++) {
      await sleep(200);
      const n = document.querySelectorAll('table tbody tr').length;
      if (n === rows) break;
      rows = n;
    }
    const loc = store.peekRecord('location', String(id));
    const recs = store.peekAll('record').filter((r) => String(r.get('locationID')) === String(id));
    const text = JSON.stringify({ location: pick(loc), records: recs.map(pick), fetched_at: new Date().toISOString() });
    return { url, status: 'ok', text, sha: await sha256(text), len: text.length, rows };
  }

  window.__hpRun = async (from, to, pause = 300) => {
    if (__hp.running) return 'already running';
    __hp.running = true; __hp.stop = false;
    try {
      for (let id = from; id <= to && !__hp.stop; id++) {
        if (__hp.data[id]) continue;
        try { __hp.data[id] = await one(id); } catch (e) { __hp.errors++; __hp.data[id] = { url: `${base}/locations/${id}`, status: 'script-error' }; }
        __hp.last = id;
        await sleep(pause);
      }
    } finally { __hp.running = false; }
    return 'done';
  };

  window.__hpStatus = () => {
    const v = Object.values(__hp.data);
    const by = {};
    v.forEach((d) => { by[d.status] = (by[d.status] || 0) + 1; });
    return JSON.stringify({ running: __hp.running, last: __hp.last, total: v.length, by,
      pending_export: Object.keys(__hp.data).filter((k) => !__hp.exported[k]).length, errors: __hp.errors });
  };

  window.__hpBundle = () => {
    const out = {};
    Object.keys(__hp.data).filter((k) => !__hp.exported[k]).forEach((k) => { out[k] = __hp.data[k]; });
    return out;
  };

  if (!document.getElementById('hp-copy')) {
    const b = document.createElement('button');
    b.id = 'hp-copy';
    b.textContent = 'COPY HP BUNDLE';
    Object.assign(b.style, { position: 'fixed', bottom: '12px', right: '12px', zIndex: 99999, padding: '10px 14px',
      background: '#c00', color: '#fff', fontWeight: 'bold', border: 0, borderRadius: '6px' });
    b.onclick = async () => {
      const out = __hpBundle();
      const s = JSON.stringify(out);
      await navigator.clipboard.writeText(s);
      Object.keys(out).forEach((k) => { __hp.exported[k] = true; });
      b.textContent = `COPIED ${Object.keys(out).length} ids / ${s.length} chars`;
      window.__hpLastCopy = { ids: Object.keys(out).length, chars: s.length };
    };
    document.body.appendChild(b);
  }
  return 'hp harvester ready';
})();
