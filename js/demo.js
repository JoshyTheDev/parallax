// Public demonstration pages (demo/overlay): Overview, Historical precoveries, Unidentified candidates and Orbits,
// plus hash routing to the production Science panel and Research drawer. Display only: every figure comes from a
// recorded file under data/, and the wording of categories and limitations comes from data/api/guide.json.
// Labels are never upgraded and categories are never merged. The confirmed-discovery count is always 0.
import { get } from './api.js';
import * as F from './fmt.js';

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
const PAGES = { overview: 'Overview', precovery: 'Historical precoveries', candidates: 'Unidentified candidates', orbits: 'Orbits' };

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
    if (boot && !h.has('t') && !h.has('g') && ![...h.keys()].some(k => !['f', 'm'].includes(k))) { this.show('overview'); return true; }
    if (!raw) { if (boot) { this.show('overview'); return true; } this.closeAll(); return false; }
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
    if (!body.dataset.done) {
      ld.classList.add('on'); body.innerHTML = '<p class="rs-state">Reading recorded files…</p>';
      try { body.innerHTML = await this[`p_${k}`](); body.dataset.done = '1'; }
      catch (e) { body.innerHTML = `<p class="rs-state err">This page could not be built from the recorded files: <span class="mono">${esc(e.message)}</span>.</p>`; }
      ld.classList.remove('on');
    }
    if (arg) this.focus(el, arg);
  }
  focus(el, id) {
    const row = el.querySelector(`[data-key="${CSS.escape(id)}"]`);
    if (!row) return;
    el.querySelectorAll('.dp-hit').forEach(x => x.classList.remove('dp-hit'));
    row.classList.add('dp-hit'); row.scrollIntoView({ block: 'center' });
    if (row.dataset.pre) this.expandPre(row);
  }
  onClick(e) {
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

  /* ── overview ── */
  async p_overview() {
    const { guide, sc } = await this.common();
    let h = `<div class="dp-intro"><h2>${esc(guide.title || 'Parallax public demonstration')}</h2><p>${esc(guide.intro || 'A read-only demonstration of the Parallax interface with recorded research data.')}</p>
      <p class="dim">${esc(guide.playback_note || '')} <a href="live.html">Open the recorded replay</a>.</p></div>`;
    if (sc) {
      const s = this.stats(sc), C = s.C, K = s.K, cat = id => this.cat(guide, id)?.label;
      const tile = (label, value, note, cls = '', go = '') => `<div class="${cls}"${go ? ` data-go="${go}" role="link" tabindex="0"` : ''}><span class="lbl">${esc(label)}</span><b class="mono">${value}</b><span class="dim">${note}</span></div>`;
      h += sect('Search statistics', `snapshot ${esc(new Date(sc.generated * 1000).toISOString().slice(0, 16).replace('T', ' '))} UTC`, `<div class="nw-status sc-tiles dp-tiles">
        ${tile('Field-nights searched', n(s.ps1.reduce((a, [, f]) => a + f.groups, 0)), `${s.ps1.map(([k]) => esc(k)).join(', ')} · plus ${n(s.img.reduce((a, [, f]) => a + f.groups, 0))} image fields`, '', 'performance')}
        ${tile('Tracklets kept', n(s.kept), `${n(s.area, 1)} deg² of fields, overlaps included`, '', 'performance')}
        ${tile('Known recoveries', n(K.unique_objects), `known objects · ${n(K.tracklets)} tracklets · not discoveries`, 'cat-known', 'science')}
        ${tile('Rejected linkages', n(sc.rejected_linkages), 'kept as evidence and negative controls', '', 'science')}
        ${tile('Potential precoveries (unconfirmed)', n(s.pre.length), 'list entries · one object can have several', 'cat-prelim', 'precovery')}
        ${tile('Credible unidentified candidates', n(C.credible), `distinct · of ${n(C.count)} unidentified tracklets listed · ${n(C.strong)} strong`, 'cat-prelim', 'candidates')}
        ${tile('Image-confirmed', n(C.image_confirmed), `of ${n(C.count)} unidentified tracklets listed`, 'cat-prelim', 'candidates')}
        ${tile('Confirmed discoveries', '0', esc(guide.discoveries?.text || 'Manual review only.'), 'cat-confirmed')}
      </div><p class="rs-note">${esc(sc.note)}</p>`);
    } else h += '<p class="rs-state err">The recorded science summary is not in the public demonstration.</p>';
    const go = (hash, title, text) => `<a class="dp-card" href="${hash}"${hash.startsWith('#') ? ` data-go="${hash.slice(1)}"` : ''}><b>${esc(title)}</b><span>${esc(text)}</span></a>`;
    h += sect('Explore', '', `<div class="dp-cards">
      ${go('live.html', 'Live Research replay', 'Recorded activity from 04:30 to 18:41 UTC, on a demonstration clock')}
      ${go('#science', 'Scientific results', 'Known recoveries, candidates, precoveries and rejected linkages')}
      ${go('#precovery', 'Historical precoveries', 'Asteroid 764647 and the other potential precoveries')}
      ${go('#candidates', 'Unidentified candidates', 'The candidate list, its evidence and the credible definition')}
      ${go('#orbits', 'Orbits', 'Recorded orbit fits and the arcs behind the precoveries')}
      ${go('#coverage', 'Coverage', 'Sky regions searched, drawn on the sky map')}
      ${go('#performance', 'Research performance', 'Catalogue-first and image-first searches, throughput and archive requests')}
      <button class="dp-card" type="button" data-close-all><b>Workspace</b><span>Sky map, blink comparator and tracklet inspector</span></button></div>`);
    if ((guide.examples || []).length) h += sect('Examples', '', `<div class="dp-ex">${guide.examples.map(x => `<article><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p><p class="dp-refs">${(x.refs || []).map(r => this.refLink(r)).join(' ')}</p></article>`).join('')}</div>`);
    if ((guide.categories || []).length) h += sect('Categories', 'kept separate; labels are never upgraded', `<dl class="dp-cats">${guide.categories.map(c => `<div><dt>${esc(c.label)}</dt><dd>${esc(c.meaning)}</dd></div>`).join('')}<div><dt>Confirmed discovery</dt><dd>${esc(guide.discoveries?.text || '')} Count: 0.</dd></div></dl>`);
    if ((guide.limitations || []).length) h += sect('Limitations', '', `<ul class="dp-list">${guide.limitations.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    h += sect('About this demonstration', '', `<p class="rs-note">Static files only: nothing is sent to a server, and searches, exports and submissions are disabled. The sky map is drawn locally from the recorded footprints, without survey background images. Survey data: Pan-STARRS1 DR2 and the Zwicky Transient Facility (ZTF, served by IRSA, operated by Caltech/IPAC for NASA). Fonts: IBM Plex, SIL Open Font License (fonts/OFL.txt).</p>`);
    return h;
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
    return `<article class="dp-case"><h3><span class="cb ${/precovery/i.test(c.label) ? 'warn' : 'info'}">${esc(c.label)}</span> <span class="mono">${esc(c.epoch_utc)}</span></h3>
      ${img ? `<figure><img src="${esc(img)}" alt="Derived animation of the recorded detections of ${esc(c.epoch_utc)}" loading="lazy" onerror="this.closest('figure').outerHTML='<p class=&quot;rs-note&quot;>We would have too many GIFs for GitHub to store, so we only teased a few.</p>'"><figcaption>${esc(c.epoch_utc)} · ${n(c.detections)} detections over ${n(c.span_minutes, 1)} min · ${esc(ic.version || '')} image check: ${human(ic.verdict)}</figcaption></figure>` : ''}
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
