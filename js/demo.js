// Public demonstration pages (demo/overlay): Overview, Historical precoveries, Unidentified candidates and Orbits,
// plus hash routing to the production Science panel and Research drawer. Display only: every figure comes from a
// recorded file under data/, and the wording of categories and limitations comes from data/api/guide.json.
// Labels are never upgraded and categories are never merged. The confirmed-discovery count is always 0.
import { get } from './api.js';
import * as F from './fmt.js';
import { OrbitView, Inspector, Explorer, jd2iso, iso2jd, fmtExt } from './art.js';

const { esc, DASH } = F;
const D = () => window.ParallaxDemo;
const n = (v, d = 0) => F.fin(v) ? v.toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d }) : DASH;
const sci = e => F.fin(e) ? (e < 1e-3 ? e.toExponential(1) : e.toFixed(3)) : DASH;
const human = v => esc(String(v ?? DASH).replace(/_/g, ' '));
const kv = rows => `<dl class="rs-kv">${rows.filter(r => r[1] != null && r[1] !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
const isTrk = id => /^[0-9a-f]{12,}-\d+$/.test(String(id || ''));
const trk = id => `<a href="#t=${encodeURIComponent(id)}" class="mono" data-trk="${esc(id)}">${esc(id)}</a>`;
const VERDICT = { image_confirmed: 'ok', static_source: 'err', not_detected: 'err', inconclusive: 'warn', unavailable: 'warn' };
const verdict = v => v ? `<span class="nw-s ${VERDICT[v] || ''}">${human(v)}</span>` : '<span class="dim">not attempted</span>';
const sect = (title, right, body, id = '') => `<section class="nw-sec dp-sec"${id ? ` id="${id}"` : ''}><h4 class="rs-h">${esc(title)}${right ? `<span class="nw-hr mono">${right}</span>` : ''}</h4>${body}</section>`;
const is764 = t => /^764647\b/.test(String(t || ''));
const PAGES = { home: 'Research', overview: 'Research overview', results: 'Results', inspect: 'Observation inspector', precovery: 'Historical precoveries', candidates: 'Unidentified candidates', orbits: 'Orbits' };

export class Demo {
  constructor({ science, research, onTracklet, onGroup }) {
    this.science = science; this.research = research; this.onTracklet = onTracklet; this.onGroup = onGroup;
    this.pages = {}; this.cur = null;
    this.bootHash = location.hash;
    document.body.insertAdjacentHTML('beforeend', Object.entries(PAGES).map(([k, title]) => `
<aside class="nw sc demo-pg" id="pg-${k}" hidden aria-label="${esc(title)}">
  <div class="ph"><span class="ph-l">${esc(title)}</span><span class="ph-c mono">recorded data · 12 December 2026</span>
    <span class="ph-r"><button class="ib" type="button" data-pg-close title="Close (Esc)" aria-label="Close ${esc(title)}">×</button></span></div>
  <div class="loadline"></div><div class="nw-body dp-body"></div></aside>`).join(''));
    for (const k of Object.keys(PAGES)) {
      const el = document.getElementById(`pg-${k}`);
      this.pages[k] = el;
      el.querySelector('[data-pg-close]').onclick = () => this.close(k);
      el.addEventListener('click', e => this.onClick(e));
    }
    document.getElementById('open-overview')?.addEventListener('click', () => this.toggle('overview'));
    D().snapshot = '12 Dec 2026';
  }
  load(file) { return D().loadJSON(file); }
  api(url) { return get(url).catch(() => null); }

  /* ── routing ── */
  route(boot) {
    // At boot, read the hash as the visitor opened it (the workspace rewrites it while it starts).
    const raw = (boot ? this.bootHash : location.hash).replace(/^#/, ''), h = new URLSearchParams(raw);
    if (boot && !h.has('t') && !h.has('g') && ![...h.keys()].some(k => !['f', 'm'].includes(k))) { this.show('home'); return true; }
    if (raw === 'ws') { this.closeAll(); return false; }
    if (!raw) { if (boot) { this.show('home'); return true; } this.closeAll(); return false; }
    for (const k of Object.keys(PAGES)) if (h.has(k)) { this.show(k, h.get(k)); return true; }
    if (h.has('case')) { this.show('precovery', h.get('case')); return true; }
    if (h.has('science')) { this.closeAll('science'); this.science.show(); return true; }
    const tab = h.has('coverage') ? 'coverage' : h.has('performance') ? 'perf' : h.get('research');
    if (tab) { this.closeAll('research'); this.research.show(tab); return true; }
    if (h.has('inv')) { this.closeAll('research'); this.research.show('inv').then(() => this.research.invDetail(h.get('inv'))); return true; }
    if (h.has('assoc')) { this.closeAll('research'); this.research.show('assoc').then(() => this.research.assocDetail(h.get('assoc'))); return true; }
    if (h.has('t') || h.has('g')) this.closeAll();
    return false;
  }
  toggle(k) { this.cur === k ? this.close(k) : this.show(k); }
  closeAll(except) {
    for (const k of Object.keys(PAGES)) if (k !== except) this.pages[k].hidden = true;
    if (!PAGES[except]) this.cur = null;
    if (except !== 'science' && this.science.open) this.science.close();
    if (except !== 'research' && this.research.open) this.research.close();
    document.body.classList.toggle('panel-open', !!(PAGES[except] || except === 'science'));
  }
  close(k) {
    this.pages[k].hidden = true; if (this.cur === k) this.cur = null;
    document.body.classList.remove('panel-open');
    if (new URLSearchParams(location.hash.slice(1)).has(k)) history.replaceState(null, '', location.pathname + location.search);
  }
  async show(k, arg) {
    this.closeAll(k); this.cur = k;
    const el = this.pages[k], body = el.querySelector('.dp-body'), ld = el.querySelector('.loadline');
    el.hidden = false; document.body.classList.add('panel-open');
    if (!new URLSearchParams(location.hash.slice(1)).has(k)) history.replaceState(null, '', `#${k}${arg ? '=' + encodeURIComponent(arg) : ''}`);
    if (k === 'inspect' && body.dataset.arg !== String(arg || '')) delete body.dataset.done;
    if (!body.dataset.done) {
      ld.classList.add('on'); body.innerHTML = '<p class="rs-state">Reading recorded files…</p>';
      try { body.innerHTML = await this[`p_${k}`](arg); body.dataset.done = '1'; body.dataset.arg = String(arg || ''); await this[`m_${k}`]?.(body, arg); this.countUp(body); }
      catch (e) { body.innerHTML = `<p class="rs-state err">This page could not be built from the recorded files: <span class="mono">${esc(e.message)}</span>.</p>`; }
      ld.classList.remove('on');
    }
    if (k === 'results') { const m = { precovery: 'pre', candidates: 'cand', known: 'known', all: 'all' }; if (this.rx && m[arg]) this.rx.setCls(m[arg]); return; }
    if (k === 'inspect') return;
    if (k === 'home') { const o = arg && this.orbit?.objs.find(x => x.target === arg); if (o) this.orbit.select(o); return; }
    if (arg) this.focus(el, arg);
  }
  focus(el, id) {
    const row = el.querySelector(`[data-key="${CSS.escape(id)}"]`);
    if (!row) return;
    el.querySelectorAll('.dp-hit').forEach(x => x.classList.remove('dp-hit'));
    row.classList.add('dp-hit'); if (row.tagName === 'DETAILS') row.open = true; row.scrollIntoView({ block: 'center' });
    if (row.dataset.pre) this.expandPre(row);
  }
  onClick(e) {
    const rz = e.target.closest('[data-rz]');
    if (rz) { const w = rz.closest('.rz'); w.querySelectorAll('[data-rz]').forEach(b => b.setAttribute('aria-selected', String(b === rz))); w.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== rz.dataset.rz; }); this.rzInd(w); history.replaceState(null, '', '#results=' + rz.dataset.rz); return; }
    const t = e.target.closest('[data-trk]');
    if (t) { e.preventDefault(); this.closeAll(); this.onTracklet(t.dataset.trk); return; }
    const g = e.target.closest('[data-grp]');
    if (g) { e.preventDefault(); this.closeAll(); this.onGroup(g.dataset.grp); return; }
    if (e.target.closest('[data-close-all]')) { this.closeAll(); history.replaceState(null, '', location.pathname + location.search); return; }
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); location.hash = go.dataset.go; return; }
    const pre = e.target.closest('tr[data-pre]');
    if (pre) { this.expandPre(pre); return; }
    const r = e.target.closest('tr[data-track]');
    if (r && !e.target.closest('a')) { this.closeAll(); this.onTracklet(r.dataset.track); }
  }

  /* ── shared pieces ── */
  async common() {
    if (!this._c) this._c = Promise.all([this.load('data/api/guide.json'), this.api('/api/science')]).then(([guide, sc]) => ({ guide: guide || {}, sc }));
    return this._c;
  }
  cat(guide, id) { return (guide.categories || []).find(c => c.id === id); }
  stats(sc) {
    const fields = Object.entries(sc.fields || {}), K = sc.known_recoveries || {}, C = sc.candidates || {};
    const ps1 = fields.filter(([k]) => /catalogue/i.test(k)), img = fields.filter(([k]) => !/catalogue/i.test(k));
    const sum = (L, key) => L.reduce((a, [, f]) => a + (f[key] || 0), 0);
    // Same rule as the production Science panel, so both pages show the same count.
    const pre = (sc.precoveries || []).filter(p => /precovery/.test(p.classification || ''));
    return { ps1, img, fields, K, C, pre, preTargets: new Set(pre.map(p => String(p.target).trim())).size, kept: sum(fields, 'kept'), area: sum(fields, 'area_deg2') };
  }

  rzInd(w) { const b = w.querySelector('[data-rz][aria-selected="true"]'), i = w.querySelector('.rz-ind'); if (b && i) { i.style.width = b.offsetWidth + 'px'; i.style.transform = `translateX(${b.offsetLeft}px)`; } }
  /* ── shared animation: summary figures count up once, to their recorded value ── */
  countUp() { /* Recorded totals are displayed immediately, without animated intermediate values. */ }

  recentGifs(tl, max) {
    return (Array.isArray(tl) ? tl : []).filter(t => t.gif && t.classification === 'probable_known_object_match').sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, max);
  }

  /* ── home ── */
  async p_home() {
    const [{ guide, sc }, cs, groups, orb, ins, tl] = await Promise.all([this.common(), this.load('data/api/case/764647.json'), this.api('/api/groups'), this.load('data/api/orbits/sbdb.json'), this.load('data/api/inspect.json'), this.api('/api/tracklets')]);
    const s = sc ? this.stats(sc) : null;
    this._home = { cs, orb, ins, tl, pre: new Map((s?.pre || []).map(p => [String(p.target).trim(), p])) };
    const K = s?.K || {}, C = s?.C || {};
    const c10 = (cs?.cases || []).find(c => c.id === '2010-09-13'), c14 = (cs?.cases || []).find(c => c.id === '2014-05-07');
    const o = (orb?.objects || []).find(x => is764(x.target));
    const ztf = (ins || []).filter(x => !/^764647/.test(x.id));
    const tmap = new Map((Array.isArray(tl) ? tl : []).map(t => [t.id, t]));
    // Search funnel from recorded totals: each stage links to where it can be inspected.
    const fun = s ? [
      ['coverage', 'Fields searched', (groups || []).length],
      ['science', 'Tracklets kept', s.kept],
      ['results=known', 'Known-object tracklets', K.tracklets],
      ['candidates', 'Unidentified tracklets', C.count],
      ['results=candidates', 'Credible candidates', C.credible, 'g'],
      ['results=precovery', 'Potential precoveries', s.pre.length, 'g'],
      ['science', 'Confirmed discoveries', 0],
    ] : [];
    return `<div class="hm2">
      <div class="hm2-bar"><h1 class="research-title">Recorded research</h1><p>Explore known asteroid recoveries, potential earlier observations and unidentified moving objects in one recorded research run. All potential findings remain unconfirmed.</p><div class="research-intro-links"><a href="#results=precovery" data-go="results=precovery">Potential precoveries</a><a href="#results=candidates" data-go="results=candidates">Unidentified objects</a><a href="#overview" data-go="overview">Session summary</a><a href="methodology.html">How the checks work</a></div></div>
      <p class="research-record-note">Recorded December 2026 · read-only · no confirmed discoveries. <strong>${n(K.unique_objects)}</strong> unique known asteroids recovered; individual tracklets below may include repeat observations.</p>
      ${fun.length ? `<nav class="fn" aria-label="Recorded totals">${fun.map(([go, l, v, c = '']) => `<a href="#${go}" data-go="${go}"><b class="mono ${c}" data-count>${n(v)}</b><span>${l}</span></a>`).join('')}</nav>` : ''}
      <details class="research-orbits"><summary>Explore the potential precoveries in orbit <span>Approximate visualisation · JPL orbital elements</span></summary><section class="ov" aria-label="Orbits of objects with potential precoveries">
        <div class="ov-list"><div class="ov-lh"><span>Potential precoveries</span><span class="mono" title="Potential precoveries with JPL SBDB orbital elements">${n((orb?.objects || []).filter(x => this._home.pre.has(x.target)).length)} of ${n(s?.pre.length)} with orbits</span></div><div class="ov-rows" role="listbox" aria-label="Objects"></div></div>
        <div class="ov-main">
          <div class="hx-orb"></div>
          <div class="ov-tools" role="toolbar" aria-label="Time">
            <button type="button" class="tb" data-hx="play" title="Play or pause (Space)"><svg viewBox="0 0 12 12" aria-hidden="true"><path class="ps" d="M3 2h2v8H3zM7 2h2v8H7z"/><path class="pl" d="M3 1.5 10 6 3 10.5z"/></svg></button>
            <select class="tb-s" data-hx="rate" aria-label="Playback rate" title="Playback rate"><option value="10">10 d/s</option><option value="30" selected>30 d/s</option><option value="120">120 d/s</option></select>
            <span class="hx-date mono"></span>
            <div class="hx-track"><input type="range" min="0" max="1000" value="0" aria-label="Date"><div class="hx-ev"></div></div>
            <button type="button" class="tb" data-hx="reset" title="Reset view">Reset view</button>
            <details class="ov-help"><summary title="About this view">i</summary><div><p>Heliocentric, ecliptic J2000. Orbital elements: JPL Small-Body Database (fetched ${esc((orb?.fetched_utc || '').slice(0, 10))}); planets: JPL approximate Keplerian elements. Two-body propagation from each solution epoch: positions are approximate and are not used for any measurement.</p><p>Drag to rotate. Select an object in the list or the plot. Event marks on the timeline: gold, potential precovery; grey, first observation on record. Dashed line: line of sight from Earth near a recorded observation.</p></div></details>
          </div>
        </div>
        <aside class="ov-prop" aria-live="polite"></aside>
      </section>
      </details>
      ${c10 && o ? `<section class="cs">
        <header class="cs-h"><h2>Asteroid ${esc(o.fullname || o.target)}</h2><span class="st pre">Potential precovery · unconfirmed</span>
          <span class="cs-act"><a class="btn pri" href="asteroid-764647.html">Explore this finding</a><a class="btn" href="#precovery=764647" data-go="precovery=764647">Evidence</a><a class="btn" href="#inspect=764647-2010" data-go="inspect=764647-2010">Inspect exposures</a></span></header>
        <div class="cs-b">
          <div class="cs-img"><div class="hf-in"></div></div>
          <div class="cs-d"><p class="research-finding">Potential observations from September 2010, approximately <strong>904 days</strong> before its previously recorded history. The first exposure is marked for diagnostic review.</p>
            ${this.arcFig(o, c10, c14)}
            <details class="dx"><summary>Recorded validation details</summary>
            <dl class="pp">
              <dt>Sighting</dt><dd class="mono">${esc(c10.epoch_utc)} · Pan-STARRS1 ${esc(String(c10.stations).replace(/[\[\]']/g, ''))}</dd>
              <dt>Detections</dt><dd class="mono">${esc(c10.detections)} in ${esc(c10.span_minutes)} min</dd>
              <dt>Magnitude</dt><dd class="mono">${esc(String(c10.magnitudes).replace(/[\[\]]/g, '').split(',').map(Number).filter(Number.isFinite).map(v => v.toFixed(2)).join(' · '))}</dd>
              <dt>Horizons residual</dt><dd class="mono">≤ ${esc(c10.horizons_max_residual_arcsec)}″</dd>
              <dt>Image check</dt><dd>${/image_confirmed/.test(c10.image_check?.verdict || c10.image_check) ? 'Detected in all exposures' : human(c10.image_check?.verdict || c10.image_check)}</dd>
              <dt>Orbit refit</dt><dd>${(() => { const cur = this._home.pre.get(o.target)?.summary?.orbit_refit, was = /orbit_consistent/.test(c10.orbit_refit?.verdict || c10.orbit_refit) ? 'consistent with 91 MPC observations' : human(c10.orbit_refit?.verdict || c10.orbit_refit); return cur && /awaiting/.test(cur) ? `Awaiting timestamp revalidation <span class="sub">(earlier refit: ${was})</span>` : (cur ? esc(String(cur).replace(/_/g, ' ')) : was); })()}</dd>
              <dt>MPC archive</dt><dd>Not previously recorded</dd>
              <dt>Report status</dt><dd>Not reviewed, not reported</dd>
            </dl></details>
          </div>
        </div>
      </section>` : ''}
      ${ztf.length ? `<section class="rr"><header class="cs-h"><h2>Recent recoveries</h2><span class="sub">ZTF · known asteroids</span><span class="cs-act"><a class="btn" href="#results=known" data-go="results=known">All known recoveries</a></span></header>
        <div class="hr-row">${ztf.map(x => { const t = tmap.get(x.tracklet) || {}; return `<a class="hr-i" href="#inspect=${esc(x.id)}" data-go="inspect=${esc(x.id)}" title="Inspect exposures"><img src="data/img/inspect/${esc(x.id)}-0.png" alt="" loading="lazy" width="128" height="128"><span class="hr-o">${esc(t.object || t.matched_object || 'Known asteroid')}</span><span class="mono">${esc(jd2iso(t.jd))}${F.fin(t.speed_arcsec_hour) ? ` · ${n(t.speed_arcsec_hour, 1)}″/h` : ''}</span></a>`; }).join('')}</div>
        <p class="credit">ZTF: NASA/IPAC IRSA (Masci et al. 2019; Bellm et al. 2019; Graham et al. 2019). Pan-STARRS1 DR2: STScI/MAST.</p></section>` : ''}
    </div>`;
  }
  // Observational arc of 764647: the recorded MPC arc and the potential extension, on one time axis.
  arcFig(o, c10, c14) {
    const a = iso2jd('2010-01-01'), b = iso2jd('2026-01-01'), X = jd => ((jd - a) / (b - a) * 100).toFixed(2) + '%';
    const p = iso2jd(c10.epoch_utc), f = iso2jd(o.first_obs), l = iso2jd(o.last_obs), u = c14 ? iso2jd(c14.epoch_utc) : null;
    const ext = fmtExt(f - p), yrs = ext.replace(/^\+| yr$/g, '');
    return `<div class="arc" role="img" aria-label="Observed arc: MPC observations ${o.first_obs} to ${o.last_obs}; potential precovery ${c10.epoch_utc}, ${yrs} years earlier.">
      <div class="arc-t"><span>Observed arc</span><span class="mono"><span class="g">+${yrs} yr</span> if confirmed</span></div>
      <div class="arc-bar"><i class="arc-x" style="left:${X(p)};width:calc(${X(f)} - ${X(p)})"></i><i class="arc-k" style="left:${X(f)};width:calc(${X(l)} - ${X(f)})"></i>
        <b class="arc-p" style="left:${X(p)}" title="Potential precovery ${esc(c10.epoch_utc)}"></b>${u ? `<b class="arc-u" style="left:${X(u)}" title="Unreported observation 2014-05-07 (image check marginal)"></b>` : ''}</div>
      <div class="arc-ax">${[2010, 2012, 2014, 2016, 2018, 2020, 2022, 2024, 2026].map(y => `<span style="left:${X(iso2jd(y + '-01-01'))}">${y}</span>`).join('')}</div>
      <div class="arc-k2"><span><i class="kx"></i>Potential precovery <span class="mono">${esc(c10.epoch_utc)}</span></span><span><i class="kk"></i>MPC arc <span class="mono">${esc(o.first_obs)} – ${esc(o.last_obs)}</span></span>${u ? '<span><i class="ku"></i>Unreported, marginal <span class="mono">2014-05-07</span></span>' : ''}</div>
    </div>`;
  }
  m_home(body) {
    const { cs, orb, pre } = this._home || {};
    const objs = (orb?.objects || []).filter(o => pre?.has(o.target)).sort((a, b) => (is764(b.target) - is764(a.target)) || (a.precovery_jd - b.precovery_jd));
    const host = body.querySelector('.hx-orb'); if (!host || !objs.length) return;
    const cases = cs?.cases || [];
    const extOf = o => o.precovery_jd && o.first_obs ? iso2jd(o.first_obs) - o.precovery_jd : null;
    const evFor = o => !o ? [] : [
      ...(Number.isFinite(o.precovery_jd) ? [{ jd: o.precovery_jd, label: 'Potential precovery ' + jd2iso(o.precovery_jd), sight: 1, k: 'p' }] : []),
      ...(o.first_obs ? [{ jd: iso2jd(o.first_obs), label: 'First observation on record ' + o.first_obs, sight: 1, k: 'f' }] : []),
      ...(is764(o.target) && cases.some(c => c.id === '2014-05-07') ? [{ jd: iso2jd('2014-05-07'), label: 'Unreported observation 2014-05-07', sight: 1, k: 'u' }] : []),
    ];
    const prop = body.querySelector('.ov-prop'), rowsEl = body.querySelector('.ov-rows'), date = body.querySelector('.hx-date'), rng = body.querySelector('.hx-track input'), evs = body.querySelector('.hx-ev');
    const T0 = iso2jd('2009-06-01'), T1 = iso2jd('2025-09-01');
    const pos = jd => ((jd - T0) / (T1 - T0) * 100).toFixed(2) + '%';
    rowsEl.innerHTML = objs.map((o, i) => { const e = extOf(o); return `<button type="button" role="option" data-o="${i}"><span class="mono">${esc(o.target)}</span><span class="mono d">${esc(jd2iso(o.precovery_jd))}</span><span class="mono e">${e > 0 ? fmtExt(e) : '—'}</span></button>`; }).join('');
    const fill = o => {
      const p = pre.get(o.target), m = p?.summary || {}, ext = extOf(o), ev = is764(o.target) ? '764647' : p?.file;
      rowsEl.querySelectorAll('[data-o]').forEach(b => b.setAttribute('aria-selected', String(objs[+b.dataset.o] === o)));
      prop.innerHTML = `<h3 class="mono">${esc(o.fullname || o.target)}</h3><span class="st pre">Potential precovery · unconfirmed</span>
        <dl class="pp"><dt>Sighting</dt><dd class="mono">${esc(jd2iso(o.precovery_jd))}</dd><dt>First on record</dt><dd class="mono">${esc(o.first_obs || DASH)}</dd><dt>Arc extension</dt><dd class="mono">${ext > 0 ? fmtExt(ext) : DASH}</dd>
        <dt>Image check</dt><dd>${esc(m.image ? String(m.image).replace(/_/g, ' ') : 'not run')}</dd><dt>Orbit refit</dt><dd>${esc(m.orbit_refit ? String(m.orbit_refit).replace(/_/g, ' ') : 'not run')}</dd></dl>
        <dl class="pp"><dt>a</dt><dd class="mono">${o.a.toFixed(4)} AU</dd><dt>e</dt><dd class="mono">${o.e.toFixed(4)}</dd><dt>i</dt><dd class="mono">${o.i.toFixed(3)}°</dd><dt>Ω</dt><dd class="mono">${o.om.toFixed(3)}°</dd><dt>ω</dt><dd class="mono">${o.w.toFixed(3)}°</dd><dt>Epoch</dt><dd class="mono">JD ${o.epoch_jd}</dd><dt>Solution</dt><dd class="mono">${esc(String(o.soln_date || '').slice(0, 10))}</dd></dl>
        ${ev ? `<div class="acts"><a class="btn" href="#precovery=${esc(ev)}" data-go="precovery=${esc(ev)}">Evidence</a>${is764(o.target) ? '<a class="btn" href="#inspect=764647-2010" data-go="inspect=764647-2010">Exposures</a>' : ''}</div>` : ''}`;
      evs.innerHTML = evFor(o).map(e => `<button type="button" class="hx-e ${e.k}" style="left:${pos(e.jd)}" data-jd="${e.jd}" title="${esc(e.label)}" aria-label="${esc(e.label)}"></button>`).join('');
    };
    const v = this.orbit = new OrbitView(host, { ...orb, objects: objs }, { focus: objs[0].target, events: evFor(objs[0]), onSelect: o => { v.events = evFor(o); fill(o); } });
    v.t0 = T0; v.t1 = T1; v.jd = iso2jd('2010-06-01');
    const sync = jd => { date.textContent = jd2iso(jd); rng.value = Math.round((jd - T0) / (T1 - T0) * 1000); };
    v.ontime = sync; sync(v.jd); fill(v.sel);
    rowsEl.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) v.select(objs[+b.dataset.o]); });
    rng.addEventListener('input', () => { v.setTime(T0 + (T1 - T0) * rng.value / 1000); sync(v.jd); });
    const play = body.querySelector('[data-hx="play"]');
    const setPlay = on => { v.play = on; play.classList.toggle('off', !on); play.ariaLabel = on ? 'Pause' : 'Play'; };
    setPlay(v.play);
    play.addEventListener('click', () => setPlay(!v.play));
    host.tabIndex = 0; host.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); setPlay(!v.play); } });
    body.querySelector('[data-hx="rate"]').addEventListener('change', e => { v.rate = +e.target.value; });
    body.querySelector('[data-hx="reset"]').addEventListener('click', () => v.reset());
    evs.addEventListener('click', e => { const b = e.target.closest('[data-jd]'); if (b) { setPlay(false); v.setTime(+b.dataset.jd); sync(v.jd); } });
    const fig = body.querySelector('.hf-in');
    if (fig) this.load('data/api/inspect/764647-2010.json').then(r => { if (r) this.homeIns = new Inspector(fig, r, { compact: true }); });
  }

  /* ── results explorer ── */
  async p_results() {
    const [{ sc }, ins] = await Promise.all([this.common(), this.load('data/api/inspect.json')]);
    if (!sc) return '<p class="rs-state err">The recorded science summary is not in the public demonstration.</p>';
    this._ins = new Set((ins || []).map(x => x.tracklet));
    const s = this.stats(sc), C = s.C, K = s.K, rows = [];
    const IMG = { image_confirmed: 'Image confirmed', inconclusive: 'Inconclusive', not_detected: 'Not detected', static_source: 'Static source', unavailable: 'Unavailable' };
    for (const p of s.pre) {
      const m = p.summary || {}, e = m.epoch ? iso2jd(m.epoch) : null, f = m.orbit_first_obs ? iso2jd(m.orbit_first_obs) : null;
      rows.push({ cls: 'pre', clsLabel: 'Potential precovery', name: p.target, sub: p.file, mono: true, date: e, dateLabel: m.epoch || DASH, ext: e && f ? f - e : 0,
        img: m.image || null, imgLabel: IMG[m.image] || 'Not run', val: m.orbit_refit, valLabel: m.orbit_refit ? String(m.orbit_refit).replace(/_/g, ' ') : 'not run', p,
        search: [p.target, p.file, m.epoch, 'precovery'].join(' ').toLowerCase() });
    }
    for (const r of (C.items || []).filter(r => r.credible && !r.duplicate_of)) rows.push({ cls: 'cand', clsLabel: 'Unidentified candidate', name: r.id, mono: true, date: r.jd, dateLabel: jd2iso(r.jd), ext: 0,
      img: r.image || null, imgLabel: IMG[r.image] || 'Not run', val: r.expected_false_linkages, valLabel: F.fin(r.expected_false_linkages) ? `E(false) ${sci(r.expected_false_linkages)}` : 'not estimated', r,
      search: [r.id, r.survey, jd2iso(r.jd), 'candidate unidentified'].join(' ').toLowerCase() });
    for (const r of (K.recent || [])) { const o = r.object || r.matched_object || r.name || 'Known asteroid'; rows.push({ cls: 'known', clsLabel: 'Known recovery', name: o, sub: r.id, date: r.jd, dateLabel: jd2iso(r.jd), ext: 0,
      img: 'n/a', imgLabel: '—', val: 'match', valLabel: 'catalogue match', r,
      search: [o, r.id, r.survey, jd2iso(r.jd), 'known recovery'].join(' ').toLowerCase() }); }
    this._rows = rows;
    return `<div class="rz3"><header class="pg-h"><h1>Results</h1><span class="sub mono">snapshot 2026-12-12</span>
      <span class="cs-act"><a class="btn" href="#candidates" data-go="candidates">All ${n(C.count)} unidentified tracklets</a><a class="btn" href="#orbits" data-go="orbits">Orbit fits</a><a class="btn" href="#science" data-go="science">Scientific record</a></span></header>
      <div class="rz2-x"></div></div>`;
  }
  m_results(body) {
    const host = body.querySelector('.rz2-x'); if (!host) return;
    const kv = rows => `<dl class="pp">${rows.filter(r => r[1] != null && r[1] !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
    const STATUS = { pre: 'Unconfirmed · not reported', cand: 'Unconfirmed · single night', known: 'Catalogued object' };
    const preview = row => {
      const ins = row.sub && this._ins.has(row.sub) ? row.sub : this._ins.has(row.name) ? row.name : null;
      const acts = [];
      const pkey = row.cls === 'pre' ? (is764(row.p.target) ? '764647' : row.p.file) : null;
      if (pkey) acts.push(`<a class="btn pri" href="#precovery=${esc(pkey)}" data-go="precovery=${esc(pkey)}">Evidence</a>`);
      if (is764(row.p?.target) || ins) { const k = is764(row.p?.target) ? '764647-2010' : ins; acts.push(`<a class="btn" href="#inspect=${esc(k)}" data-go="inspect=${esc(k)}">Exposures</a>`); }
      if (row.cls === 'pre' && this.orbitTargets?.has(row.p.target) !== false) acts.push(`<a class="btn" href="#home" data-go="home=${esc(row.p.target)}">Orbit</a>`);
      if (is764(row.p?.target)) acts.unshift('<a class="btn" href="asteroid-764647.html">Read this finding</a>');
      if (row.cls !== 'pre') acts.push(`<a class="btn" href="#t=${esc(row.r.id)}" data-trk="${esc(row.r.id)}">Open in workspace</a>`);
      let body = '';
      if (row.cls === 'pre') {
        const m = row.p.summary || {};
        body = kv([['Status', STATUS.pre], ['Sighting', `<span class="mono">${esc(m.epoch)}</span>`], ['First in orbit', `<span class="mono">${esc(m.orbit_first_obs || DASH)}</span>`], ['Arc extension', row.ext > 0 ? `<span class="mono">${fmtExt(row.ext)}</span>` : DASH], ['Exposures', `<span class="mono">${esc(m.epochs ?? DASH)}</span>`], ['Image check', esc(row.imgLabel)], ['Orbit refit', esc(row.valLabel)], ['Test power', m.orbit_test_power ? esc(m.orbit_test_power) : null], ['MPC archive', m.mpc ? esc(m.mpc) : null], ['Exposure times', row.p.timestamp_validation === 'validated_corrected_timestamps' ? 'corrected, validated' : row.p.timestamp_validation ? esc(String(row.p.timestamp_validation).replace(/_/g, ' ')) : null], ['Record', `<span class="mono">${esc(row.p.file)}</span>`]]);
      } else if (row.cls === 'cand') {
        const r = row.r;
        body = kv([['Status', STATUS.cand], ['Observed', `<span class="mono">${esc(jd2iso(r.jd))}</span>`], ['Survey', esc(r.survey)], ['Exposures', `<span class="mono">${esc(r.epochs)}</span>`], ['Rate', `<span class="mono">${n(r.speed_arcsec_hour, 1)}″/h</span>`], ['RA, Dec', `<span class="mono">${n(r.ra, 4)}°, ${r.dec >= 0 ? '+' : ''}${n(r.dec, 4)}°</span>`], ['E(false links)', `<span class="mono">${sci(r.expected_false_linkages)}</span>`], ['Image check', esc(row.imgLabel)], ['Other nights', r.arc ? esc(String(r.arc).replace(/_/g, ' ')) : null]]);
      } else {
        const r = row.r;
        body = kv([['Status', STATUS.known], ['Tracklet', `<span class="mono">${esc(r.id)}</span>`], ['Observed', `<span class="mono">${esc(jd2iso(r.jd))}</span>`], ['Survey', esc(r.survey)], ['Rate', `<span class="mono">${n(r.speed_arcsec_hour, 1)}″/h</span>`]]);
      }
      return `<span class="rx-c ${row.cls}">${esc(row.clsLabel)}</span><h3 class="${row.mono ? 'mono' : ''}">${esc(row.name)}</h3><p class="rx-summary">${row.cls === 'pre' ? 'A possible observation before the previously recorded arc. Scientific review remains necessary.' : row.cls === 'cand' ? 'A measured moving-object candidate with no satisfactory known match. It is not a discovery.' : 'A recorded track consistent with a known asteroid.'}</p><details class="dx"><summary>Measurements and validation</summary>${body}</details><div class="acts">${acts.join('')}</div>`;
    };
    this.rx = new Explorer(host, this._rows, { preview, onOpen: row => { if (row.cls === 'pre') location.hash = 'precovery=' + (is764(row.p.target) ? '764647' : row.p.file); else { this.closeAll(); this.onTracklet(row.r.id); } } });
  }

  /* ── observation inspector ── */
  async p_inspect(arg) {
    const ins = await this.load('data/api/inspect.json');
    if (!ins?.length) return '<p class="rs-state err">No exposures are published in this demonstration.</p>';
    const id = ins.some(x => x.id === arg) ? arg : ins[0].id;
    const rec = this._insRec = await this.load(`data/api/inspect/${id}.json`);
    const tl = await this.api('/api/tracklets'), tmap = new Map((Array.isArray(tl) ? tl : []).map(t => [t.id, t])), t = tmap.get(rec.tracklet) || {};
    const is7 = /^764647/.test(id), f0 = rec.frames[0] || {};
    const name = is7 ? '764647 (2013 EH178)' : (t.object || t.matched_object || 'Known asteroid');
    const M = rec.measurements || [];
    const utc = jd => new Date((jd - (is7 ? 34 / 86400 : 0) - 2440587.5) * 864e5).toISOString().slice(11, 19);
    return `<div class="ix2">
      <nav class="ix-list" aria-label="Exposure sets">${ins.map(x => { const tt = tmap.get(x.tracklet) || {}; const n7 = /^764647/.test(x.id); return `<a href="#inspect=${esc(x.id)}" data-go="inspect=${esc(x.id)}"${x.id === id ? ' aria-current="true"' : ''}><img src="data/img/inspect/${esc(x.id)}-0.png" alt="" width="40" height="40" loading="lazy"><span><b>${esc(n7 ? '764647' : (tt.object || tt.matched_object || 'Known asteroid'))}</b><small class="mono">${esc(n7 ? '2010-09-13 · PS1' : jd2iso(tt.jd) + ' · ZTF')}</small></span></a>`; }).join('')}</nav>
      <div class="ix-view"></div>
      <aside class="ix-p">
        <header><h1>${esc(name)}</h1><span class="st ${is7 ? 'pre' : 'kn'}">${is7 ? 'Potential precovery · unconfirmed' : 'Known recovery'}</span></header>
        <div class="acts">${is7 ? '<a class="btn pri" href="#precovery=764647" data-go="precovery=764647">Evidence</a><a class="btn" href="asteroid-764647.html">Read this finding</a><a class="btn" href="#home" data-go="home=764647 2013 EH178">Orbit</a>' : ''}<a class="btn" href="#t=${esc(rec.tracklet)}" data-trk="${esc(rec.tracklet)}">Open in workspace</a></div>
        <h2>Exposure</h2>
        <dl class="pp ix-exp"><dt>UTC</dt><dd class="mono" data-p="utc"></dd><dt>Exposure</dt><dd class="mono" data-p="exp"></dd><dt>Filter</dt><dd class="mono" data-p="filter"></dd><dt>Telescope</dt><dd data-p="tel"></dd><dt>Survey</dt><dd>${esc(rec.survey)}</dd><dt>Scale</dt><dd class="mono">${n(1 / f0.px_per_arcsec, 3)}″/px</dd><dt>Cutout</dt><dd class="mono">${esc(f0.width)} × ${esc(f0.height)} px</dd></dl>
        <h2>Recorded catalogue positions</h2>${is7 ? '<p class="sub">UTC shown after TAI conversion (−34 s). The displayed path omits exposure 1. The markers show the catalogue positions below.</p>' : ''}
        <div class="ro-scroll"><table class="ix-t"><thead><tr><th>#</th><th>UTC</th><th class="r">RA (°)</th><th class="r">Dec (°)</th><th class="r">mag</th>${M.some(m => F.fin(m.snr)) ? '<th class="r">SNR</th>' : ''}</tr></thead><tbody>${M.map((m, i) => `<tr data-ep="${m.epoch}"><td class="mono">${i + 1}</td><td class="mono">${esc(utc(m.jd))}</td><td class="mono r">${n(m.ra, 5)}</td><td class="mono r">${m.dec >= 0 ? '+' : ''}${n(m.dec, 5)}</td><td class="mono r">${n(m.mag, 2)}</td>${M.some(x => F.fin(x.snr)) ? `<td class="mono r">${n(m.snr, 1)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
        <dl class="pp"><dt>Tracklet</dt><dd class="mono">${esc(rec.tracklet)}</dd>${F.fin(t.speed_arcsec_hour) ? `<dt>Rate</dt><dd class="mono">${n(t.speed_arcsec_hour, 1)}″/h</dd>` : ''}</dl>
        <details class="dx"><summary>Processing</summary><p>${esc(rec.note || '')}</p>${is7 ? '<p>Aligned mode is a derived WCS visualisation with a common intensity stretch. Original mode keeps the original cutout and stretch. The first exposure is shown for diagnostic review and excluded from the displayed path. No missing pixels are filled.</p>' : ''}<p>Contrast moves the black and white points of the stored 8-bit pixels. No other adjustment is applied.</p></details>
        <details class="dx"><summary>Keyboard</summary><dl class="pp kb"><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Previous / next exposure</dd><dt><kbd>Space</kbd></dt><dd>Blink</dd><dt><kbd>+</kbd> <kbd>−</kbd> <kbd>0</kbd></dt><dd>Zoom in / out / fit</dd><dt><kbd>M</kbd> <kbd>T</kbd></dt><dd>Marker / track</dd><dt>Drag, double-click, Ctrl + wheel</dt><dd>Pan, zoom</dd></dl></details>
        <p class="credit">${is7 ? 'Pan-STARRS1 DR2 warp cutouts, STScI/MAST.' : 'ZTF science images, NASA/IPAC IRSA (Masci et al. 2019; Bellm et al. 2019; Graham et al. 2019).'}</p>
      </aside></div>`;
  }
  m_inspect(body) {
    const h = body.querySelector('.ix-view'); if (!h || !this._insRec) return;
    const set = (k, v) => { const e = body.querySelector(`[data-p="${k}"]`); if (e) e.textContent = v ?? DASH; };
    this.ins = new Inspector(h, this._insRec, { onFrame: (i, f) => {
      set('utc', (f.utc || '').replace('T', ' ').replace('Z', '')); set('exp', f.exptime_s != null ? f.exptime_s + ' s' : DASH);
      set('filter', f.filter ? String(f.filter).replace('ZTF_', '') : DASH); set('tel', f.telescope && f.telescope !== 'None' ? f.telescope : (/^764647/.test(this._insRec.id) ? 'Pan-STARRS1' : DASH));
      body.querySelectorAll('.ix-t tr[data-ep]').forEach(r => r.classList.toggle('on', +r.dataset.ep === f.epoch));
    } });
    h.querySelector('.in-stage')?.focus({ preventScroll: true });
  }

  /* ── overview ── */
  async p_overview() {
    const [{ guide, sc }, cs, rp, groups, trk764, tl] = await Promise.all([
      this.common(), this.load('data/api/case/764647.json'), this.load('data/api/replay/events.json'),
      this.api('/api/groups'), this.api('/api/tracklets/a4601e9076441abef179-2'), this.api('/api/tracklets')]);
    const s = sc ? this.stats(sc) : null, K = s?.K || {}, C = s?.C || {};
    const iso = t => new Date(t * 1000).toISOString();
    const hm = t => iso(t).slice(11, 16);
    const win = rp?.window;

    // Heading and summary strip
    let h = `<div class="ro"><div class="ro-head"><h1>Research overview</h1>
      <p class="ro-meta">Recorded session <span class="mono">${win ? `${iso(win.start_epoch).slice(0, 10)} ${hm(win.start_epoch)}–${hm(win.end_epoch)} UTC` : '12 Dec 2026'}</span>${sc ? ` · snapshot <span class="mono">${iso(sc.generated).slice(0, 16).replace('T', ' ')} UTC</span>` : ''}</p></div>`;
    if (s) {
      const m = (go, label, v, q, cls = '') => `<a class="ro-m ${cls}" href="#${go}" data-go="${go}"><span class="ro-l">${label}</span><span class="ro-v" data-count>${v}</span><span class="ro-q">${q}</span></a>`;
      h += `<div class="ro-strip">
        ${m('science', 'Known object recoveries', n(K.unique_objects), `${n(K.tracklets)} tracklets · catalogue matches`)}
        ${m('precovery', 'Potential precoveries', n(s.pre.length), 'unconfirmed · list entries', 'pre')}
        ${m('candidates', 'Credible unidentified candidates', n(C.credible), `of ${n(C.count)} unidentified tracklets · unconfirmed`, 'pre')}
        ${m('science', 'Confirmed discoveries', '0', 'nothing submitted to the MPC')}
      </div>`;
    } else h += '<p class="rs-state err">The recorded science summary is not in the public demonstration.</p>';

    // Survey coverage + session replay
    const G = Array.isArray(groups) ? groups : [];
    const area = G.reduce((a, g) => a + (g.width_deg || 0) ** 2, 0);
    h += `<div class="ro-grid"><section class="ro-sec"><div class="ro-sh"><h2>Survey coverage</h2><span class="ro-sub">${n(G.length)} searched fields · about ${n(area, 0)} deg², overlaps included</span><a href="#coverage" data-go="coverage">Coverage detail</a></div>
      <div class="ro-sky" id="ro-sky"><canvas aria-label="All-sky map of the recorded search footprints; select a field to open it in observation analysis" role="img"></canvas><div class="ro-sky-ctl"><button type="button" data-z="in" title="Zoom in">+</button><button type="button" data-z="out" title="Zoom out">−</button><button type="button" data-z="all" title="Whole sky">⤢</button></div><div class="ro-tip" hidden></div><div class="ro-hint">Hold Ctrl or ⌘ and scroll to zoom · drag to pan</div></div>
      <div class="ro-legend"><span><i class="k1"></i>Pan-STARRS1 DR2 catalogue search</span><span><i class="k2"></i>Image search (ZTF, Pan-STARRS1 warps)</span><span><i class="k3"></i>Credible unidentified candidate</span><span>Hammer–Aitoff, equatorial, RA increases to the left</span></div></section>`;
    h += `<section class="ro-sec ro-session"><div class="ro-sh"><h2>Session replay</h2><a href="live.html">Open replay</a></div>${this.sessionView(rp)}</section></div>`;

    // Case study 764647
    const c10 = (cs?.cases || []).find(c => c.id === '2010-09-13'), c14 = (cs?.cases || []).find(c => c.id === '2014-05-07');
    this._now764 = (s?.pre || []).find(p => is764(p.target))?.summary?.orbit_refit;
    if (c10) h += this.caseStudy(c10, c14, trk764);
    setTimeout(() => { const el = document.querySelector('#pg-overview .ro-ins'); if (el) this.load('data/api/inspect/764647-2010.json').then(r => { if (r) new Inspector(el, r, { compact: true }); }); });

    // Notable results
    h += this.notable(sc, s, C);

    // Progressive disclosure
    h += `<section class="ro-sec">`;
    if ((guide.categories || []).length) h += `<details class="ro-more"><summary>Classification criteria<span>labels are kept separate and never upgraded</span></summary><div><dl class="ro-crit">${guide.categories.map(c => `<div><dt>${esc(c.label)}</dt><dd>${esc(c.meaning)}</dd></div>`).join('')}<div><dt>Confirmed discovery</dt><dd>${esc(guide.discoveries?.text || '')} Count: 0.</dd></div></dl></div></details>`;
    if (s) h += `<details class="ro-more"><summary>Research statistics</summary><div><table class="ro-tbl" style="max-width:640px"><tbody>
      <tr><td>Pan-STARRS1 field-nights searched</td><td class="r mono">${n(s.ps1.reduce((a, [, f]) => a + f.groups, 0))}</td></tr>
      <tr><td>Image fields searched</td><td class="r mono">${n(s.img.reduce((a, [, f]) => a + f.groups, 0))}</td></tr>
      <tr><td>Tracklets kept</td><td class="r mono">${n(s.kept)}</td></tr>
      <tr><td>Rejected linkages, kept as negative controls</td><td class="r mono">${n(sc.rejected_linkages)}</td></tr>
      <tr><td>Unidentified tracklets listed</td><td class="r mono">${n(C.count)}</td></tr>
      <tr><td>…of which strong</td><td class="r mono">${n(C.strong)}</td></tr>
      <tr><td>…of which image-confirmed</td><td class="r mono">${n(C.image_confirmed)}</td></tr>
      </tbody></table><p class="ro-cap"><a href="#performance" data-go="performance">Throughput and archive requests</a></p></div></details>`;
    if ((guide.limitations || []).length) h += `<details class="ro-more"><summary>Limitations</summary><div><ul class="ro-lim">${guide.limitations.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></details>`;
    h += `<details class="ro-more" data-key="about"><summary>Data and provenance</summary><div>
      <p class="ro-prov">${esc(sc?.note || '')}</p>
      <p class="ro-prov">This demonstration is a set of static files built from a sanitised record of the production system. It is not connected to production; searches, exports and submissions are disabled and nothing is sent to a server. The replay clock is a playback control; every event happened at the time shown.</p>
      <p class="ro-prov">Survey data: Pan-STARRS1 DR2 (MAST) and the Zwicky Transient Facility (ZTF, served by NASA/IPAC IRSA, operated by Caltech/IPAC for NASA). Identifications: SkyBoT and JPL Horizons; MPC records as stored at check time. Fonts: IBM Plex, SIL Open Font License.</p></div></details>`;
    h += `</section></div>`;
    setTimeout(() => this.mountSky(G, C.items || []));
    return h;
  }

  sessionView(rp) {
    if (!rp?.events?.length) return '<p class="rs-state">The recorded replay is not available.</p>';
    const W = rp.window, E = rp.events, last = E[E.length - 1].stats || {}, first = rp.initial || {};
    const hours = Math.max(1, Math.ceil((W.end_epoch - W.start_epoch) / 3600));
    const bins = Array.from({ length: hours }, () => [0, 0]);
    for (const e of E) { const i = Math.min(hours - 1, Math.floor((e.t - W.start_epoch) / 3600)); if (i >= 0) bins[i][e.kind === 'candidate' ? 1 : 0]++; }
    const mx = Math.max(1, ...bins.map(b => b[0] + b[1])), BW = 340, BH = 70, bw = BW / hours;
    const hh = t => new Date(t * 1000).toISOString().slice(11, 16);
    const svg = `<svg class="ro-hist" viewBox="0 -12 ${BW} ${BH + 28}" role="img" aria-label="Recorded events per hour; candidate events highlighted">${bins.map(([o, c], i) => { const ho = o / mx * BH, hc = c / mx * BH; return `<rect x="${(i * bw + 1).toFixed(1)}" y="${(BH - ho - hc).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${ho.toFixed(1)}"><title>${hh(W.start_epoch + i * 3600)} UTC: ${o + c} events</title></rect>${c ? `<rect class="c" x="${(i * bw + 1).toFixed(1)}" y="${(BH - hc).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${hc.toFixed(1)}"><title>${c} candidate events</title></rect>` : ''}`; }).join('')}<line x1="0" x2="${BW}" y1="${BH + .5}" y2="${BH + .5}"/><line class="gl" x1="0" x2="${BW}" y1="0.5" y2="0.5"/><text x="${BW}" y="-3" text-anchor="end">${mx} / h</text><text x="0" y="${BH + 13}">${hh(W.start_epoch)}</text><text x="${BW}" y="${BH + 13}" text-anchor="end">${hh(W.end_epoch)} UTC</text></svg>`;
    const d = k => (last[k] ?? 0) - (first[k] ?? 0);
    const KIND = { survey: 'Survey fields processed', validate: 'Validation steps', identify: 'Identifications', candidate: 'Candidate assessments', precovery: 'Precovery checks', scheduler: 'Scheduler runs', research: 'Research tasks', archive: 'Archive requests', system: 'System events' };
    const counts = {}; for (const e of E) counts[e.kind] = (counts[e.kind] || 0) + 1;
    return `<dl><dt>Recorded events</dt><dd class="mono">${n(E.length)}</dd><dt>New PS1 field-nights</dt><dd class="mono">${n(d('field_nights_ps1'))}</dd><dt>New known recoveries</dt><dd class="mono">${n(d('known_recoveries'))}</dd><dt>New credible candidates</dt><dd class="mono">${n(d('candidates_credible'))}</dd></dl>
      <p class="ro-cap">Events per hour, UTC · <span class="g">■</span> candidate assessments</p>${svg}
      <div class="ro-kinds">${Object.entries(KIND).filter(([k]) => counts[k]).sort((a, b) => counts[b[0]] - counts[a[0]]).map(([k, l]) => `<div><span>${l}</span><span class="mono">${n(counts[k])}</span></div>`).join('')}</div>`;
  }

  caseStudy(c, c14, t) {
    const jd2d = jd => new Date((jd - 2440587.5) * 864e5);
    const M = (t?.measurements || []).filter(m => F.fin(m.ra));
    const ic = c.image_check || {}, orb = c.orbit_refit || {}, snr = ic.own_snr || [], res = orb.ps1_residuals_arcsec || [];
    const rows = M.map((m, i) => `<tr><td class="mono">${esc(jd2d(m.jd).toISOString().slice(11, 19))}</td><td class="mono">${F.ra(m.ra)}</td><td class="mono">${F.dec(m.dec)}</td><td class="mono r">${n(c.magnitudes?.[i], 2)}</td><td class="mono r">${n(snr[i], 1)}</td><td class="mono r opt">${n(res[i], 3)}</td></tr>`).join('');
    // Observational arc timeline: 2010 detection, MPC arc, 2014 observation.
    const arc = orb.arc_mpc || [], Y = d => { const x = new Date(d); return x.getUTCFullYear() + (x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 31557600000; };
    const y0 = 2009.5, y1 = 2026, AW = 640, x = y => 14 + (y - y0) / (y1 - y0) * (AW - 28);
    const ticks = []; for (let y = 2010; y <= 2026; y += 2) ticks.push(y);
    const p10 = Y(c.epoch_utc), a0 = arc[0] ? Y(arc[0]) : null, a1 = arc[1] ? Y(arc[1]) : null, p14 = c14 ? Y(c14.epoch_utc) : null;
    const svg = `<svg class="ro-arc" viewBox="0 0 ${AW} 92" role="img" aria-label="Observational arc of 764647: 2010 potential precovery, MPC arc ${esc(arc.join(' to '))}${c14 ? ', 2014 unreported observation' : ''}">
      <line class="ax" x1="14" x2="${AW - 14}" y1="50" y2="50"/>${ticks.map(y => `<line class="tk" x1="${x(y)}" x2="${x(y)}" y1="50" y2="55"/><text x="${x(y)}" y="68" text-anchor="middle">${y}</text>`).join('')}
      ${a0 ? `<line class="mpc" x1="${x(a0)}" x2="${x(a1)}" y1="50" y2="50"><title>MPC observations used in the refit: ${esc(arc[0])} to ${esc(arc[1])}</title></line><text class="lab" x="${x(a0)}" y="38">MPC arc ${esc(arc[0])} → ${esc(arc[1])} · ${n(orb.mpc_obs_used)} observations</text>` : ''}
      <circle class="pre" cx="${x(p10)}" cy="50" r="5"><title>${esc(c.epoch_utc)} potential precovery (unconfirmed)</title></circle><text class="lab g" x="${x(p10)}" y="22" text-anchor="start">${esc(c.epoch_utc)} potential precovery</text><line class="tk" x1="${x(p10)}" x2="${x(p10)}" y1="26" y2="45"/>
      ${p14 ? `<circle class="obs" cx="${x(p14)}" cy="50" r="4.5"><title>${esc(c14.epoch_utc)} unreported observation, image check marginal</title></circle><text x="${x(p14)}" y="86" text-anchor="middle">${esc(c14.epoch_utc)} unreported, marginal</text>` : ''}
    </svg>`;
    const RW = 300, RH = 60, rm = Math.max(0.1, ...res);
    const rsvg = res.length ? `<svg class="ro-res" viewBox="0 0 ${RW} ${RH + 30}" role="img" aria-label="PS1 astrometric residuals in the joint orbit refit">${res.map((v, i) => { const bw = RW / res.length, hh = v / rm * RH; return `<rect x="${i * bw + bw * .3}" y="${RH - hh}" width="${bw * .4}" height="${hh}"><title>epoch ${i + 1}: ${v}″</title></rect><text x="${(i + .5) * bw}" y="${RH + 13}" text-anchor="middle">${v.toFixed(3)}″</text><text x="${(i + .5) * bw}" y="${RH + 26}" text-anchor="middle">epoch ${i + 1}</text>`; }).join('')}<line x1="0" x2="${RW}" y1="${RH + .5}" y2="${RH + .5}"/></svg>` : '';
    return `<section class="ro-sec"><div class="ro-sh"><h2>764647 (2013 EH178)</h2><span class="ro-sub">potential precovery · unconfirmed</span><a href="#precovery=764647" data-go="precovery=764647">Full evidence</a></div>
      <div class="ro-case">
        <figure><div class="ro-ins"></div><figcaption>Pan-STARRS1 F51, ${esc(c.epoch_utc)} · ${n(c.detections)} exposures, ${n(c.span_minutes, 0)} min</figcaption></figure>
        <div class="ro-case-r">
          <div class="ro-facts">
            <div><span>Status</span><b class="pre">Potential precovery, unconfirmed</b></div>
            <div><span>Before first MPC observation</span><b class="mono">${a0 ? n(a0 - p10, 1) + ' yr' : '—'}</b></div>
            <div><span>Image check</span><b>${human(ic.verdict)} · static ${n(ic.static_hits)}/${n(ic.static_checks)}</b></div>
            <div><span>Horizons max residual</span><b class="mono">${n(c.horizons_max_residual_arcsec, 3)}″</b></div>
            <div><span>Orbit refit</span><b>${this._now764 && /awaiting/.test(this._now764) ? `awaiting timestamp revalidation <span class="sub">(earlier: ${human(orb.verdict)})</span>` : human(orb.verdict)}</b></div>
          </div>
          <div>${svg}</div>
          <div class="ro-two"><div class="ro-scroll"><table class="ro-tbl"><thead><tr><th>UTC ${esc(c.epoch_utc)}</th><th>RA</th><th>Dec</th><th class="r">mag</th><th class="r">S/N</th><th class="r opt">resid ″</th></tr></thead><tbody>${rows}</tbody></table>
            <p class="ro-cap">Measured positions of tracklet <a href="#t=${esc(c.tracklet)}" data-trk="${esc(c.tracklet)}" class="mono">${esc(c.tracklet)}</a>. S/N from the original pixels; residuals from the joint refit.</p></div>
            <div>${rsvg}<p class="ro-cap">${esc(orb.caveat || 'Orbit refit is experimental.')}</p></div></div>
        </div>
      </div></section>`;
  }

  notable(sc, s, C) {
    if (!sc) return '';
    const pre = (s.pre || []).slice().sort((a, b) => ((b.summary?.image === 'image_confirmed') + (b.summary?.orbit_refit === 'orbit_consistent')) - ((a.summary?.image === 'image_confirmed') + (a.summary?.orbit_refit === 'orbit_consistent'))).slice(0, 6);
    const cand = (C.items || []).filter(r => r.credible && !r.duplicate_of).sort((a, b) => (a.expected_false_linkages ?? 1) - (b.expected_false_linkages ?? 1)).slice(0, 5);
    const jdIso = jd => F.fin(jd) ? new Date((jd - 2440587.5) * 864e5).toISOString().slice(0, 10) : DASH;
    const rows = [
      ...pre.map(p => `<tr data-go="precovery=${esc(p.file)}"><td><span class="ro-cls pre">Potential precovery</span></td><td class="mono">${esc(p.target)}</td><td class="mono">${esc(p.summary?.epoch ?? DASH)}</td><td class="opt">first in orbit <span class="mono">${esc(p.summary?.orbit_first_obs ?? DASH)}</span></td><td class="opt">${human(p.summary?.image ?? 'not attempted')} · ${human(p.summary?.orbit_refit ?? 'no refit')}</td><td class="dim">unconfirmed</td></tr>`),
      ...cand.map(r => `<tr data-trk="${esc(r.id)}"><td><span class="ro-cls cnd">Credible candidate</span></td><td class="mono">${esc(r.id)}</td><td class="mono">${jdIso(r.jd)}</td><td class="opt">${n(r.epochs)} epochs · ${n(r.speed_arcsec_hour, 1)}″/h</td><td class="opt">E(false) <span class="mono">${sci(r.expected_false_linkages)}</span> · ${human(r.image)}</td><td class="dim">single night, unconfirmed</td></tr>`)];
    return `<section class="ro-sec"><div class="ro-sh"><h2>Notable results</h2><span class="ro-sub">selected potential precoveries and credible unidentified candidates; none is a confirmed discovery</span><a href="#results" data-go="results">All results</a></div>
      <table class="ro-tbl"><thead><tr><th>Classification</th><th>Object or tracklet</th><th>Epoch</th><th class="opt">Arc</th><th class="opt">Evidence</th><th>Status</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
  }

  mountSky(groups, cands) {
    const el = document.getElementById('ro-sky'); if (!el || el.dataset.on) return; el.dataset.on = '1';
    const cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), tip = el.querySelector('.ro-tip'), R = Math.PI / 180;
    const wrap = d => ((d % 360) + 540) % 360 - 180;
    // Centre longitude that keeps every footprint as far from the map edge as possible.
    let lon0 = 180, best = 1e9;
    for (let c = 0; c < 360; c += 5) { const m = Math.max(...groups.map(g => Math.abs(wrap(g.ra - c)))); if (m < best) { best = m; lon0 = c; } }
    const ham = (ra, dec) => { const l = -wrap(ra - lon0) * R, b = dec * R, d = Math.sqrt(1 + Math.cos(b) * Math.cos(l / 2)); return [2 * Math.SQRT2 * Math.cos(b) * Math.sin(l / 2) / d, Math.SQRT2 * Math.sin(b) / d]; };
    const V = { k: 1, x: 0, y: 0 };
    let W = 0, H = 0, base = 1;
    const S = (ra, dec) => { const [u, v] = ham(ra, dec); return [W / 2 + (u * base * V.k) + V.x, H / 2 - (v * base * V.k) + V.y]; };
    const css = getComputedStyle(document.documentElement), cv1 = () => css.getPropertyValue('--cov-cat').trim() || '#6F8FB3', cv2 = () => css.getPropertyValue('--cov-img').trim() || '#9AB7A4', gold = () => css.getPropertyValue('--accent').trim() || '#C9AB65';
    const kind = g => /^catlink/.test(g.algorithm) ? 1 : 2;
    const items = groups.map(g => ({ g, k: kind(g), poly: (g.footprint || []).filter(p => Array.isArray(p)) }));
    const cand = cands.filter(r => r.credible && !r.duplicate_of && F.fin(r.ra));
    let hits = [];
    const draw = () => {
      const dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#0D1014'; ctx.fillRect(0, 0, W, H);
      // sky boundary and graticule
      ctx.strokeStyle = '#222830'; ctx.lineWidth = 1; ctx.beginPath();
      for (let dec = -60; dec <= 60; dec += 30) { for (let a = -180; a <= 180; a += 2) { const [x, y] = S(lon0 + a, dec); a === -180 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } }
      for (let a = -180; a <= 180; a += 30) { for (let dec = -90; dec <= 90; dec += 2) { const [x, y] = S(lon0 + a, dec); dec === -90 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } }
      ctx.stroke();
      ctx.strokeStyle = '#3A434F'; ctx.beginPath();
      for (const s of [-180, 180]) for (let dec = -90; dec <= 90; dec += 2) { const [x, y] = S(lon0 + s - (s > 0 ? 1e-6 : -1e-6), dec); dec === -90 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.fillStyle = '#6F7A88'; ctx.font = '11px "IBM Plex Mono", monospace'; ctx.textAlign = 'center';
      for (let a = -150; a <= 150; a += 30) { const ra = ((lon0 + a) % 360 + 360) % 360, [x, y] = S(ra, 0); ctx.fillText(`${Math.round(ra / 15)}h`, x, y + 13); }
      ctx.textAlign = 'left'; for (const dec of [-60, -30, 30, 60]) { const [x, y] = S(lon0 + 179, dec); ctx.fillText(`${dec > 0 ? '+' : ''}${dec}°`, x + 4, y + 4); }
      // footprints
      hits = [];
      for (const it of items) {
        const P = it.poly.map(([ra, dec]) => S(ra, dec)), [cx, cy] = S(it.g.ra, it.g.dec);
        const span = P.length ? Math.max(...P.map(p => Math.hypot(p[0] - cx, p[1] - cy))) : 0;
        ctx.fillStyle = it.k === 1 ? cv1() : cv2(); ctx.strokeStyle = ctx.fillStyle;
        if (span >= 3) { ctx.globalAlpha = .28; ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath(); ctx.fill(); ctx.globalAlpha = .9; ctx.stroke(); }
        else { ctx.globalAlpha = .8; ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3); }
        ctx.globalAlpha = 1; hits.push([cx, cy, Math.max(6, span), it.g]);
      }
      for (const r of cand) { const [x, y] = S(r.ra, r.dec); ctx.strokeStyle = gold(); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, Math.max(3, Math.min(8, V.k * 2)), 0, 7); ctx.stroke(); hits.push([x, y, 6, null, r]); }
    };
    const size = () => { const r = el.getBoundingClientRect(); W = r.width; H = r.height; const [u] = ham(lon0 + 179.9, 0); base = Math.min((W - 40) / (2 * Math.abs(u)), (H - 30) / (2 * Math.SQRT2)); draw(); };
    const zoom = (f, px = W / 2, py = H / 2) => { const k = Math.min(400, Math.max(1, V.k * f)); f = k / V.k; V.x = px - W / 2 - (px - W / 2 - V.x) * f; V.y = py - H / 2 - (py - H / 2 - V.y) * f; V.k = k; if (k === 1) { V.x = V.y = 0; } draw(); };
    const hitAt = (x, y) => { let b = null, bd = 1e9; for (const h of hits) { const d = Math.hypot(h[0] - x, h[1] - y); if (d < h[2] && d < bd) { bd = d; b = h; } } return b; };
    let drag = null, moved = false;
    cv.addEventListener('pointerdown', e => { drag = { x: e.offsetX, y: e.offsetY, vx: V.x, vy: V.y }; moved = false; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (drag) { const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) { moved = true; cv.classList.add('drag'); V.x = drag.vx + dx; V.y = drag.vy + dy; draw(); } return; }
      const h = hitAt(e.offsetX, e.offsetY);
      if (!h) { tip.hidden = true; cv.style.cursor = ''; return; }
      cv.style.cursor = 'pointer'; tip.hidden = false;
      const jd = h[3]?.jd_start, date = F.fin(jd) ? new Date((jd - 2440587.5) * 864e5).toISOString().slice(0, 10) : '';
      tip.innerHTML = h[3] ? `${h[3].algorithm.startsWith('catlink') ? 'PS1 catalogue search' : 'Image search'} · ${esc(date)}<br><span class="mono">${F.ra(h[3].ra)} ${F.dec(h[3].dec)}</span><br>${n(h[3].tracklet_count)} tracklets · select to inspect` : `Credible unidentified candidate (unconfirmed)<br><span class="mono">${esc(h[4].id)}</span>`;
      tip.style.left = Math.min(W - tip.offsetWidth - 8, e.offsetX + 14) + 'px'; tip.style.top = Math.min(H - tip.offsetHeight - 8, e.offsetY + 14) + 'px';
    });
    cv.addEventListener('pointerup', e => {
      cv.classList.remove('drag'); const wasDrag = moved; drag = null; if (wasDrag) return;
      const h = hitAt(e.offsetX, e.offsetY); if (!h) return;
      this.closeAll(); h[3] ? this.onGroup(h[3].id) : this.onTracklet(h[4].id);
    });
    cv.addEventListener('pointerleave', () => { tip.hidden = true; });
    cv.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey)) { hint(); return; } e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY); }, { passive: false });
    let ht = 0; const hint = () => { const n = el.querySelector('.ro-hint'); if (!n) return; n.classList.add('on'); clearTimeout(ht); ht = setTimeout(() => n.classList.remove('on'), 1200); };
    cv.addEventListener('dblclick', e => zoom(2, e.offsetX, e.offsetY));
    const ease = (to, done) => { const f0 = { ...V }, t0 = performance.now(), D = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220; const step = t => { const u = D ? Math.min(1, (t - t0) / D) : 1, e = 1 - (1 - u) ** 3; for (const k of ['k', 'x', 'y']) V[k] = f0[k] + (to[k] - f0[k]) * e; draw(); if (u < 1) requestAnimationFrame(step); else done?.(); }; requestAnimationFrame(step); };
    el.querySelector('.ro-sky-ctl').addEventListener('click', e => { const z = e.target.closest('[data-z]')?.dataset.z; if (z === 'all') ease({ k: 1, x: 0, y: 0 }); else if (z) { const f = z === 'in' ? 1.8 : 1 / 1.8, k = Math.min(400, Math.max(1, V.k * f)), r = k / V.k; ease(k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: V.x * r, y: V.y * r }); } });
    new ResizeObserver(size).observe(el);
    document.addEventListener('parallax-theme', draw);
  }
  refLink(r) {
    if (r.type === 'tracklet') return `<a href="#t=${encodeURIComponent(r.id)}" data-trk="${esc(r.id)}" class="mono">tracklet ${esc(r.id)}</a>`;
    if (r.type === 'case') return `<a href="#case=${encodeURIComponent(r.id)}" data-go="precovery=${esc(r.id)}">case ${esc(r.id)}</a>`;
    if (r.type === 'precovery') return `<a href="#precovery=${encodeURIComponent(r.id)}" data-go="precovery=${esc(r.id)}">precovery record ${esc(r.id)}</a>`;
    if (r.type === 'group') return `<a href="#g=${encodeURIComponent(r.id)}" data-grp="${esc(r.id)}" class="mono">group ${esc(r.id)}</a>`;
    return esc(`${r.type} ${r.id}`);
  }

  /* ── historical precoveries ── */
  async p_precovery() {
    const [{ guide, sc }, cs, hist] = await Promise.all([this.common(), this.load('data/api/case/764647.json'), this.api('/api/research/precovery')]);
    const pc = this.cat(guide, 'precovery');
    let h = pc ? `<p class="rs-state warn"><b>${esc(pc.label)}.</b> ${esc(pc.meaning)}</p>` : '';
    const ex = (guide.examples || []).find(x => x.id === '764647');
    if (cs) {
      h += sect(`Case study · ${cs.object}`, 'two separate cases, not merged', `${ex ? `<p>${esc(ex.text)}</p>` : ''}<p class="rs-note warn">${esc(cs.note)}</p>
        <div class="dp-cases">${(cs.cases || []).map(c => this.caseView(c)).join('')}</div><p class="rs-note">Source: ${esc(cs.source || 'recorded evidence')}.</p>`, 'case-764647');
      h = h.replace('id="case-764647"', 'id="case-764647" data-key="764647"');
    }
    if (sc) {
      const rows = (sc.precoveries || []);
      h += sect('Precovery list', `${rows.length} entries from the science summary · labels from each search’s own checks`, `<div class="nw-scroll"><table class="rs-t nw-t dp-pre"><thead><tr><th>target</th><th>classification</th><th>epoch</th><th>orbit first obs.</th><th>image check</th><th>orbit refit</th><th>test power</th><th>MPC</th><th>record</th></tr></thead><tbody>${rows.map(p => {
        const s = typeof p.summary === 'object' && p.summary ? p.summary : {};
        const img = Array.isArray(s.image) ? s.image.filter(x => x && x !== 'None').map(verdict).join(' ') || verdict(null) : verdict(s.image);
        const file = String(p.file || '');
        return `<tr data-key="${esc(file)}"${/\.json$/.test(file) && /potential precovery/.test(p.classification || '') ? ` data-pre="${esc(file)}" class="click" title="Show the recorded precovery file"` : ''}><td class="mono">${esc(p.target ?? DASH)}</td><td>${esc(p.classification ?? DASH)}</td><td class="mono">${esc(s.epoch ?? DASH)}</td><td class="mono">${esc(s.orbit_first_obs ?? DASH)}</td><td>${img}</td><td>${human(s.orbit_refit ?? DASH)}</td><td>${human(s.orbit_test_power ?? DASH)}</td><td>${esc(s.mpc ?? DASH)}</td><td>${isTrk(file) ? trk(file) : `<span class="mono">${esc(file)}</span>`}</td></tr>`;
      }).join('')}</tbody></table></div><p class="rs-note">Rows are list entries; one object can appear in more than one entry. Select a file row to show its recorded record.</p>`);
    }
    const L = Array.isArray(hist) ? hist : [];
    h += sect('Targeted historical searches', `${L.length} recorded`, `<p class="rs-note warn">Targeted historical searches look for a known target in archival data. They are separate from blind detections. A failed or insufficient search is not evidence of novelty.</p>${L.map(x => this.research.histView(x)).join('') || '<p class="rs-state">No targeted historical investigations recorded.</p>'}`);
    return h;
  }
  caseView(c) {
    const ic = c.image_check || {}, of = c.orbit_refit, m = c.mpc, on = c.other_nights;
    const list = a => Array.isArray(a) ? a.map(x => F.fin(x) ? x : esc(x)).join(', ') : null;
    const img = c.img ? `data/${c.img.replace(/^\/+/, '').replace(/^data\//, '')}` : null;
    return `<article class="dp-case"><p class="rs-note warn">Recorded case file, not an acceptance record. Archived PS1 animation labels may retain unconverted times; consult the <a href="asteroid-764647.html">interactive 764647 viewer for corrected UTC</a> and the <a href="#science" data-go="science">scientific record for revalidation status</a>.</p><h3><span class="cb ${/precovery/i.test(c.label) ? 'warn' : 'info'}">${esc(c.label)}</span> <span class="mono">${esc(c.epoch_utc)}</span></h3>
      ${img ? `<figure><img src="${esc(img)}" alt="Derived animation of the recorded detections of ${esc(c.epoch_utc)}" loading="lazy" onerror="this.closest('figure').outerHTML='<p class=&quot;rs-note&quot;>This image is not included in the public demonstration. Recorded measurements remain available.</p>'"><figcaption>${esc(c.epoch_utc)} · ${n(c.detections)} detections over ${n(c.span_minutes, 1)} min · ${esc(ic.version || '')} image check: ${human(ic.verdict)}</figcaption></figure>` : ''}
      ${kv([['tracklet', c.tracklet ? trk(c.tracklet) : null], ['detections', n(c.detections)], ['span', F.fin(c.span_minutes) ? `${n(c.span_minutes, 1)} min` : null], ['stations', list(c.stations)],
        ['magnitudes', list(c.magnitudes) ?? (c.magnitude_range ? c.magnitude_range.join('–') : null)], ['catalogue S/N', list(c.catalogue_snr) ?? (c.catalogue_snr_range ? c.catalogue_snr_range.join('–') : null)],
        ['Horizons max. residual', F.fin(c.horizons_max_residual_arcsec) ? `${c.horizons_max_residual_arcsec}″` : null],
        ['image check', `${esc(ic.version || '')} · ${verdict(ic.verdict)} · own S/N ${list(ic.own_snr) ?? DASH} · static hits ${n(ic.static_hits)}/${n(ic.static_checks)}`],
        ['orbit refit', of ? `${human(of.verdict)} · ${n(of.mpc_obs_used)} MPC observations · MPC arc ${list(of.arc_mpc) ?? DASH} · PS1 residuals ${list(of.ps1_residuals_arcsec) ?? DASH}″` : null],
        ['MPC', typeof m === 'object' && m ? `${m.previously_recorded ? 'previously recorded' : 'not previously recorded'}${F.fin(m.first_mpc_observation_jd) ? ` · first MPC observation ${esc(F.isot(m.first_mpc_observation_jd).slice(0, 10))}` : ''}` : (m ? esc(m) : null)],
        ['other nights', on ? `${n(on.predicted_nights)} predicted · ${n(on.nights_with_exposures)} with exposures · ${n(on.new_catalogue_detections)} new catalogue detection` : null]])}
      ${[ic.note, of?.caveat, m?.note].filter(Boolean).map(x => `<p class="rs-note warn">${esc(x)}</p>`).join('')}</article>`;
  }
  async expandPre(row) {
    const file = row.dataset.pre; if (!file) return;
    const next = row.nextElementSibling;
    if (next?.classList.contains('dp-detail')) { next.remove(); return; }
    const d = await this.load(`data/api/precovery/${file}`);
    const cols = row.children.length;
    const body = d ? this.preRecord(d) : '<p class="rs-note">Record not in the public demonstration.</p>';
    row.insertAdjacentHTML('afterend', `<tr class="dp-detail"><td colspan="${cols}">${body}</td></tr>`);
  }
  preRecord(d) {
    const o = d.orbit || {}, nov = Array.isArray(d.mpc_novelty) ? d.mpc_novelty : [];
    return kv([['target', esc(d.sbdb_fullname || d.target)], ['classification', esc(d.classification)],
      ['orbit arc (JPL)', o.first_obs ? `${esc(o.first_obs)} → ${esc(o.last_obs ?? DASH)} · ${n(o.n_obs_used)} observations · data arc ${esc(o.data_arc ?? DASH)} d · condition code ${esc(o.condition_code ?? DASH)}` : null],
      ['tracklets', (d.tracklets || []).map(t => `${trk(t.tracklet)} <span class="dim">${esc(t.epoch ?? '')} · ${n(t.epochs)} epochs · ${human(t.image)}</span>`).join('<br>') || null],
      ['MPC check', nov.map(x => `${x.previously_recorded ? 'previously recorded' : 'not previously recorded'} · ${n(x.n_known)} on file${x.service ? ` · ${esc(x.service)}` : ''}`).join('<br>') || null]])
      + (d.caveat ? `<p class="rs-note warn">${esc(d.caveat)}</p>` : '') + (d.method ? `<details class="rs-raw"><summary>method</summary><pre class="rs-pre">${esc(d.method)}</pre></details>` : '');
  }

  /* ── unidentified candidates ── */
  async p_candidates() {
    const { guide, sc } = await this.common();
    if (!sc) return '<p class="rs-state err">The recorded science summary is not in the public demonstration.</p>';
    const C = sc.candidates || {}, items = C.items || [];
    const lab = id => this.cat(guide, id);
    let h = `<p class="rs-state warn">${esc(lab('candidate')?.meaning || 'Unmatched tracklets are not discoveries.')}</p>`;
    h += `<div class="nw-status sc-tiles"><div><span class="lbl">${esc(lab('credible')?.label || 'credible unidentified candidate')}s</span><b class="mono">${n(C.credible)}</b><span class="dim">distinct objects${C.duplicates ? ` · ${n(C.duplicates)} duplicate entries` : ''}</span></div>
      <div><span class="lbl">${esc(lab('image')?.label || 'image-confirmed')}</span><b class="mono">${n(C.image_confirmed)}</b><span class="dim">of ${n(C.count)} listed</span></div>
      <div><span class="lbl">${esc(lab('candidate')?.label || 'unidentified tracklet')}s listed</span><b class="mono">${n(C.count)}</b><span class="dim">${n(C.strong)} strong · expected chance linkages ${sci(C.expected_chance_total)}${C.unestimated ? ` (${n(C.unestimated)} without an estimate)` : ''}</span></div>
      <div><span class="lbl">${esc(lab('rejected')?.label || 'rejected linkage')}s</span><b class="mono">${n(sc.rejected_linkages)}</b><span class="dim">kept as evidence, not listed here</span></div></div>`;
    h += sect('Credible definition', '', `<p class="dp-def"><b>${esc(lab('credible')?.label || 'Credible unidentified candidate')}:</b> ${esc(C.credible_definition || DASH)}.</p>${lab('credible') ? `<p class="rs-note">${esc(lab('credible').meaning)}</p>` : ''}`);
    const ex = (guide.examples || []).find(x => x.id === 'credible');
    if (ex) h += `<p class="rs-note">${esc(ex.text)} ${(ex.refs || []).map(r => this.refLink(r)).join(' ')}</p>`;
    const cred = items.filter(r => r.credible && !r.duplicate_of), dup = items.filter(r => r.duplicate_of);
    const img = items.filter(r => !r.credible && !r.duplicate_of && r.image === 'image_confirmed');
    const rest = items.filter(r => !r.credible && !r.duplicate_of && r.image !== 'image_confirmed');
    const cols = [['tracklet'], ['date (UTC)'], ['RA Dec'], ['″/h', 'r'], ['epochs', 'r'], ['level'], ['confidence', 'r'], ['E(false)', 'r'], ['image check'], ['wide search'], ['other nights'], ['stations']];
    const table = (L, empty) => L.length ? `<div class="nw-scroll"><table class="rs-t nw-t click"><thead><tr>${cols.map(c => `<th class="${c[1] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${L.map(r => `<tr data-track="${esc(r.id)}" data-key="${esc(r.id)}" title="Open tracklet ${esc(r.id)} in the inspector"><td class="mono">${esc(r.id)}${r.duplicate_of ? `<br><span class="dim">same detections as ${esc(r.duplicate_of)}</span>` : ''}</td><td class="mono">${F.fin(r.jd) ? F.isot(r.jd).slice(0, 16).replace('T', ' ') : DASH}</td><td class="mono">${F.fin(r.ra) ? `${F.ra(r.ra)} ${F.dec(r.dec)}` : DASH}</td><td class="mono r">${n(r.speed_arcsec_hour, 1)}</td><td class="mono r">${n(r.epochs)}</td><td>${human(r.level)}</td><td class="mono r">${n(r.confidence, 2)}</td><td class="mono r">${sci(r.expected_false_linkages)}</td><td>${verdict(r.image)}</td><td>${r.wide_checked ? 'complete, no known object' : '<span class="dim">not complete</span>'}</td><td>${human(r.arc || 'not attempted')}</td><td class="mono">${esc((r.stations || []).join(' ') || DASH)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="rs-state">${esc(empty)}</p>`;
    h += sect(`${lab('credible')?.label || 'Credible unidentified candidate'}s`, `${cred.length} · all tests passed · unconfirmed`, table(cred, 'None meets the credible definition.'));
    h += sect(`${lab('image')?.label || 'Image-confirmed'}, not credible`, `${img.length} · a moving signal, other tests not all passed`, table(img, 'None.'));
    h += sect(`Other ${(lab('candidate')?.label || 'unidentified tracklet').toLowerCase()}s`, `${rest.length}`, table(rest, 'None.'));
    if (dup.length) h += sect('Duplicate entries', `${dup.length} · the same detections linked again by an overlapping field`, table(dup, 'None.'));
    h += `<p class="rs-note">Select a row to open its measurements, residuals, image check and catalogue matching in the evidence inspector. The demonstration includes tracklet files for a bounded sample.</p>`;
    return h;
  }

  /* ── orbits ── */
  async p_orbits() {
    const [orbits, cs, sc] = await Promise.all([this.api('/api/research/orbits'), this.load('data/api/case/764647.json'), this.common().then(c => c.sc)]);
    let h = `<p class="rs-note">Orbit status comes from the backend solver. The interface draws a trajectory only when the server marks it validated and supplies coordinates; it never computes one. Where an experimental fit stored its elements, their shape is drawn for illustration.</p>`;
    const L = Array.isArray(orbits) ? orbits : [];
    h += sect('Orbit constraint records', `${L.length} recorded`, L.map(o => this.research.orbitView(o)).join('') || '<p class="rs-state">No orbit constraint records.</p>');
    const c10 = (cs?.cases || []).find(c => c.orbit_refit);
    if (c10) {
      const r = c10.orbit_refit.ps1_residuals_arcsec || [], W = 260, H = 70, m = Math.max(0.1, ...r);
      h += sect(`Orbit refit · ${cs.object} · ${c10.epoch_utc}`, esc(c10.label), `${kv([['verdict', human(c10.orbit_refit.verdict)], ['MPC observations used', n(c10.orbit_refit.mpc_obs_used)], ['MPC arc', esc((c10.orbit_refit.arc_mpc || []).join(' → '))]])}
        ${r.length ? `<figure class="rs-traj"><svg viewBox="0 0 ${W} ${H + 14}" class="perf-bars" role="img" aria-label="PS1 residuals of the joint refit">${r.map((v, i) => `<rect x="${i * W / r.length + 6}" y="${(H - v / m * H).toFixed(1)}" width="${W / r.length - 12}" height="${(v / m * H).toFixed(1)}"><title>epoch ${i}: ${v}″</title></rect><text x="${(i + .5) * W / r.length}" y="${H + 12}" text-anchor="middle">${v}″</text>`).join('')}</svg><figcaption>PS1 residuals of the 2010-09-13 positions in the joint fit, arcsec</figcaption></figure>` : ''}
        <p class="rs-note warn">${esc(c10.orbit_refit.caveat || '')}</p>`);
    }
    if (sc) {
      const files = [...new Set((sc.precoveries || []).filter(p => /potential precovery/.test(p.classification || '')).map(p => p.file).filter(f => /^known-.*\.json$/.test(f || '')))];
      const recs = (await Promise.all(files.map(f => this.load(`data/api/precovery/${f}`).then(d => d && [f, d])))).filter(Boolean);
      const arc = o => o?.first_obs && o?.last_obs ? (Date.parse(o.last_obs) - Date.parse(o.first_obs)) / 86400000 : NaN;
      const ext = (d) => { const e = d.summary?.epoch, f = d.orbit?.first_obs; return e && f ? (Date.parse(f) - Date.parse(e)) / 86400000 : NaN; };
      const W = 520, rowH = 16, min = Math.min(...recs.map(([, d]) => Date.parse(d.summary?.epoch || d.orbit?.first_obs)).filter(Number.isFinite)), max = Math.max(...recs.map(([, d]) => Date.parse(d.orbit?.last_obs)).filter(Number.isFinite));
      const X = t => 150 + (t - min) / (max - min) * (W - 160);
      const svg = recs.length && Number.isFinite(min) && Number.isFinite(max) ? `<figure class="rs-traj"><svg viewBox="0 0 ${W} ${recs.length * rowH + 20}" class="arc-plot" role="img" aria-label="Recorded orbit arcs and precovery epochs">${recs.map(([f, d], i) => { const y = i * rowH + 10, o = d.orbit || {}, e = Date.parse(d.summary?.epoch); return `<g data-go="precovery=${esc(f)}"><text x="0" y="${y + 4}">${esc(String(d.target).slice(0, 22))}</text>${o.first_obs ? `<line x1="${X(Date.parse(o.first_obs))}" x2="${X(Date.parse(o.last_obs))}" y1="${y}" y2="${y}" class="arc"/>` : ''}${Number.isFinite(e) ? `<circle cx="${X(e)}" cy="${y}" r="3" class="pre"><title>${esc(d.summary.epoch)} potential precovery (unconfirmed)</title></circle>` : ''}</g>`; }).join('')}<text x="150" y="${recs.length * rowH + 18}">${new Date(min).getUTCFullYear()}</text><text x="${W}" y="${recs.length * rowH + 18}" text-anchor="end">${new Date(max).getUTCFullYear()}</text></svg><figcaption>Line: the observation arc of the JPL orbit as recorded in each precovery file. Dot: the potential precovery epoch (unconfirmed).</figcaption></figure>` : '';
      h += sect('Orbit arcs behind the potential precoveries', `${recs.length} precovery files · JPL SBDB orbit metadata`, `${svg}<div class="nw-scroll"><table class="rs-t nw-t"><thead><tr><th>target</th><th>precovery epoch</th><th>JPL first obs.</th><th>last obs.</th><th class="r">obs. used</th><th class="r">arc d</th><th class="r">earlier by d</th><th>condition code</th><th>solution date</th></tr></thead><tbody>${recs.map(([f, d]) => `<tr data-go="precovery=${esc(f)}" class="click"><td class="mono">${esc(d.target)}</td><td class="mono">${esc(d.summary?.epoch ?? DASH)}</td><td class="mono">${esc(d.orbit?.first_obs ?? DASH)}</td><td class="mono">${esc(d.orbit?.last_obs ?? DASH)}</td><td class="mono r">${n(d.orbit?.n_obs_used)}</td><td class="mono r">${n(arc(d.orbit))}</td><td class="mono r">${n(ext(d))}</td><td class="mono">${esc(d.orbit?.condition_code ?? DASH)}</td><td class="mono">${esc(d.orbit?.soln_date ?? DASH)}</td></tr>`).join('')}</tbody></table></div><p class="rs-note">The precovery files record orbit metadata, not orbital elements, so no orbit is drawn for them.</p>`);
    }
    return h;
  }
}
