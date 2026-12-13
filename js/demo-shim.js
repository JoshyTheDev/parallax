'use strict';
// Public demonstration shim (demo/CONTRACT.md section 2). Loaded before every application script.
// Maps the production API and evidence routes onto the static, sanitised files under data/, answers
// non-GET requests with 403, and refuses requests to any other origin. Nothing here simulates a result:
// every value comes from a recorded file. Only the replay playback clock is a demonstration device.
(() => {
  const SCRIPT = document.currentScript;
  const BASE = new URL('../', SCRIPT && SCRIPT.src ? SCRIPT.src : location.href);
  const READ_ONLY = 'Read-only public demonstration.';
  const ABSENT = 'Not in the public demonstration.';
  // Production routes that are not published. Named without their prefix so the published text carries no route.
  const UNPUBLISHED = new Set(['network', 'surveys', 'export', 'validation', 'coverage', 'search']);
  const UNPUBLISHED_RESEARCH = new Set(['ades', 'commissioning', 'evidence', 'investigate', 'historical']);
  // The public snapshot includes five selected replay GIFs. Other records retain their measurements.
  const replayImages = new Set([
    'data/evidence/9f9ba9b4cec3fece869a/track-3.gif',
    'data/evidence/b8845407008f5914c0ba/track-1.gif',
    'data/evidence/bb10076050d9c4d761c8/track-4.gif',
    'data/evidence/e107f0adcfeb3d75aa99/track-2.gif',
    'data/evidence/e81c99f67a5e2a9b24f7/track-2.gif',
  ]);
  const nativeFetch = window.fetch.bind(window);

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const absent = () => json({ detail: ABSENT }, 404);

  // Relative path inside the site for a same-origin URL, or null for another origin.
  function sitePath(input) {
    let u;
    try { u = new URL(typeof input === 'string' ? input : input.url, location.href); } catch { return null; }
    if (u.origin !== location.origin) return null;
    let p = u.pathname;
    if (p.startsWith(BASE.pathname)) p = p.slice(BASE.pathname.length); else p = p.replace(/^\/+/, '');
    return { p: decodeURIComponent(p), q: u.searchParams };
  }
  // The data file behind a production route, or null when the route is not a production route.
  function dataFile(p) {
    if (p.startsWith('evidence/')) return 'data/' + p;
    if (!p.startsWith('api/')) return null;
    const parts = p.split('/');
    const r = /^api\/groups\/([^/]+)\/render\/(\d+)\.png$/.exec(p);
    if (r) return `data/img/render/${r[1]}-${r[2]}.png`;
    if (/\.(png|gif|jpg|webp|json)$/.test(p)) return 'data/' + p;
    return 'data/' + p + '.json';
  }
  function isUnpublished(p) {
    const parts = p.split('/');
    if (parts[0] !== 'api') return false;
    if (UNPUBLISHED.has(parts[1])) return true;
    return parts[1] === 'research' && UNPUBLISHED_RESEARCH.has(parts[2]);
  }
  // Map a production URL (as used in an <img src> or <a href>) to its relative data URL. Other URLs pass through.
  function mapUrl(url) {
    if (url == null || url === '') return url;
    const s = sitePath(String(url));
    if (!s) return url;
    if (isUnpublished(s.p)) return null;
    const f = dataFile(s.p);
    if (f?.startsWith('data/evidence/') && f.endsWith('.gif') && !replayImages.has(f)) return null;
    return f ? new URL(f, BASE).href.slice(BASE.href.length) : url;
  }

  const cache = new Map();
  async function loadJSON(file) {
    if (!cache.has(file)) {
      cache.set(file, nativeFetch(new URL(file, BASE).href, { cache: 'force-cache' }).then(async r => {
        if (!r.ok) { cache.delete(file); return null; }
        try { return await r.json(); } catch { cache.delete(file); return null; }
      }, () => { cache.delete(file); return null; }));
    }
    return cache.get(file);
  }

  /* ── recorded replay (CONTRACT section 4) ── */
  const replay = {
    data: null, promise: null,
    load() {
      if (!this.promise) this.promise = loadJSON('data/api/replay/events.json').then(d => {
        if (d && Array.isArray(d.events)) d.events.sort((a, b) => a.t - b.t);
        this.data = d; return d;
      });
      return this.promise;
    },
    // Index of the last event with t <= time, or -1 when none (the state is then `initial`).
    indexAt(time) {
      const E = this.data?.events || [];
      let lo = 0, hi = E.length - 1, ans = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (E[mid].t <= time) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
      return ans;
    },
    statsAt(time) {
      const d = this.data; if (!d) return null;
      const i = this.indexAt(time);
      return i < 0 ? (d.initial || {}) : (d.events[i].stats || {});
    },
    // Snapshot time for computed /api/live responses outside the Live page: the end of the recorded window.
    clock: null,
    now() { return this.clock ?? this.data?.window?.end_epoch ?? Date.now() / 1000; },
  };

  // /api/live... computed in the browser from the recorded replay. Shapes are a reduced form of parallax/live.py.
  async function liveRoute(p) {
    const d = await replay.load();
    if (!d) return absent();
    const t = replay.now(), i = replay.indexAt(t), s = replay.statsAt(t);
    const events = d.events.slice(Math.max(0, i - 34), i + 1).reverse().map(e => ({ at: e.t, title: e.title, detail: e.detail || '', href: null, kind: e.kind, ref: e.ref || null }));
    if (p === 'api/live') return json({ at: t, recorded: true, worker: { mode: 'Recorded', stage: 'Recorded replay', alive: false }, events, jobs: {}, queue: [], tasks: [], cycle: null, nextCycle: null, success: null });
    if (p === 'api/live/science') return json({ at: t, recorded: true, totals: s, events: [], evidence: [], hours: [], regions: [], upcoming: [] });
    if (p === 'api/live/research') {
      const runs = d.events.slice(0, i + 1).filter(e => e.kind === 'scheduler').slice(-24).reverse();
      return json({ at: t, recorded: true, runs: runs.map(e => ({ at: e.t, title: e.title, detail: e.detail || '' })) });
    }
    return absent();
  }

  async function tracklets(q) {
    const all = await loadJSON('data/api/tracklets.json');
    if (!Array.isArray(all)) return absent();
    const text = (q.get('q') || '').toLowerCase(), cls = q.get('classification') || '';
    if (!text && !cls) return json(all);
    return json(all.filter(t => (!cls || t.classification === cls) && (!text || JSON.stringify(t).toLowerCase().includes(text))));
  }

  window.fetch = async function demoFetch(input, init = {}) {
    const method = String(init.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
    const s = sitePath(input);
    if (!s) return Promise.reject(new TypeError('Requests to other origins are disabled in the public demonstration.'));
    const route = s.p.startsWith('api/') || s.p.startsWith('evidence/');
    if (method !== 'GET' && method !== 'HEAD') return json({ detail: READ_ONLY }, 403);
    if (!route) return nativeFetch(input, init);
    if (isUnpublished(s.p)) return absent();
    if (s.p === 'api/live' || s.p.startsWith('api/live/')) return liveRoute(s.p.replace(/\/+$/, ''));
    if (s.p === 'api/tracklets') return tracklets(s.q);
    const file = dataFile(s.p);
    if (!file) return absent();
    let r;
    try { r = await nativeFetch(new URL(file, BASE).href, { signal: init.signal, cache: 'no-cache' }); }
    catch (e) { if (e?.name === 'AbortError') throw e; return absent(); }
    if (!r.ok) return absent();
    // GitHub Pages answers some missing paths with an HTML page; treat a non-JSON answer to a JSON route as absent.
    if (file.endsWith('.json') && !/json/.test(r.headers.get('Content-Type') || '')) return absent();
    return r;
  };

  window.ParallaxDemo = { BASE, mapUrl, loadJSON, replay, READ_ONLY, ABSENT };

  // Keep fixed drawers below the demonstration banner, whatever its wrapped height.
  const syncBanner = () => {
    const b = document.querySelector('.demo-banner');
    document.documentElement.style.setProperty('--demo-bh', `${b ? Math.ceil(b.getBoundingClientRect().height) : 0}px`);
  };
  const wire = () => {
    syncBanner();
    const b = document.querySelector('.demo-banner');
    if (b && 'ResizeObserver' in window) new ResizeObserver(syncBanner).observe(b);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();
})();
