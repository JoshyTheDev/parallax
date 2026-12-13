// Phase 2 research workspace drawer (docs/phase2/UI_API.md).
// Public demonstration copy (demo/overlay): no commissioning tab, no exports or ADES files, no queueing (no POST).
// Adds a Performance tab that reads the recorded science summary and research summary.
// Display only: every coordinate, residual, trajectory and area comes from the API.
// No orbital mechanics, no fixture data. 404/empty/failure are rendered as substantive states.
import { get } from './api.js';
import * as F from './fmt.js';

const { esc, DASH } = F;
const LS_VISIT = 'parallax.lastVisit';
const LS_TAB = 'parallax.research.tab';
const TABS = [
  ['summary', 'Overnight'], ['coverage', 'Coverage'], ['inv', 'Investigations'],
  ['assoc', 'Associations'], ['orbits', 'Orbits'], ['precovery', 'Historical'], ['perf', 'Performance'],
];
const enc = encodeURIComponent;
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { } };
const mono = v => `<span class="mono">${esc(v ?? DASH)}</span>`;
const kv = rows => `<dl class="rs-kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v ?? F.missing('field absent in API response')}</dd>`).join('')}</dl>`;
const tsUnix = t => F.fin(t) ? new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : (t ? esc(t) : DASH);
const when = t => typeof t === 'number' ? tsUnix(t) : esc(t ?? DASH);
const raw = (o, label = 'raw JSON') => `<details class="rs-raw"><summary>${label}</summary><pre class="mono">${esc(JSON.stringify(o, null, 2))}</pre></details>`;
const list = a => Array.isArray(a) ? a : [];

function failState(e, what) {
  if (e?.status === 404) return `<p class="rs-state info">${esc(what)}: not in the public demonstration. Nothing is shown in its place.</p>`;
  return `<p class="rs-state err">${esc(what)} request failed: <span class="mono">${esc(e?.message || String(e))}</span>. No data substituted.</p>`;
}
const empty = t => `<p class="rs-state">${esc(t)}</p>`;

export class Research {
  constructor({ atlas, onTracklet }) {
    this.atlas = atlas; this.onTracklet = onTracklet;
    this.tab = TABS.some(t => t[0] === lsGet(LS_TAB)) ? lsGet(LS_TAB) : 'summary';
    this.cache = {}; this.cov = null; this.covJD = null; this.open = false;
    this.build();
  }
  get since() { const v = +lsGet(LS_VISIT); return Number.isFinite(v) && v > 0 ? v : null; }
  build() {
    document.body.insertAdjacentHTML('beforeend', `
<aside class="rs" id="rs" hidden aria-label="Research workspace">
  <div class="ph"><span class="ph-l">Research</span><span class="ph-c mono" id="rs-since"></span>
    <span class="ph-r"><button class="ib" id="rs-reload" type="button" title="Reload tab">↻</button><button class="ib" id="rs-x" type="button" title="Close (R) · acknowledges visit">×</button></span></div>
  <nav class="rs-tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-rt="${k}" type="button">${l}</button>`).join('')}</nav>
  <div class="loadline" id="rs-load"></div>
  <div class="rs-body" id="rs-body"></div>
</aside>`);
    document.querySelector('.topbar #open-search')?.insertAdjacentHTML('beforebegin', '<button class="btn" id="open-research" type="button" title="Research workspace (R)">Research<span class="mono rs-n" id="rs-n"></span></button>');
    this.el = document.getElementById('rs'); this.body = document.getElementById('rs-body');
    document.getElementById('open-research').onclick = () => this.toggle();
    document.getElementById('rs-x').onclick = () => this.close();
    document.getElementById('rs-reload').onclick = () => { delete this.cache[this.tab]; this.render(); };
    this.el.querySelector('.rs-tabs').onclick = e => { const b = e.target.closest('[data-rt]'); if (b) this.setTab(b.dataset.rt); };
    this.body.addEventListener('click', e => this.onClick(e));
    this.body.addEventListener('input', e => { if (e.target.id === 'cov-jd') this.onSlider(e.target); });
    this.peekSummary();
  }
  toggle() { this.open ? this.close() : this.show(); }
  show(tab) { if (tab && TABS.some(t => t[0] === tab)) { this.tab = tab; lsSet(LS_TAB, tab); } this.open = true; this.el.hidden = false; document.body.classList.add('rs-open'); this.el.classList.toggle('wide', ['orbits', 'perf', 'precovery'].includes(this.tab)); return this.render(); }
  close() {
    // Closing the drawer is the intentional acknowledgement that updates "since last visit".
    this.open = false; this.el.hidden = true; document.body.classList.remove('rs-open');
    lsSet(LS_VISIT, String(Math.floor(Date.now() / 1000)));
    this.atlas.setResearch?.(null); this.cache.summary = null; this.peekSummary();
  }
  setTab(k) { this.tab = k; lsSet(LS_TAB, k); this.el.classList.toggle('wide', ['orbits', 'perf', 'precovery'].includes(k)); if (k !== 'coverage' && k !== 'assoc') this.atlas.setResearch?.(null); this.render(); }
  async load(key, url) {
    if (this.cache[key]) return this.cache[key];
    const ld = document.getElementById('rs-load'); ld.classList.add('on');
    try { this.cache[key] = { data: await get(url) }; } catch (e) { this.cache[key] = { err: e }; }
    finally { ld.classList.remove('on'); }
    return this.cache[key];
  }
  async peekSummary() {
    // Badge: only an actual count from the server; nothing when unavailable.
    const n = document.getElementById('rs-n');
    try {
      const s = await get(`/api/research/summary${this.since ? `?since=${this.since}` : ''}`);
      // Categories overlap, so never sum them: show only the server's new_tracklets count.
      const c = s?.counts_since ?? s?.since_counts ?? s?.counts;
      const nt = c?.new_tracklets;
      n.innerHTML = F.fin(nt) && nt > 0 ? ` ${nt}<span class="rs-nl"> new trk</span>` : '';
      n.parentElement.title = F.fin(nt) ? `Research workspace (R) · ${nt} new tracklets since ${this.since ? tsUnix(this.since) : 'first visit'} (server count)` : 'Research workspace (R)';
    } catch { n.textContent = ''; }
  }
  async render() {
    if (!this.open) return;
    this.el.querySelectorAll('[data-rt]').forEach(b => b.setAttribute('aria-selected', b.dataset.rt === this.tab));
    document.getElementById('rs-since').textContent = this.since ? `since last visit ${tsUnix(this.since)}` : 'no previous visit recorded';
    const tab = this.tab;
    this.body.innerHTML = '';
    const html = await this[`r_${tab}`]();
    if (this.tab === tab) this.body.innerHTML = html;
  }

  /* ── overnight summary ── */
  async r_summary() {
    const r = await this.load('summary', `/api/research/summary${this.since ? `?since=${this.since}` : ''}`);
    if (r.err) return failState(r.err, 'Summary');
    const s = r.data || {};
    const c = s.counts_since ?? s.since_counts ?? s.counts ?? {};
    let h = `<h4 class="rs-h">Since ${this.since ? tsUnix(this.since) : 'first visit'}</h4>`;
    const ck = Object.entries(c);
    h += ck.length ? `<table class="rs-t"><tbody>${ck.map(([k, v]) => `<tr><td>${esc(k.replace(/_/g, ' '))}</td><td class="mono r">${F.fin(v) ? v : esc(v ?? DASH)}</td></tr>`).join('')}</tbody></table>` : empty('Server returned no counts.');
    const cats = s.categories ?? {};
    const catRows = Array.isArray(cats) ? cats.map(x => [x?.category, x?.state, x?.count]) : Object.entries(cats).map(([k, v]) => [k, null, v]);
    if (catRows.length) h += `<h4 class="rs-h">Activity by category</h4><table class="rs-t"><thead><tr><th>category</th><th>state</th><th class="r">count</th></tr></thead><tbody>${catRows.map(([c, st, n]) => `<tr><td>${esc(c ?? DASH)}</td><td class="mono">${esc(st ?? DASH)}</td><td class="mono r">${esc(typeof n === 'object' ? JSON.stringify(n) : (n ?? DASH))}</td></tr>`).join('')}</tbody></table>`;
    if (s.scientific_status) h += `<p class="rs-sub">scientific status ${mono(s.scientific_status)}</p>`;
    if (s.caveat) h += `<p class="rs-note warn">${esc(s.caveat)}</p>`;
    const lim = s.limits ?? s.resource_bounds ?? s.resources;
    if (lim && typeof lim === 'object') h += `<h4 class="rs-h">Resource bounds</h4>${kv(Object.entries(lim).map(([k, v]) => [k.replace(/_/g, ' '), mono(typeof v === 'object' ? JSON.stringify(v) : v)]))}`;
    const rp = list(s.recent_processing ?? s.recent);
    h += `<h4 class="rs-h">Recent processing</h4>` + (rp.length ? `<div class="rs-log mono">${rp.slice(0, 40).map(x => `<div>${when(x.created ?? x.time)} · ${esc(x.stage ?? x.kind ?? '')} ${esc(x.message ?? x.id ?? '')}</div>`).join('')}</div>` : empty('No processing recorded in this window.'));
    if (s.commissioning_gate != null) h += `<h4 class="rs-h">Commissioning gate</h4>${typeof s.commissioning_gate === 'object' ? kv(Object.entries(s.commissioning_gate).map(([k, v]) => [k, mono(typeof v === 'object' ? JSON.stringify(v) : v)])) : mono(s.commissioning_gate)}`;
    h += `<p class="rs-note">Counts are from the recorded snapshot of 12 December 2026 and cover the whole record; the demonstration does not filter them by visit. "Last visit" is stored in this browser only.</p>`;
    return h + raw(s, 'raw summary JSON');
  }

  /* ── coverage playback ── */
  async r_coverage() {
    const r = await this.load('coverage', '/api/research/coverage');
    if (r.err) { this.atlas.setResearch?.(null); return failState(r.err, 'Coverage'); }
    const d = r.data || {}; const regs = list(d.regions);
    this.cov = regs;
    const jds = regs.flatMap(g => [g.jd_start, g.jd_end]).filter(F.fin);
    const sm = d.summary || {};
    this.covSum = sm;
    let h = `<h1 class="research-title">Search coverage</h1><p class="research-finding">Explore the sky regions searched in this recorded run. Coverage is an estimate from recorded image footprints, not a completeness claim.</p><h4 class="rs-h">Recorded sky coverage</h4><div id="cov-sum">${this.covSumHtml(sm, null)}</div>`;
    return this.coverageRest(h, d, regs, jds);
  }
  covSumHtml(sm, jd) {
    return `<p class="rs-sub">${jd == null ? 'all time' : `observed before JD ${F.num(jd, 4)} (server-filtered)`}</p>` + kv([
      ['unique cells', mono(sm.unique_cells)], ['repeated cells', mono(sm.repeated_cells)],
      ['cell area', F.fin(sm.cell_area_sqdeg) ? `${mono(sm.cell_area_sqdeg.toPrecision(4))}<span class="u"> deg²</span>` : null],
      ['est. unique area', F.fin(sm.estimated_unique_sqdeg) ? `${mono(sm.estimated_unique_sqdeg.toFixed(3))}<span class="u"> deg²</span>` : null],
      ['nside', mono(sm.nside)], ['method', mono(sm.method)],
    ]);
  }
  coverageRest(h, d, regs, jds) {
    h += `<p class="rs-note warn">HEALPix estimate: area = count of cells whose centres fall in observed footprints × cell area. Approximate; not an exact survey area.</p>`;
    if (!regs.length) { this.atlas.setResearch?.(null); return h + empty('No coverage regions recorded yet.'); }
    if (jds.length) {
      const lo = Math.min(...jds), hi = Math.max(...jds);
      if (this.covJD == null || this.covJD < lo || this.covJD > hi) this.covJD = hi;
      h += `<label class="rs-slider"><span class="lbl">observed before</span><input type="range" id="cov-jd" min="${lo}" max="${hi}" step="any" value="${this.covJD}"><b class="mono" id="cov-jd-v"></b></label>`;
    }
    h += `<div id="cov-tbl"></div><p class="rs-note">Regions drawn on the sky atlas as dashed polygons (measured footprints from server). Rows sharing a visit key are reanalysis versions of one visit, not distinct visits.</p>`;
    queueMicrotask(() => this.drawCov());
    return h;
  }
  onSlider(el) {
    this.covJD = +el.value; this.drawCov();
    // Area is never computed in the UI: re-fetch the server's HEALPix summary for this cutoff.
    clearTimeout(this.covT);
    const jd = this.covJD, box = document.getElementById('cov-sum');
    if (box) box.style.opacity = '.55';
    this.covT = setTimeout(async () => {
      const max = el.max != null ? +el.max : null;
      try {
        // The public demonstration stores only the all-time HEALPix summary; the area is never recomputed in the browser.
        const d = this.cache.coverage?.data;
        if (this.covJD !== jd) return;
        const b = document.getElementById('cov-sum');
        if (b) { b.innerHTML = this.covSumHtml(d?.summary || {}, null) + (jd < max ? '<p class="rs-note">Area for an earlier cutoff is not in the public demonstration; the all-time recorded estimate is shown. The polygons and table follow the slider.</p>' : ''); b.style.opacity = ''; }
      } catch (e) { const b = document.getElementById('cov-sum'); if (b) { b.innerHTML = failState(e, 'Coverage area') + `<p class="rs-note">Area shown is unavailable for this cutoff; polygons still filter locally.</p>`; b.style.opacity = ''; } }
    }, 350);
  }
  drawCov() {
    const regs = (this.cov || []).filter(g => this.covJD == null || !F.fin(g.jd_start) || g.jd_start <= this.covJD);
    const v = document.getElementById('cov-jd-v'); if (v) v.textContent = `JD ${F.num(this.covJD, 4)} · ${F.isot(this.covJD)}`;
    const visits = new Map(); for (const g of regs) { const k = g.visit_key ?? g.id; visits.set(k, (visits.get(k) || 0) + 1); }
    const tb = document.getElementById('cov-tbl');
    if (tb) tb.innerHTML = `<p class="mono rs-sub">${regs.length} regions · ${visits.size} distinct visits</p><table class="rs-t"><thead><tr><th>region</th><th>JD start</th><th>visit</th><th>alg</th><th class="r">trk</th></tr></thead><tbody>${regs.slice(-200).reverse().map(g => `<tr><td class="mono">${esc(g.id)}</td><td class="mono">${F.num(g.jd_start, 4)}</td><td class="mono" title="${visits.get(g.visit_key ?? g.id) > 1 ? 'reanalysed visit (multiple versions)' : 'single version'}">${esc(g.visit_key ?? DASH)}${visits.get(g.visit_key ?? g.id) > 1 ? ' ↻' : ''}</td><td class="mono">${esc(g.algorithm ?? DASH)}</td><td class="mono r">${esc(g.tracklet_count ?? DASH)}</td></tr>`).join('')}</tbody></table>`;
    this.atlas.setResearch?.({ regions: regs.map(g => g.footprint).filter(fp => Array.isArray(fp) && fp.length >= 3) });
  }

  /* ── investigations ── */
  async r_inv() {
    const r = await this.load('inv', '/api/research/investigations');
    if (r.err) return failState(r.err, 'Investigations');
    const L = list(r.data?.investigations ?? r.data);
    let h = `<p class="rs-note">Priority is an interpretable ranking for review order, not a probability.</p>`;
    if (!L.length) return h + empty('No investigations queued or recorded.');
    h += `<table class="rs-t click"><thead><tr><th>id</th><th>target</th><th>kind</th><th>state</th><th class="r">prio</th><th>updated</th></tr></thead><tbody>${L.map(x => `<tr data-inv="${esc(x.id)}"><td class="mono">${esc(x.id)}</td><td class="mono">${esc(x.target_id ?? DASH)}</td><td>${esc(x.kind ?? DASH)}</td><td class="mono">${esc(x.state ?? DASH)}</td><td class="mono r">${esc(x.priority ?? DASH)}</td><td class="mono">${when(x.updated)}</td></tr>`).join('')}</tbody></table><div id="inv-detail"></div>`;
    return h;
  }
  async invDetail(id) {
    const box = document.getElementById('inv-detail'); if (!box) return;
    box.innerHTML = '<div class="loadline on"></div>';
    let d; try { d = await get(`/api/research/investigations/${enc(id)}`); } catch (e) { box.innerHTML = failState(e, 'Investigation'); return; }
    const res = d.result || {};
    let h = `<h4 class="rs-h">Investigation ${mono(d.id)}</h4>` + kv([['target', this.trkLink(d.target_id)], ['kind', mono(d.kind)], ['state', mono(d.state)], ['priority', mono(d.priority)], ['created', when(d.created)], ['updated', when(d.updated)]]);
    for (const [k, lbl] of [['quality_checks', 'Quality checks'], ['catalogue_status', 'Catalogue status'], ['archive_attempts', 'Archive attempts'], ['uncertainty', 'Uncertainty'], ['uncertainty_explanations', 'Uncertainty']]) {
      if (res[k] != null) h += `<h4 class="rs-h">${lbl}</h4>${this.anyView(res[k])}`;
    }
    const sup = list(res.supporting_tracklets);
    if (sup.length) h += `<h4 class="rs-h">Supporting tracklets</h4><div class="rs-ids">${sup.map(t => this.trkLink(typeof t === 'object' ? t.id : t)).join(' ')}</div>`;
    const hist = list(d.history);
    h += `<h4 class="rs-h">History</h4>` + (hist.length ? `<div class="rs-log mono">${hist.slice().reverse().map(x => `<div>${when(x.created)} · <b>${esc(x.stage)}</b> ${esc(x.message ?? '')}${x.evidence ? ` <span class="dim">${esc(typeof x.evidence === 'object' ? JSON.stringify(x.evidence) : x.evidence)}</span>` : ''}</div>`).join('')}</div>` : empty('No history rows.'));
    const tasks = list(d.tasks);
    if (tasks.length) h += `<h4 class="rs-h">Tasks</h4>${this.anyView(tasks)}`;
    if (d.target_id) h += this.exports(d.target_id);
    box.innerHTML = h + raw(d);
  }

  /* ── associations ── */
  async r_assoc() {
    const r = await this.load('assoc', '/api/research/associations');
    if (r.err) return failState(r.err, 'Associations');
    const L = list(r.data?.associations ?? r.data);
    let h = `<p class="rs-note warn">Cross-night associations are hypotheses linking separate tracklets. They are never merged into one identity automatically.</p>`;
    if (!L.length) return h + empty('No cross-night association hypotheses.');
    h += `<table class="rs-t click"><thead><tr><th>id</th><th>members</th><th>state</th><th class="r">span d</th><th>method</th></tr></thead><tbody>${L.map(a => `<tr data-assoc="${esc(a.id)}"><td class="mono">${esc(a.id)}</td><td class="mono">${list(a.members).length}</td><td class="mono">${esc(a.state ?? DASH)}</td><td class="mono r">${F.num(a.result?.time_span_days, 2)}</td><td class="mono">${esc(a.result?.method ?? DASH)}</td></tr>`).join('')}</tbody></table><div id="assoc-detail"></div>`;
    return h;
  }
  assocDetail(id) {
    const a = list(this.cache.assoc?.data?.associations ?? this.cache.assoc?.data).find(x => String(x.id) === id); if (!a) return;
    const res = a.result || {};
    let h = `<h4 class="rs-h">Association ${mono(a.id)}</h4>` + kv([['state', mono(a.state)], ['method', mono(res.method)], ['observer', mono(res.observer)], ['time span', F.fin(res.time_span_days) ? `${mono(res.time_span_days.toFixed(3))}<span class="u"> d</span>` : null], ['reason', res.reason ? esc(res.reason) : null]]);
    h += `<h4 class="rs-h">Member tracklets</h4><div class="rs-ids">${list(a.members).map(t => this.trkLink(t)).join(' ')}</div>`;
    if (res.residuals != null) h += `<h4 class="rs-h">Residuals</h4>${this.anyView(res.residuals)}`;
    const comp = list(res.competing);
    h += `<h4 class="rs-h">Competing hypotheses</h4>` + (comp.length ? this.anyView(comp) : empty('None reported.'));
    const pos = list(res.positions).filter(p => F.fin(p.ra) && F.fin(p.dec));
    if (pos.length) h += `<p class="rs-note">${pos.length} server positions drawn on the sky atlas (amber dashed, hypothesis).</p>`;
    this.atlas.setResearch?.({ positions: pos });
    document.getElementById('assoc-detail').innerHTML = h + raw(a);
  }

  /* ── orbits ── */
  async r_orbits() {
    const r = await this.load('orbits', '/api/research/orbits');
    if (r.err) return failState(r.err, 'Orbits');
    const L = list(r.data?.orbits ?? r.data);
    let h = `<p class="rs-note">Orbit status comes from the backend solver. The UI draws a trajectory only when the server marks it validated and supplies coordinates; it never computes one.</p>`;
    if (!L.length) return h + empty('No orbit constraint records.');
    return h + L.map(o => this.orbitView(o)).join('');
  }
  orbitView(o) {
    const res = o.result || {};
    const traj = list(res.trajectory_xyz_au);
    const drawable = res.validated === true && traj.length >= 2;
    const tone = { preliminary: 'warn', rejected: 'err', solver_unavailable: 'err', insufficient_constraints: 'info' }[o.status] || '';
    let h = `<section class="rs-orb"><h4 class="rs-h">Orbit ${mono(o.id)} · assoc ${mono(o.association_id)} · <span class="cb ${tone}">${esc(o.status ?? DASH)}</span></h4>`;
    h += kv([['validated', mono(String(res.validated ?? DASH))], ['observation span', F.fin(res.observation_span_days ?? res.time_span_days) ? `${mono((res.observation_span_days ?? res.time_span_days).toFixed(3))}<span class="u"> d</span>` : null], ['n observations', mono(res.n_observations ?? res.n_obs)], ['reason', res.reason ? esc(res.reason) : null], ['requirements', res.requirements ? esc(typeof res.requirements === 'object' ? JSON.stringify(res.requirements) : res.requirements) : null]]);
    const el = res.raw?.elements || res.fit?.elements || res.elements;
    if (drawable) h += this.trajSvg(traj);
    else if (el && F.fin(el.a) && F.fin(el.e)) h += this.elementsView(el, o.status);
    if (!drawable) h += `<p class="rs-state ${tone}">No orbit drawn: ${res.validated !== true ? 'result not validated by server' : 'server supplied no trajectory coordinates'}${o.status === 'insufficient_constraints' ? ' — observations under-constrain the solution' : ''}.</p>`;
    return h + raw(o) + '</section>';
  }
  trajSvg(traj) {
    // Pure plot of server-supplied heliocentric x/y (AU); no propagation or geometry added.
    const pts = traj.map(p => Array.isArray(p) ? p : [p.x, p.y]).filter(p => F.fin(p[0]) && F.fin(p[1]));
    if (pts.length < 2) return empty('Trajectory present but not numeric; not drawn.');
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sp = Math.max(x1 - x0, y1 - y0) || 1, W = 260, pad = 10;
    const P = p => `${(pad + (p[0] - x0) / sp * (W - 2 * pad)).toFixed(1)},${(W - pad - (p[1] - y0) / sp * (W - 2 * pad)).toFixed(1)}`;
    return `<figure class="rs-traj"><svg viewBox="0 0 ${W} ${W}" width="${W}" height="${W}"><rect x="0.5" y="0.5" width="${W - 1}" height="${W - 1}" class="fr"/><polyline points="${pts.map(P).join(' ')}"/></svg><figcaption class="mono">server trajectory_xyz_au · x/y projection · ${pts.length} pts · span ${sp.toPrecision(3)} AU</figcaption></figure>`;
  }

  /* ── targeted historical / precovery ── */
  async r_precovery() {
    const r = await this.load('precovery', '/api/research/precovery');
    if (r.err) return failState(r.err, 'Historical search');
    const L = list(r.data?.investigations ?? r.data?.precovery ?? r.data);
    let h = `<p class="rs-note warn">Targeted historical searches look for a known target in archival data. They are separate from blind detections. A failed or insufficient search is not evidence of novelty.</p>`;
    if (!L.length) return h + empty('No targeted historical investigations.');
    return h + L.map(x => this.histView(x)).join('');
  }
  histView(x) {
    const res = x.result || {};
    // List rows carry `status`; detail rows `state`. Feature-detect both.
    const st = x.state ?? x.status ?? res.classification;
    const cls = res.classification ?? x.status;
    const tone = /recovered/.test(cls ?? '') ? 'ok' : /fail|error|unavailable/.test(cls ?? '') ? 'err' : /insufficient|no_/.test(cls ?? '') ? 'warn' : 'info';
    const pc = res.published_comparison;
    const pcHtml = pc && typeof pc === 'object'
      ? `${mono(pc.status)}${F.fin(pc.record_count) ? ` · ${mono(pc.record_count)} published records` : ''}${list(pc.measurements).length ? ` · ${list(pc.measurements).map(m => `${mono(F.isot(m.jd))}: ${list(m.published_matches).length ? `<b>${list(m.published_matches).length} matching</b>` : 'no matching published record'}`).join('; ')}` : ''}${pc.caveat ? `<br><span class="rs-note warn">${esc(pc.caveat)}</span>` : ''}`
      : (pc ?? res.published_comparison_status) != null ? mono(pc ?? res.published_comparison_status) : null;
    let h = `<section class="rs-orb"><h4 class="rs-h">Target ${mono(res.target_identity ?? x.target_id)} · <span class="cb ${tone}">${esc(cls ? F.human(cls) : DASH)}</span></h4>` + kv([
      ['investigation', mono(x.id)], ['state', mono(st)], ['search mode', mono(res.search_mode)],
      ['discovery date', res.discovery_date ? `${mono(res.discovery_date)} ${res.discovery_date_verified === true ? '<span class="cb ok">verified</span>' : '<span class="cb warn">unverified</span>'}` : (res.discovery_date_verified != null ? `${DASH} · verified ${mono(String(res.discovery_date_verified))}` : null)],
      ['observation dates', list(res.observation_dates).length ? mono(list(res.observation_dates).join(', ')) : null],
      ['published comparison', pcHtml],
      ['reason', res.reason ? esc(res.reason) : null],
    ]);
    const ms = list(res.measurements);
    if (ms.length) h += `<h4 class="rs-h">Measurements</h4><table class="rs-t"><thead><tr><th>UTC</th><th class="r">Δeph″</th><th class="r">σ″</th><th class="r">mag</th><th class="r">SNR</th><th>obs</th></tr></thead><tbody>${ms.map(m => `<tr><td class="mono" title="RA ${F.ra(m.ra)} Dec ${F.dec(m.dec)}">${F.isot(m.jd).slice(0, 19).replace('T', ' ')}</td><td class="mono r">${F.num(m.ephemeris_separation_arcsec, 3)}</td><td class="mono r">${F.num(m.sigma_arcsec, 3)}</td><td class="mono r">${F.num(m.mag, 2)}</td><td class="mono r">${F.num(m.snr, 1)}</td><td class="mono">${esc(m.observer ?? DASH)}</td></tr><tr><td colspan="6" class="mono dim">RA ${F.ra(m.ra)} · Dec ${F.dec(m.dec)}</td></tr>`).join('')}</tbody></table><p class="rs-note">Δeph = server-measured separation from the JPL ephemeris prediction.</p>`;
    const ev = list(res.evidence);
    if (ev.length) h += `<h4 class="rs-h">Image evidence</h4><div class="rs-ev">${ev.map(e => {
      const a = e.archive || {};
      const mapped = window.ParallaxDemo?.mapUrl(e.png);
      const png = mapped && String(mapped).startsWith('data/') ? mapped : null;
      return `<figure>${png ? `<a href="${esc(png)}" target="_blank" rel="noopener"><img src="${esc(png)}" alt="Archival cutout for target ${esc(res.target_identity ?? x.target_id)}" loading="lazy"></a>` : '<p class="rs-note">Image not included in the public demonstration; recorded measurements are retained.</p>'}<figcaption class="mono">${esc(a.obsdate ?? '')}${a.filtercode ? ` · ${esc(a.filtercode)}` : ''}${a.exptime ? ` · ${esc(a.exptime)} s` : ''}${a.seeing ? ` · seeing ${F.num(+a.seeing, 2)}″` : ''}${a.maglimit ? ` · lim ${F.num(+a.maglimit, 2)}` : ''}${a.field ? `<br>field ${esc(a.field)} ccd ${esc(a.ccdid ?? DASH)} q ${esc(a.qid ?? DASH)}` : ''}</figcaption><div class="exp">${png ? `<a href="${esc(png)}" target="_blank" rel="noopener">PNG</a>` : ''}${e.source_url ? `<a href="${esc(e.source_url)}" target="_blank" rel="noopener">archive source</a>` : ''}</div></figure>`;
    }).join('')}</div>`;
    else if (res.evidence != null) h += `<h4 class="rs-h">Evidence</h4>${this.anyView(res.evidence)}`;
    return h + raw(x, 'raw investigation JSON') + '</section>';
  }

  /* ── orbit elements (demonstration): a stored solver result drawn as a plain ellipse, never propagated ── */
  elementsView(el, status) {
    const a = el.a, e = el.e, W = 260, c = W / 2;
    const rows = [['a', el.a, 'au', el['a sigma']], ['e', el.e, '', el['e sigma']], ['i', el.i, '°', el['i sigma']], ['Ω (asc. node)', el.asc_node, '°', el['asc_node sigma']], ['ω (arg. perihelion)', el.arg_per, '°', el['arg_per sigma']], ['q', el.q, 'au', el['q sigma']], ['Q', el.Q, 'au', el['Q sigma']], ['rms residual', el.rms_residual, '″', null]];
    const tab = `<table class="rs-t"><tbody>${rows.filter(r => F.fin(r[1])).map(([k, v, u, sg]) => `<tr><td>${esc(k)}</td><td class="mono r">${v.toFixed(4)}${F.fin(sg) ? ` ± ${sg}` : ''}${u ? ` <span class="u">${u}</span>` : ''}</td></tr>`).join('')}</tbody></table>`;
    // In-plane shape only: semi-axes from a and e, rotated by ϖ = Ω + ω. Earth's orbit (1 au) for scale.
    const R = Math.max(a * (1 + e), 1) * 1.1, s = (W / 2 - 8) / R, b = a * Math.sqrt(1 - e * e), rot = ((el.asc_node || 0) + (el.arg_per || 0));
    const svg = `<svg viewBox="0 0 ${W} ${W}" width="${W}" height="${W}" role="img" aria-label="Orbit shape drawn from recorded elements"><rect x="0.5" y="0.5" width="${W - 1}" height="${W - 1}" class="fr"/>
      <circle cx="${c}" cy="${c}" r="${s}" class="ref"/><circle cx="${c}" cy="${c}" r="2.5" class="sun"/>
      <ellipse cx="${c - a * e * s}" cy="${c}" rx="${a * s}" ry="${b * s}" class="orb" transform="rotate(${-rot.toFixed(2)} ${c} ${c})"/>
      <text x="6" y="14">${esc(el.frame || '')} · ${esc(el.epoch_iso || '')}</text><text x="6" y="${W - 6}">grey circle: 1 au</text></svg>`;
    return `<figure class="rs-traj rs-elem">${svg}<figcaption>Shape drawn from the stored ${esc(el.reference || 'solver')} elements (a, e, Ω + ω), projected on the orbital plane. Status <span class="mono">${esc(status ?? DASH)}</span>: an illustration of a stored result, not a validated orbit.</figcaption></figure>${tab}`;
  }

  /* ── performance (demonstration): recorded throughput, method comparison and provider requests ── */
  async r_perf() {
    const [sc, sm] = await Promise.all([this.load('science', '/api/science'), this.load('summary', '/api/research/summary')]);
    if (sc.err) return failState(sc.err, 'Science summary');
    const d = sc.data, F2 = Object.entries(d.fields || {});
    const cat = ([k]) => /catalogue/i.test(k);
    const pct = (a, b) => F.fin(a) && b > 0 ? `${(100 * a / b).toFixed(1)}%` : DASH;
    let h = `<p class="rs-note">Recorded totals from the snapshot of 12 December 2026. Catalogue-first fields link detections from the Pan-STARRS1 DR2 catalogue; image-first fields detect sources in survey images. Areas sum field footprints, including overlaps.</p>`;
    const row = ([k, f]) => `<tr><td>${esc(k)}<br><span class="dim">${cat([k]) ? 'catalogue-first' : 'image-first'}</span></td><td class="mono r">${f.groups}</td><td class="mono r">${F.num(f.area_deg2, 2)}</td><td class="mono r">${f.linked}</td><td class="mono r">${f.kept}</td><td class="mono r">${pct(f.kept, f.linked)}</td><td class="mono r">${f.strong}</td><td class="mono r">${f.rejected}</td></tr>`;
    h += `<h4 class="rs-h">Catalogue-first and image-first searches</h4><table class="rs-t"><thead><tr><th>survey / method</th><th class="r">fields</th><th class="r">deg²</th><th class="r">linked</th><th class="r">kept</th><th class="r">kept share</th><th class="r">strong</th><th class="r">rejected</th></tr></thead><tbody>${[...F2.filter(cat), ...F2.filter(x => !cat(x))].map(row).join('')}</tbody></table>`;
    const K = d.known_recoveries || {};
    if (K.by_survey) h += `<h4 class="rs-h">Known recoveries by survey</h4><table class="rs-t"><tbody>${Object.entries(K.by_survey).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="mono r">${v} tracklets</td></tr>`).join('')}</tbody></table>`;
    const tp = d.throughput_groups_per_hour || [];
    if (tp.length) {
      const keys = [...new Set(tp.flatMap(r => Object.keys(r).filter(k => k !== 'hours_ago')))];
      const W = 400, H = 60, bw = W / tp.length;
      h += `<h4 class="rs-h">Fields processed per hour · last ${tp.length} h before the snapshot</h4>` + keys.map(k => {
        const v = tp.slice().reverse().map(r => r[k] || 0), m = Math.max(1, ...v), tot = v.reduce((a, b) => a + b, 0);
        return `<figure class="rs-traj"><svg viewBox="0 0 ${W} ${H + 12}" class="perf-bars" role="img" aria-label="${esc(k)} fields per hour">${v.map((x, i) => `<rect x="${(i * bw).toFixed(1)}" y="${(H - x / m * H).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${(x / m * H).toFixed(1)}"><title>${x} in hour −${v.length - i}</title></rect>`).join('')}<text x="0" y="${H + 11}">−${v.length} h</text><text x="${W}" y="${H + 11}" text-anchor="end">snapshot</text></svg><figcaption>${esc(k)} · ${tot} fields · peak ${m} per hour</figcaption></figure>`;
      }).join('');
    }
    const P = d.providers || [];
    h += `<h4 class="rs-h">Archive requests as recorded</h4>` + (P.length ? `<table class="rs-t"><thead><tr><th>provider</th><th class="r">requests</th><th class="r">answered</th><th class="r">MB</th><th class="r">s</th><th class="r">s / request</th></tr></thead><tbody>${P.map(p => `<tr><td>${esc(p.provider)}</td><td class="mono r">${p.requests}</td><td class="mono r">${p.ok} <span class="u">(${pct(p.ok, p.requests)})</span></td><td class="mono r">${F.num(p.megabytes, 1)}</td><td class="mono r">${F.num(p.seconds, 0)}</td><td class="mono r">${p.requests ? F.num(p.seconds / p.requests, 2) : DASH}</td></tr>`).join('')}</tbody></table>` : empty('No archive requests recorded.'));
    const s = sm.data;
    if (s?.limits || s?.resource_bounds) h += `<h4 class="rs-h">Resource bounds</h4>${kv(Object.entries({ ...(s.limits || {}), ...(s.resource_bounds || {}) }).map(([k, v]) => [k.replace(/_/g, ' '), mono(v)]))}`;
    if (s?.caveat) h += `<p class="rs-note warn">${esc(s.caveat)}</p>`;
    return h;
  }

  /* ── helpers ── */
  anyView(v) {
    if (v == null) return F.missing('absent');
    if (Array.isArray(v)) return v.length ? `<ul class="rs-ul">${v.map(x => `<li>${this.anyView(x)}</li>`).join('')}</ul>` : empty('none');
    if (typeof v === 'object') return kv(Object.entries(v).map(([k, x]) => [k, typeof x === 'object' && x ? this.anyView(x) : mono(typeof x === 'boolean' ? String(x) : x)]));
    return mono(v);
  }
  trkLink(id) { return id == null ? DASH : `<a href="#t=${enc(id)}" class="mono" data-trk="${esc(id)}">${esc(id)}</a>`; }
  exports() { return `<p class="rs-note">Evidence packages, review files and investigation requests are not available in the public demonstration.</p>`; }
  async onClick(e) {
    const t = e.target.closest('[data-trk]'); if (t) { e.preventDefault(); this.onTracklet(t.dataset.trk); return; }
    const i = e.target.closest('[data-inv]'); if (i) { this.mark(i); this.invDetail(i.dataset.inv); return; }
    const a = e.target.closest('[data-assoc]'); if (a) { this.mark(a); this.assocDetail(a.dataset.assoc); }
  }
  mark(row) { row.parentElement.querySelectorAll('tr').forEach(r => r.classList.toggle('on', r === row)); }
  // Inspector hook: per-tracklet actions for the currently selected tracklet.
  trackletActions(tid) { return tid ? this.exports(tid) : ''; }
}
