// Parallax research workspace: wiring, catalogue, inspector, timeline, status.
// Public demonstration copy (demo/overlay): recorded files only, no polling, no exports, no search, no network page.
import { get } from './api.js';
import * as F from './fmt.js';
import { Atlas } from './atlas.js';
import { Blink } from './blink.js';
import { Research } from './research.js';
import { Science } from './science.js';
import { Demo } from './demo.js';
const mapUrl = u => window.ParallaxDemo ? window.ParallaxDemo.mapUrl(u) : u;
const DEMO_NOTE = 'Not available in the public demonstration.';

const $ = id => document.getElementById(id);
const { esc, DASH } = F;
const S = {
  status: null, health: null, groups: [], tracklets: [], rows: null, obs: [], viewer: {}, unlinked: {},
  sel: null, group: null, frame: 0, mode: 'frame', q: '', cls: '', sort: ['id', 1],
  fresh: { status: 0, data: 0 }, errs: { status: null, data: null }, detail: {},
};
const simple = () => document.documentElement.dataset.view !== 'advanced';
let narrow = matchMedia('(max-width: 767px)').matches;
matchMedia('(max-width: 767px)').addEventListener('change', e => { narrow = e.matches; });

/* ───────── URL hash state ───────── */
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  S.sel = h.get('t') || null; S.group = h.get('g') || null; S.frame = +h.get('f') || 0; S.mode = h.get('m') === 'diff' ? 'diff' : 'frame';
}
function writeHash() {
  if (demo.cur || science.open || research.open) return;
  const h = new URLSearchParams();
  if (S.sel) h.set('t', S.sel); else if (S.group) h.set('g', S.group);
  h.set('f', S.frame); if (S.mode === 'diff') h.set('m', 'diff');
  history.replaceState(null, '', '#' + h); document.dispatchEvent(new Event('parallax-route'));
}

/* ───────── components ───────── */
for (const k of ['cov', 'trk']) document.getElementById('lay-' + k)?.addEventListener('change', e => atlas.setLayer(k, e.target.checked));
const atlas = new Atlas($('aladin'), $('sky-msg'), { onPick: id => selectTracklet(id, { from: 'atlas' }), onPickGroup: id => selectGroup(id) });
const science = new Science({ onTracklet: id => selectTracklet(id, { from: 'list' }) });
const research = new Research({ atlas, onTracklet: id => selectTracklet(id, { from: 'list' }) });
const demo = new Demo({ science, research, onTracklet: id => selectTracklet(id, { from: 'list' }), onGroup: id => selectGroup(id) });
const blink = new Blink({
  onFrame: i => { S.frame = i; writeHash(); drawTimeline(); markCurrentEpoch(); },
  onMode: m => { S.mode = m; $('m-frame').setAttribute('aria-pressed', m === 'frame'); $('m-diff').setAttribute('aria-pressed', m === 'diff'); writeHash(); },
});

/* ───────── status bar ───────── */
function renderStatus() {
  const st = S.status, h = S.health, stale = S.errs.status;
  $('tb-mode').textContent = st?.mode ? F.human(st.mode) : DASH;
  $('tb-mode').title = st ? `autonomous: ${st.autonomous}` : '';
  const v = h?.scientific_validation ?? DASH;
  $('tb-valid').textContent = F.human(v); $('tb-valid').title = `scientific_validation: ${v}`; $('tb-valid').style.color = v === 'not_passed' ? 'var(--warn)' : '';
  // The demonstration never reports a live worker: the data are a recorded snapshot.
  $('tb-worker').className = 'dot info';
  $('tb-worker-t').textContent = simple() ? 'Recorded data' : 'recorded';
  $('tb-worker-t').title = 'Recorded snapshot from 12 December 2026. Not connected to live production.';
  const c = st?.counts;
  $('tb-counts').innerHTML = c ? Object.entries(c).map(([k, n]) => `<span title="${esc(k)}">${esc(k === 'unique_known_objects' ? 'known objects' : F.human(k))}</span> <b>${n}</b>`).join('<span class="dim"> · </span>') : DASH;
  const lim = st?.limitations || [];
  let dismissed = false; try { dismissed = sessionStorage.getItem('parallax.limits') === '1'; } catch { }
  $('limits').hidden = !lim.length || dismissed; $('limits-text').textContent = lim.join('  ·  ');
  if (simple() && S.fresh.data) renderCounts();
  tickAge();
}
function tickAge() {
  const now = Date.now(), a = S.fresh.status, d = S.fresh.data;
  const el = $('tb-poll');
  const snap = window.ParallaxDemo?.snapshot;
  if (S.errs.status) el.innerHTML = '<span class="dim">recorded status not in the public demonstration</span>';
  else el.textContent = a ? `recorded snapshot${snap ? ` · ${snap}` : ''}` : 'loading…';
  $('list-age').innerHTML = S.errs.data ? `<span class="stale">not in the public demonstration</span>` : d ? 'recorded' : '';
}
// Static files: each is read once. There is nothing live to poll.
function once(fn, onData, onError) { fn().then(onData, onError); return { now() { fn().then(onData, onError); }, stop() { } }; }

once(async () => {
  const [st, h] = await Promise.all([get('/api/status'), get('/api/health').catch(() => null)]);
  return { st, h };
}, ({ st, h }) => { S.status = st; S.health = h; S.fresh.status = Date.now(); S.errs.status = null; renderStatus(); renderLog(); },
  e => { S.errs.status = e; renderStatus(); });

const dataPoll = once(async () => {
  const [groups, tracklets] = await Promise.all([get('/api/groups'), get('/api/tracklets')]);
  let obs = S.obs; try { obs = await get('/api/observations'); } catch { }
  return { groups, tracklets, obs };
}, d => {
  const first = !S.fresh.data;
  S.groups = d.groups; S.tracklets = d.tracklets; S.obs = d.obs; S.fresh.data = Date.now(); S.errs.data = null;
  $('list-load').classList.remove('on');
  atlas.update(S.groups, S.tracklets);
  refreshRows();
  if (first && !S.sel && !S.group) {
    // default: most recently created tracklet, else first group
    const t = S.tracklets.slice().sort((a, b) => (b.created || 0) - (a.created || 0))[0];
    if (t) selectTracklet(t.id, { quiet: true }); else if (S.groups[0]) selectGroup(S.groups[0].id);
  } else if (S.sel && (!blink.group || !S.detail[S.sel])) selectTracklet(S.sel, { quiet: true, keepFrame: true });
  // A deep-linked tracklet whose detail file answered before the list keeps its selection.
  else if (first && S.sel) selectTracklet(S.sel, { quiet: true, keepFrame: true });
  else if (first && S.group) selectGroup(S.group, { keepFrame: true });
  else {
    const g = S.groups.find(x => x.id === S.group);
    if (g && blink.group) blink.group = g;
    renderGroups(); renderInspector(); drawTimeline();
  }
}, e => { S.errs.data = e; tickAge(); $('list-load').classList.remove('on'); if (!S.fresh.data) { $('rows').innerHTML = `<div class="empty"><span class="mono">Catalogue not available</span>${esc(e.message)}</div>`; } });
$('list-load').classList.add('on');

/* ───────── catalogue ───────── */
const known = t => t.matching?.matched_object || null;
function renderCounts() {
  const T = S.tracklets, det = T.reduce((n, t) => n + (t.measurements?.length || 0), 0);
  const ids = new Set(T.map(known).filter(Boolean));
  // Simple uses the survey-wide totals from /api/status; the list itself holds only the tracklets the API returns.
  const sc = S.status?.counts, total = F.fin(sc?.tracklets) ? sc.tracklets : null;
  $('counts').innerHTML = simple() ? [
    ['tracks', total ?? DASH, 'Tracks (tracklets): positions of one moving source linked across at least 3 images. One asteroid can have several tracks.'],
    ['known asteroids', F.fin(sc?.unique_known_objects) ? sc.unique_known_objects : DASH, 'Different known asteroids matched in the catalogues (unique_known_objects)'],
  ].map(([k, n, t]) => `<div title="${esc(t)}"><b>${typeof n === 'number' ? n.toLocaleString('en-GB') : n}</b><span>${k}</span></div>`).join('')
    + (total != null && T.length < total ? `<p class="note list-note">The list shows ${T.length.toLocaleString('en-GB')} of these tracks.</p>` : '') : [
    ['tracklets', T.length, 'Linked ≥3-epoch tracklets'],
    ['detections', det, 'Measured source positions inside tracklets (sum of measurements[]); unlinked detections are not counted'],
    ['known IDs', ids.size, 'Distinct matching.matched_object values from post-detection catalogue verification'],
    ['groups', S.groups.length, 'Processed observation groups'],
  ].map(([k, n, t]) => `<div title="${esc(t)}"><b>${n}</b><span>${k}</span></div>`).join('');
  const classes = {}; for (const t of T) classes[t.classification] = (classes[t.classification] || 0) + 1;
  $('chips').innerHTML = `<button class="chip" data-cls="" aria-pressed="${!S.cls}">all <span class="n">${T.length}</span></button>` +
    Object.entries(classes).map(([c, n]) => `<button class="chip" data-cls="${esc(c)}" aria-pressed="${S.cls === c}" title="${esc(c)}"><span class="cb ${F.CLASS_TONE[c] || ''}"></span>${esc(F.human(c))} <span class="n">${n}</span></button>`).join('');
}
let filterTimer, filterSeq = 0;
async function refreshRows() {
  renderCounts();
  if (!S.q && !S.cls) { S.rows = null; renderRows(); return; }
  const seq = ++filterSeq;
  try {
    const r = await get(`/api/tracklets?${new URLSearchParams({ q: S.q, classification: S.cls })}`);
    if (seq === filterSeq) { S.rows = r; renderRows(); }
  } catch (e) { if (seq === filterSeq) { S.rows = []; renderRows(e); } }
}
function sorted(list) {
  const [k, d] = S.sort;
  const v = t => k === 'n' ? t.measurements?.length ?? 0 : t[k];
  return list.slice().sort((a, b) => { const x = v(a), y = v(b); return (x > y ? 1 : x < y ? -1 : 0) * d; });
}
function renderRows(err) {
  const list = sorted(S.rows ?? S.tracklets), box = $('rows');
  document.querySelectorAll('.lt-head button').forEach(b => b.dataset.dir = b.dataset.sort === S.sort[0] ? (S.sort[1] > 0 ? '↑' : '↓') : '');
  if (err) { box.innerHTML = `<div class="empty"><span class="mono">filter request failed</span>${esc(err.message)}</div>`; return; }
  if (!list.length) {
    box.innerHTML = (S.q || S.cls)
      ? `<div class="empty"><span class="mono">No tracklets match q="${esc(S.q)}"${S.cls ? ` classification=${esc(S.cls)}` : ''}</span><button class="linkbtn" id="clr">clear filter</button></div>`
      : `<div class="empty"><span class="mono">${S.groups.length} groups · 0 tracklets</span>No tracklets in the public demonstration data.</div>`;
    $('clr')?.addEventListener('click', () => { S.q = ''; S.cls = ''; $('q').value = ''; refreshRows(); });
    return;
  }
  box.innerHTML = list.map(t => `<div class="row" role="option" data-id="${esc(t.id)}" aria-selected="${t.id === S.sel}">
    <span class="id" title="${esc(t.id)}">${esc(t.id)}</span>
    <span class="num mono" title="speed ″/h">${F.num(t.speed_arcsec_hour, 1)}</span>
    <span class="num mono" title="rms ″">${F.num(t.rms_arcsec, 3)}</span>
    <span class="num mono">${t.measurements?.length ?? DASH}</span>
    <span class="sub">${F.badge(t.classification)}${known(t) ? `<span class="known" title="catalogue match (matching.matched_object)">${esc(known(t))}</span>` : ''}</span></div>`).join('');
  box.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function renderGroups() {
  $('g-count').textContent = `${S.groups.length}`;
  $('grows').innerHTML = S.groups.length ? S.groups.map(g => {
    const ar = g.metadata?.archive_rows?.[0];
    return `<div class="grow" data-gid="${esc(g.id)}" aria-selected="${g.id === S.group}">
      <span class="id">${esc(g.id)}</span><span class="m">${g.tracklet_count ?? DASH} trk</span>
      <span class="m">${F.num(g.ra, 4)} ${g.dec >= 0 ? '+' : ''}${F.num(g.dec, 4)} · ${g.frames?.length ?? DASH} ep</span><span class="m" title="ZTF field / CCD / quadrant / filter">${ar ? `f${esc(ar.field)} c${esc(ar.ccdid)} q${esc(ar.qid)} ${esc(ar.filtercode)}` : ''}</span></div>`;
  }).join('') : `<div class="empty"><span class="mono">0 groups · 0 tracklets</span>No observation groups in the public demonstration data.</div>`;
}
$('rows').addEventListener('click', e => { const r = e.target.closest('.row'); if (r) selectTracklet(r.dataset.id, { from: 'list' }); });
$('grows').addEventListener('click', e => { const r = e.target.closest('.grow'); if (r) selectGroup(r.dataset.gid); });
$('chips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; S.cls = c.dataset.cls; refreshRows(); });
$('q').addEventListener('input', e => { clearTimeout(filterTimer); filterTimer = setTimeout(() => { S.q = e.target.value.trim(); refreshRows(); }, 200); });
document.querySelector('.lt-head').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.sort = [b.dataset.sort, S.sort[0] === b.dataset.sort ? -S.sort[1] : 1]; renderRows(); });

/* ───────── selection ───────── */
async function loadGroupBits(gid) {
  if (!S.viewer[gid]) {
    S.viewer[gid] = { pending: true };
    get(`/api/groups/${encodeURIComponent(gid)}/viewer`).then(v => { S.viewer[gid] = v; if (S.group === gid) blink.setViewer(v); renderInspector(); })
      .catch(e => { S.viewer[gid] = { error: e.message }; renderInspector(); });
  }
  if (!(gid in S.unlinked)) {
    S.unlinked[gid] = undefined;
    const g = S.groups.find(x => x.id === gid);
    if (!g?.unlinked_url) { S.unlinked[gid] = { error: 'not in the public demonstration' }; return; }
    get(g.unlinked_url).then(u => { S.unlinked[gid] = u; renderInspector(); })
      .catch(e => { S.unlinked[gid] = { error: `${e.status || ''} ${e.message}`.trim() }; renderInspector(); });
  }
}
function setGroupInViewers(gid, keepFrame) {
  const g = S.groups.find(x => x.id === gid);
  const changed = S.group !== gid; S.group = gid;
  if (!g) {
    blink.setGroup(null, null, S.sel);
    // Referenced from the replay or a results page but absent from the list file: read the group's own file.
    if (gid && !S.groupMiss?.[gid]) {
      (S.groupMiss ||= {})[gid] = true;
      get(`/api/groups/${encodeURIComponent(gid)}`).then(x => { if (!S.groups.some(y => y.id === x.id)) S.groups.push(x); atlas.update(S.groups, S.tracklets); if (S.group === gid) { setGroupInViewers(gid, true); renderInspector(); renderGroups(); } }).catch(() => { });
    }
    return;
  }
  if (changed && !keepFrame) { blink.idx = 0; }
  else blink.idx = Math.min(S.frame, (g.frames?.length || 1) - 1);
  const v = S.viewer[gid];
  blink.setGroup(g, v?.tracks ? v : null, S.sel);
  loadGroupBits(gid);
  $('bk-title').textContent = `group ${gid}`;
}
async function selectTracklet(id, { quiet, keepFrame, from } = {}) {
  S.sel = id;
  const t = S.tracklets.find(x => x.id === id);
  if (t) setGroupInViewers(t.group_id, keepFrame || quiet);
  blink.setSelected(id);
  atlas.select(S.group, id, from === 'list');
  renderRows(); renderGroups(); renderPin(); writeHash();
  if (from === 'list' && narrow) { if (simple()) setView('sky'); else document.body.classList.add('data-insp'); }
  if (from === 'list' || from === 'atlas') blink.centreSelected();
  $('insp-load').classList.add('on'); renderInspector();
  try { S.detail[id] = await get(`/api/tracklets/${encodeURIComponent(id)}`); }
  catch (e) { S.detail[id] = { error: e.message, status: e.status }; }
  $('insp-load').classList.remove('on');
  if (S.sel === id) renderInspector();
  if (!t && S.detail[id]?.group_id) { setGroupInViewers(S.detail[id].group_id, true); atlas.select(S.group, id); }
}
function selectGroup(gid, { keepFrame } = {}) {
  S.sel = null; setGroupInViewers(gid, keepFrame); blink.setSelected(null);
  atlas.select(gid, null, true); renderRows(); renderGroups(); renderPin(); renderInspector(); writeHash();
}
function renderPin() {
  const t = S.tracklets.find(x => x.id === S.sel);
  $('pin').hidden = !t; if (t) $('pin').innerHTML = `${esc(t.id)} ${F.badge(t.classification)}`;
  renderIntro(t);
}
// Simple view: one plain sentence about the selection. Preliminary results always say "not yet confirmed".
function renderIntro(t = S.tracklets.find(x => x.id === S.sel)) {
  const box = $('intro-sel');
  if (!t) { box.textContent = S.fresh.data ? 'No track selected. Choose one from the list.' : ''; return; }
  const name = known(t), c = t.classification;
  const when = F.fin(t.jd) ? ` Seen on ${F.isot(t.jd).slice(0, 10)}.` : '';
  const nyc = '<span class="nyc">not yet confirmed</span>';
  const what = c === 'probable_known_object_match' && name ? `matches the known asteroid <b>${esc(name)}</b>.`
    : c === 'ambiguous_match' ? `could be one of several known asteroids, ${nyc}.`
    : c === 'unmatched_candidate' || c === 'awaiting_further_observations' ? `does not match any known asteroid. It is an unidentified candidate, ${nyc}.`
    : c === 'catalogue_verification_unavailable' ? 'has not yet been checked against the asteroid catalogues.'
    : `is classified as ${esc(F.human(c))}.`;
  box.innerHTML = `Selected track <span class="mono">${esc(t.id)}</span> ${what}${when} <span class="dim">Switch to Advanced for measurements and images.</span>`;
}

/* ───────── inspector ───────── */
const sec = (title, right, body, open = true, id = '') => `<details class="sec" ${open ? 'open' : ''} ${id ? `data-sec="${id}"` : ''}><summary>${title}${right ? `<span class="r">${right}</span>` : ''}</summary><div class="in">${body}</div></details>`;
const kv = rows => `<dl class="kv">${rows.map(([k, v, t]) => `<dt${t ? ` title="${esc(t)}"` : ''}>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const coord = (ra, dec) => F.fin(ra) ? `<span class="coord" data-copy="${esc(F.raDecPlain(ra, dec))}" title="click: toggle sexagesimal/decimal · C: copy">${F.ra(ra)} ${F.dec(dec)}</span>` : F.missing('no coordinate');
const openState = {};
function renderInspector() {
  const box = $('insp');
  box.querySelectorAll('details[data-sec]').forEach(d => { openState[d.dataset.sec] = d.open; });
  const g = S.groups.find(x => x.id === S.group);
  if (!S.sel) { box.innerHTML = g ? groupView(g) : `<div class="empty">${S.fresh.data ? 'Select a tracklet or group.' : 'loading…'}</div>`; restoreOpen(box); return; }
  const d = S.detail[S.sel], base = S.tracklets.find(x => x.id === S.sel);
  const t = d && !d.error ? d : base;
  if (!t) { box.innerHTML = d?.error ? `<div class="empty"><span class="mono">tracklet ${esc(S.sel)}</span>${esc(d.status === 404 ? 'Not in the public demonstration. It includes a bounded sample of tracklets; the recorded event remains in the replay.' : d.error)}</div>` : `<div class="empty">loading ${esc(S.sel)}…</div>`; return; }
  box.innerHTML = trackletView(t, g, d?.error);
  restoreOpen(box); markCurrentEpoch();
}
function restoreOpen(box) { box.querySelectorAll('details[data-sec]').forEach(d => { if (d.dataset.sec in openState) d.open = openState[d.dataset.sec]; }); }

function trackletView(t, g, detailErr) {
  const M = t.measurements || [], R = t.residuals_arcsec || [];
  const [tone, cav] = F.CLASS_CAVEAT[t.classification] || ['', ''];
  const jd0 = M[0]?.jd, jd1 = M[M.length - 1]?.jd;
  const arcH = F.fin(jd0) && F.fin(jd1) ? (jd1 - jd0) * 24 : NaN;
  let h = `<div class="hdr"><div class="tid">${esc(t.id)}</div><div class="cbline">${F.badge(t.classification)}
    ${t.matching?.matched_object ? `<span class="mono" style="font-size:12px">${esc(t.matching.matched_object)} <span class="dim" title="matching.matched_object">· catalogue match</span></span>` : ''}
    ${t.reasoning ? `<span class="reason">${esc(t.reasoning)}</span>` : ''}</div>
    ${cav ? `<div class="caveat ${tone}">${esc(cav)}</div>` : ''}
    ${detailErr ? `<div class="caveat err">detail request failed: ${esc(detailErr)} — showing list data</div>` : ''}</div>`;
  h += sec('Motion fit', `${M.length} epochs`, kv([
    ['speed', F.pm(t.speed_arcsec_hour, t.velocity_sigma, 3, '″/h'), 'speed_arcsec_hour ± velocity_sigma'],
    ['v east', F.val(t.velocity_east, 3, '″/h')], ['v north', F.val(t.velocity_north, 3, '″/h')],
    ['position angle', F.val(t.position_angle_deg, 2, '°')],
    ['fit rms', F.val(t.rms_arcsec, 4, '″')],
    ['time span', F.fin(arcH) ? `${arcH.toFixed(3)}<span class="u"> h · derived from measured JDs</span>` : F.missing('needs ≥2 epochs')],
    ['reference epoch', `${F.num(t.jd, 6)}`, 'jd'],
    ['reference position', coord(t.ra, t.dec)],
  ]) + motionPlot(t), true, 'fit');
  h += sec('Measurements', 'per epoch', `<div class="tscroll"><table class="t" id="mtab"><thead><tr><th>ep</th><th>JD</th><th>RA</th><th>Dec</th><th title="positional uncertainty">σ″</th><th>SNR</th><th>flux</th><th title="aperture estimate, no aperture or colour correction">mag*</th><th title="fit residual (east, north) arcsec">res E/N″</th></tr></thead><tbody>${
    M.map((m, i) => `<tr data-ep="${m.epoch ?? i}"><td>${m.epoch ?? i}</td><td>${F.num(m.jd, 6)}</td><td>${F.fin(m.ra) ? `<span class="coord" data-copy="${esc(F.raDecPlain(m.ra, m.dec))}">${F.ra(m.ra)}</span>` : DASH}</td><td>${F.dec(m.dec)}</td><td>${F.num(m.sigma_arcsec, 3)}</td><td>${F.num(m.snr, 1)}</td><td>${F.num(m.flux, 1)}</td><td>${F.num(m.mag, 2)}</td><td>${R[i] ? `${F.num(R[i][0], 3)} ${F.num(R[i][1], 3)}` : DASH}</td></tr>`).join('')
  }</tbody></table></div><p class="note" style="margin-top:6px">*mag: aperture estimate, no aperture or colour correction. Rows step the blink comparator.</p>`, true, 'meas');
  if (t.relative_astrometry?.length) h += sec('Relative astrometry', `${t.relative_astrometry.length} frames`, `<table class="t"><thead><tr><th>frame</th><th>stars</th><th>offset E/N″</th><th>scatter″</th></tr></thead><tbody>${
    t.relative_astrometry.map(a => `<tr><td title="${esc(a.path)}">${esc(shortHash(a.path))}</td><td>${a.stars ?? DASH}</td><td>${a.offset_arcsec ? `${F.num(a.offset_arcsec[0], 3)} ${F.num(a.offset_arcsec[1], 3)}` : DASH}</td><td>${F.num(a.scatter_arcsec, 3)}</td></tr>`).join('')}</tbody></table>`, false, 'relast');
  h += matchingView(t.matching, t.classification);
  if (t.history?.length) h += sec('History', `${t.history.length}`, `<table class="t"><thead><tr><th>created (UTC)</th><th>classification</th></tr></thead><tbody>${
    t.history.slice().sort((a, b) => b.created - a.created).map(x => `<tr><td>${esc(new Date(x.created * 1000).toISOString().replace('T', ' ').slice(0, 19))}</td><td style="text-align:left">${F.badge(x.classification)}</td></tr>`).join('')}</tbody></table>`, false, 'hist');
  h += provenanceView(M, g);
  if (t.gif && mapUrl(t.gif)) h += sec('Replay GIF', 'recorded render', `<div class="gif"><img src="${esc(mapUrl(t.gif))}" alt="Recorded replay of ${esc(t.id)}" loading="lazy" onerror="this.parentNode.replaceWith(Object.assign(document.createElement('p'),{className:'note',textContent:'This image is not included in the public demonstration. Recorded measurements remain available.'}))"><p class="note">Derived from ZTF science images (Zwicky Transient Facility), obtained from NASA/IPAC IRSA. Observation times are as recorded. Acknowledgement and citations: Masci et al. 2019, PASP 131, 018003; Bellm et al. 2019, PASP 131, 018002; Graham et al. 2019, PASP 131, 078001.</p></div>`, false, 'gif');
  else if (t.gif) h += sec('Replay GIF', '', '<p class="note">This image is not included in the public demonstration. Recorded measurements remain available.</p>', false, 'gif');
  h += sec('Export', '', `<p class="note">Exports, FITS stamps, ADES files and investigation requests are not available in the public demonstration.</p>${g?.manifest_url ? `<div class="exp"><a href="${esc(mapUrl(g.manifest_url))}" target="_blank" rel="noopener">manifest.json</a></div>` : ''}`, false, 'exp');
  return h;
}
const shortHash = p => (String(p).split('/').pop() || '').replace(/\.fits$/, '').slice(0, 12) + '…';
function motionPlot(t) {
  // Measured sky offsets relative to epoch 0, in arcsec (E left, N up), with σ circles.
  const M = (t.measurements || []).filter(m => F.fin(m.ra) && F.fin(m.dec)); if (M.length < 2) return '';
  const c = Math.cos(M[0].dec * Math.PI / 180);
  const pts = M.map(m => [(m.ra - M[0].ra) * c * 3600, (m.dec - M[0].dec) * 3600, m.sigma_arcsec]);
  const ext = Math.max(...pts.map(p => Math.max(Math.abs(p[0]), Math.abs(p[1])))) * 1.15 + 1;
  const W = 150, s = (W / 2 - 10) / ext, X = e => W / 2 - e * s, Y = n => W / 2 - n * s;
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return `<div class="pv" style="margin-top:8px"><svg width="${W}" height="${W}" viewBox="0 0 ${W} ${W}" aria-label="Measured offsets from epoch 0">
    <rect x=".5" y=".5" width="${W - 1}" height="${W - 1}" style="fill:var(--plot);stroke:var(--line)"/>
    <g transform="translate(${X(cx) - W / 2},${Y(cy) - W / 2})">
    <polyline points="${pts.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" style="stroke:var(--accent-dim)"/>
    ${pts.map((p, i) => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${Math.max(1.5, p[2] * s)}" fill="none" style="stroke:var(--accent)" stroke-opacity=".8" data-ep="${M[i].epoch ?? i}"/><circle cx="${X(p[0])}" cy="${Y(p[1])}" r="1.2" style="fill:var(--accent)"/>`).join('')}</g>
    <text x="6" y="12" font-size="9" style="fill:var(--fg-2)" font-family="IBM Plex Mono">N↑ E←</text><text x="6" y="${W - 6}" font-size="9" style="fill:var(--fg-2)" font-family="IBM Plex Mono">${(ext * 2).toFixed(0)}″ box</text></svg>
    <p class="note">Measured positions relative to epoch 0, tangent-plane arcsec. Circle radius = σ (to scale; min 1.5 px).</p></div>`;
}
function matchingView(m, cls) {
  if (!m) return sec('Catalogue matching', 'none', `<p class="note">No <span class="mono">matching</span> field on this tracklet. ${cls === 'catalogue_verification_unavailable' ? 'Service/configuration/schema failure is not evidence of novelty.' : 'Unmatched or unverified tracklets are not discoveries.'}</p>`, true, 'match');
  const cands = (m.candidates || []).map(c => `<div class="cand"><div><span>${esc(c.name)}</span><span class="dim">${c.name === m.matched_object ? 'matched' : 'candidate'}</span></div><div class="in2">
    ${kv([['motion residual', F.val(c.motion_residual_arcsec_hour, 3, '″/h')]])}
    <table class="t" style="margin-top:4px"><thead><tr><th>ep</th><th>pred. RA</th><th>pred. Dec</th><th>resid″</th><th>comb. σ″</th><th>V</th></tr></thead><tbody>${
      (c.measurements || []).map((x, i) => `<tr><td>${i}</td><td>${esc(x.row?.['RA (hms)'] ?? DASH)}</td><td>${esc(x.row?.['DEC (dms)'] ?? DASH)}</td><td class="${x.residual_arcsec < 3 ? 'ok' : ''}">${F.num(x.residual_arcsec, 3)}</td><td>${F.num(x.combined_sigma_arcsec, 3)}</td><td>${F.num(x.row?.['VMag (mag)'], 1)}</td></tr>`).join('')}</tbody></table>
    ${c.measurements?.[0]?.row?.Class ? `<p class="note" style="margin-top:4px">class ${esc(c.measurements[0].row.Class)} · Δ ${F.num(c.measurements[0].row['dg (ua)'], 3)} au · r ${F.num(c.measurements[0].row['dh (ua)'], 3)} au (service values)</p>` : ''}
  </div></div>`).join('');
  const body = kv([['service', esc(m.service ?? DASH)], ['observer code', esc(m.observer ?? DASH)], ['matched object', m.matched_object ? esc(m.matched_object) : F.missing('no matched_object')], ...(m.jpl_status ? [['JPL', `<span style="font-family:var(--font-ui);font-size:11px">${esc(m.jpl_status)}</span>`]] : [])])
    + (m.method ? `<p class="note" style="margin-top:6px">${esc(m.method)}</p>` : '')
    + (m.caveat ? `<div class="caveat">${esc(m.caveat)}</div>` : '') + cands
    + `<details style="margin-top:8px"><summary class="lbl" style="cursor:pointer">show raw JSON</summary><pre class="raw">${esc(JSON.stringify(m, null, 2))}</pre></details>`;
  return sec('Catalogue matching', `${(m.candidates || []).length} candidate${(m.candidates || []).length === 1 ? '' : 's'}`, body, true, 'match');
}
function provenanceView(M, g) {
  const byPath = new Map(S.obs.map(o => [o.path, o]));
  const rows = M.map((m, i) => {
    const o = byPath.get(m.path), ar = o?.metadata?.archive, hd = o?.metadata?.header || {};
    return `<div><span class="h">epoch ${m.epoch ?? i}</span> ${o ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${esc(hd.FILENAME || shortHash(o.url))}</a>` : `<span class="dim">${esc(shortHash(m.path))} (observation record not found)</span>`}
      ${o ? `<br><span class="h">sha256</span> ${esc(o.sha256)}` : ''}
      ${ar ? `<br><span class="h">obsjd</span> ${esc(ar.obsjd)} <span class="h">filter</span> ${esc(ar.filtercode)} <span class="h">seeing</span> ${esc(ar.seeing)}″ <span class="h">maglim</span> ${esc(ar.maglimit)}` : ''}
      ${hd.EXPTIME ? `<br><span class="h">exptime</span> ${esc(hd.EXPTIME)} s <span class="h">instrument</span> ${esc(hd.INSTRUME ?? '')}` : ''}</div>`;
  }).join('');
  return sec('Provenance', g?.algorithm ? `algorithm ${esc(g.algorithm)}` : '', `<div class="prov">${rows || '<span class="dim">no measurement paths</span>'}</div>${g?.metadata?.selection ? `<p class="note" style="margin-top:6px">selection: ${esc(g.metadata.selection)}</p>` : ''}<p class="note">Imagery: ZTF / IPAC / NASA IRSA.</p>`, false, 'prov');
}
function groupView(g) {
  const ul = S.unlinked[g.id], v = S.viewer[g.id];
  const ulTxt = ul === undefined ? 'loading…' : ul.error ? F.missing(`unlinked_url: ${ul.error}`) : Array.isArray(ul) ? `${ul.flat().length}` : Array.isArray(ul?.detections) ? `${ul.detections.length}` : F.missing('unrecognised unlinked.json shape');
  const trk = S.tracklets.filter(t => t.group_id === g.id);
  return `<div class="hdr"><div class="tid">group ${esc(g.id)}</div><div class="cbline"><span class="reason">${esc(g.metadata?.selection ?? '')}</span></div></div>`
    + sec('Group', '', kv([
      ['centre', coord(g.ra, g.dec)], ['width', F.val(g.width_deg, 4, '°')],
      ['JD start', F.num(g.jd_start, 6)], ['JD end', F.num(g.jd_end, 6)],
      ['span', F.fin(g.jd_start) && F.fin(g.jd_end) ? `${((g.jd_end - g.jd_start) * 24).toFixed(3)}<span class="u"> h</span>` : DASH],
      ['epochs', g.frames?.length ?? DASH], ['tracklets', g.tracklet_count ?? DASH],
      ['weak counts', Array.isArray(g.weak_counts) ? g.weak_counts.join(' / ') : DASH, 'weak_counts per epoch (backend field)'],
      ['unlinked detections', ulTxt], ['processing', F.val(g.elapsed_seconds, 2, 's')], ['algorithm', esc(g.algorithm ?? DASH)],
      ['viewer markers', v?.error ? F.missing(v.error) : v?.tracks ? `${v.tracks.length} tracks` : 'loading…'],
    ]), true, 'g')
    + sec('Frames', `${g.frames?.length ?? 0}`, `<table class="t"><thead><tr><th>ep</th><th>timestamp (UTC)</th><th>JD</th><th>px</th></tr></thead><tbody>${(g.frames || []).map(f => `<tr data-ep="${f.index}"><td>${f.index}</td><td>${esc(f.timestamp)}</td><td>${F.num(f.jd, 6)}</td><td>${f.width}×${f.height}</td></tr>`).join('')}</tbody></table>`, true, 'gf')
    + sec('Tracklets', `${trk.length}`, trk.length ? trk.map(t => `<div class="row" data-id="${esc(t.id)}" style="padding-left:0;padding-right:0"><span class="id">${esc(t.id)}</span><span class="num mono">${F.num(t.speed_arcsec_hour, 1)}</span><span class="num mono">${F.num(t.rms_arcsec, 3)}</span><span class="num mono">${t.measurements?.length ?? DASH}</span><span class="sub">${F.badge(t.classification)}${known(t) ? `<span class="known">${esc(known(t))}</span>` : ''}</span></div>`).join('') : '<p class="note">No linked tracklets in this group.</p>', true, 'gt')
    + ((g.manifest_url || g.unlinked_url) ? sec('Evidence files', '', `<div class="exp">${g.manifest_url ? `<a href="${esc(mapUrl(g.manifest_url))}" target="_blank" rel="noopener">manifest.json</a>` : ''}${g.unlinked_url ? `<a href="${esc(mapUrl(g.unlinked_url))}" target="_blank" rel="noopener">unlinked.json</a>` : ''}</div>`, true, 'gexp') : '');
}
function markCurrentEpoch() {
  const ep = S.groups.find(g => g.id === S.group)?.frames?.[S.frame]?.index ?? S.frame;
  document.querySelectorAll('#insp tr[data-ep]').forEach(r => r.classList.toggle('cur', +r.dataset.ep === ep));
}
$('insp').addEventListener('click', e => {
  const c = e.target.closest('.coord'); if (c) { F.toggleCoordMode(); renderInspector(); return; }
  const r = e.target.closest('tr[data-ep]'); if (r) { blink.stop(); blink.show(+r.dataset.ep); if (narrow) setView('blink'); return; }
  const row = e.target.closest('.row[data-id]'); if (row) selectTracklet(row.dataset.id, { from: 'list' });
});

/* ───────── timeline ───────── */
function drawTimeline() {
  const svg = $('tl-axis'), g = S.groups.find(x => x.id === S.group);
  const W = svg.clientWidth || 600, H = svg.clientHeight || 100;
  if (!g?.frames?.length) { svg.innerHTML = `<text x="12" y="20">no group selected</text>`; $('tl-span').textContent = ''; return; }
  if (!g.frames.every(f => F.fin(f.jd))) {
    // The published frames carry their size only; per-epoch times are not in the public demonstration.
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<text x="12" y="20">group ${esc(g.id)} · ${g.frames.length} epochs · JD ${F.num(g.jd_start, 6)} → ${F.num(g.jd_end, 6)}</text><text x="12" y="38">per-epoch times are not in the public demonstration</text>`;
    $('tl-span').textContent = F.fin(g.jd_start) && F.fin(g.jd_end) ? `group ${g.id} · ${g.frames.length} epochs · ${((g.jd_end - g.jd_start) * 24).toFixed(3)} h` : `group ${g.id}`;
    return;
  }
  const jds = g.frames.map(f => f.jd), a = Math.min(...jds), b = Math.max(...jds), pad = Math.max((b - a) * 0.08, 0.002);
  const lo = a - pad, hi = b + pad, X = j => 16 + (j - lo) / (hi - lo) * (W - 32);
  const y = Math.round(H * 0.52);
  let s = `<line x1="16" x2="${W - 16}" y1="${y}" y2="${y}" style="stroke:var(--line-strong)"/>`;
  s += `<line x1="${X(g.jd_start)}" x2="${X(g.jd_end)}" y1="${y}" y2="${y}" style="stroke:var(--info)" stroke-width="3" stroke-opacity=".35"/>`;
  const nt = Math.max(2, Math.floor(W / 140));
  for (let k = 0; k <= nt; k++) { const j = lo + (hi - lo) * k / nt; s += `<line x1="${X(j)}" x2="${X(j)}" y1="${y}" y2="${y + 4}" style="stroke:var(--line-strong)"/><text x="${X(j)}" y="${y + 16}" text-anchor="middle">${((j - a) * 24).toFixed(2)}h</text>`; }
  g.frames.forEach((f, i) => {
    const x = X(f.jd), on = i === S.frame;
    s += `<g class="tick" data-i="${i}"><rect x="${x - 8}" y="${y - 30}" width="16" height="34" fill="transparent"/><line x1="${x}" x2="${x}" y1="${y - 14}" y2="${y}" style="stroke:var(${on ? '--accent' : '--fg-1'})"/>
      <text x="${x}" y="${y - 20}" text-anchor="middle" style="fill:var(${on ? '--accent' : '--fg-1'})">${f.index}</text></g>`;
  });
  s += `<text x="16" y="14">JD ${a.toFixed(6)} → ${b.toFixed(6)}</text><text x="${W - 16}" y="14" text-anchor="end">${esc(g.frames[0].timestamp?.slice(0, 10) ?? '')} UTC</text>`;
  s += `<text x="16" y="${H - 6}">hours since first epoch · ticks = epochs (gold = blink frame)</text>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
  $('tl-span').textContent = `group ${g.id} · ${g.frames.length} epochs · ${((b - a) * 24).toFixed(3)} h`;
}
$('tl-axis').addEventListener('click', e => { const t = e.target.closest('.tick'); if (t) { blink.stop(); blink.show(+t.dataset.i); } });
new ResizeObserver(() => drawTimeline()).observe($('tl-axis'));
function renderLog() {
  const st = S.status; if (!st) return;
  const jobs = (st.jobs || []).map(j => {
    const bad = /fail|error/i.test(`${j.state} ${j.error ?? ''}`);
    return `<div class="job ${bad ? 'err' : ''}"><span class="t">${j.updated ? F.hms(j.updated) : ''}</span><span class="s">job ${esc(j.state ?? '')}</span><span class="m" title="${esc(JSON.stringify(j))}">${esc(j.id ?? '')} ${esc(j.error ?? j.message ?? '')}${bad ? ' · Evidence already acquired is preserved.' : ''}</span></div>`;
  });
  const ev = (st.events || []).map(e => {
    const bad = /fail|error|unavailable|timed out/i.test(e.message || '') || e.stage === 'error';
    return `<div class="${bad ? 'err' : ''}"><span class="t">${F.hms(e.created)}</span><span class="s">${esc(e.stage)}</span><span class="m" title="${esc(e.message)}">${esc(e.message)}${bad ? ' · Evidence already acquired is preserved.' : ''}</span></div>`;
  });
  $('log').innerHTML = [...jobs, ...ev].join('') || '<div><span class="t"></span><span class="s"></span><span class="m dim">no events</span></div>';
}

/* ───────── search (read-only notice) ───────── */
const dlg = $('search');
document.addEventListener('click', e => { if (e.target.closest('[data-open-search], #open-search')) dlg.showModal(); });
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3500); }

/* ───────── blink controls ───────── */
$('m-frame').onclick = () => blink.setMode('frame');
$('m-diff').onclick = () => blink.setMode('diff');
$('bk-prev').onclick = () => { blink.stop(); blink.step(-1); };
$('bk-next').onclick = () => { blink.stop(); blink.step(1); };
$('bk-play').onclick = () => blink.toggle();
$('bk-speed').oninput = e => { $('bk-speed-v').textContent = `${e.target.value} ms`; blink.setInterval(+e.target.value); };
$('bk-lo').oninput = e => { const v = Math.min(+e.target.value, +$('bk-hi').value - 1); e.target.value = v; $('bk-lo-v').textContent = v; blink.setLevels({ lo: v }); };
$('bk-hi').oninput = e => { const v = Math.max(+e.target.value, +$('bk-lo').value + 1); e.target.value = v; $('bk-hi-v').textContent = v; blink.setLevels({ hi: v }); };
$('bk-curve').onchange = e => blink.setLevels({ curve: e.target.value });
$('bk-inv').onchange = e => blink.setLevels({ inv: e.target.checked });
['bk-marks', 'bk-trail', 'bk-all'].forEach(id => $(id).onchange = () => blink.render());
$('bk-zin').onclick = () => blink.zoomAt(blink.zoom * 1.5);
$('bk-zout').onclick = () => blink.zoomAt(blink.zoom / 1.5);
$('bk-z1').onclick = () => blink.zoomAt(1);
$('bk-zfit').onclick = () => blink.fit();
$('bk-ztgt').onclick = () => blink.centreSelected();
const NOTE = {
  png: 'Pixel source: stored 8-bit evidence PNG on the aligned frame-0 grid, where published; levels/curve re-map display values only. Frames without published pixels are drawn as an empty grid of the recorded size.',
  fits: 'Pixel source: stored render of the aligned pixels, where published. The public demonstration does not render images on request.',
};
function setSrc(s) {
  $('src-png').setAttribute('aria-pressed', s === 'png'); $('src-fits').setAttribute('aria-pressed', s === 'fits');
  $('p-blink').classList.toggle('fits', s === 'fits'); $('bk-note').textContent = NOTE[s] + ' Markers sit at the exact measured pixels on the reference frame.';
  blink.setSrc(s);
}
$('src-png').onclick = () => setSrc('png'); $('src-fits').onclick = () => setSrc('fits');
let fxT; const fx = () => { clearTimeout(fxT); fxT = setTimeout(() => {
  const low = +$('fx-low').value, high = +$('fx-high').value;
  if (!(low >= 0 && high <= 100 && low < high)) { $('fx-low').style.borderColor = $('fx-high').style.borderColor = 'var(--err)'; return; }
  $('fx-low').style.borderColor = $('fx-high').style.borderColor = '';
  blink.setFits({ stretch: $('fx-stretch').value, low, high });
}, 350); };
['fx-stretch', 'fx-low', 'fx-high'].forEach(id => $(id).addEventListener('change', fx));
$('bk-note').textContent = NOTE.png + ' Markers sit at the exact measured pixels on the reference frame.';

/* ───────── layout: split, collapse, drawers, tabs ───────── */
const ws = $('ws');
function setInsp(open) { ws.classList.toggle('no-insp', !open); $('rail-insp').hidden = open; try { localStorage.setItem('parallax.insp', open ? '1' : '0'); } catch { } }
function setTl(open) { ws.classList.toggle('no-tl', !open); $('rail-tl').hidden = open; try { localStorage.setItem('parallax.tl', open ? '1' : '0'); } catch { } drawTimeline(); }
$('insp-x').onclick = () => setInsp(false); $('rail-insp').onclick = () => setInsp(true);
$('tl-x').onclick = () => setTl(false); $('rail-tl').onclick = () => setTl(true);
try { if (localStorage.getItem('parallax.insp') === '0') setInsp(false); if (localStorage.getItem('parallax.tl') === '0') setTl(false); } catch { }
$('limits-x').onclick = () => { $('limits').hidden = true; try { sessionStorage.setItem('parallax.limits', '1'); } catch { } };
$('sky-fit').onclick = () => S.sel ? atlas.focusTracklet() : atlas.frame();
$('drawer-btn').onclick = () => document.body.classList.toggle('drawer');
document.querySelectorAll('[data-close-drawer]').forEach(b => b.onclick = () => document.body.classList.remove('drawer'));
$('rows').addEventListener('click', () => document.body.classList.remove('drawer'));
(() => {
  const sp = $('split'), stage = $('stage'); let on = false;
  try { const f = localStorage.getItem('parallax.split'); if (f) stage.style.setProperty('--sky-frac', f); } catch { }
  const setFrac = f => { f = Math.min(80, Math.max(20, f)); stage.style.setProperty('--sky-frac', `${f}%`); try { localStorage.setItem('parallax.split', `${f}%`); } catch { } };
  sp.addEventListener('pointerdown', e => { on = true; sp.setPointerCapture(e.pointerId); sp.classList.add('drag'); });
  sp.addEventListener('pointermove', e => { if (!on) return; const r = stage.getBoundingClientRect(); setFrac((e.clientX - r.left) / r.width * 100); });
  sp.addEventListener('pointerup', () => { on = false; sp.classList.remove('drag'); });
  sp.addEventListener('keydown', e => { const cur = parseFloat(getComputedStyle(stage).getPropertyValue('--sky-frac')) || 50; if (e.key === 'ArrowLeft') setFrac(cur - 5); if (e.key === 'ArrowRight') setFrac(cur + 5); });
})();
function setView(v) {
  document.body.dataset.view = v; if (v !== 'data') document.body.classList.remove('data-insp');
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === v));
  if (v === 'log') drawTimeline();
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab === 'data' && document.body.dataset.view === 'data') document.body.classList.toggle('data-insp'); setView(b.dataset.tab); });
// mobile: inspector back link to catalogue
$('p-insp').querySelector('.ph-l').insertAdjacentHTML('beforebegin', '<button class="ib back" type="button" id="insp-back" aria-label="Back to catalogue">‹</button>');
$('insp-back').onclick = () => document.body.classList.remove('data-insp');

/* ───────── keyboard ───────── */
document.addEventListener('keydown', e => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || dlg.open;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); setInsp(ws.classList.contains('no-insp')); return; }
  if (mod && e.key.toLowerCase() === 'j') { e.preventDefault(); setTl(ws.classList.contains('no-tl')); return; }
  if (typing) { if (e.key === 'Escape') document.activeElement.blur(); return; }
  if (mod || e.altKey) return;
  const list = sorted(S.rows ?? S.tracklets), i = list.findIndex(t => t.id === S.sel);
  switch (e.key) {
    case '/': e.preventDefault(); if (narrow) setView('data'); else if (innerWidth < 1200) document.body.classList.add('drawer'); $('q').focus(); break;
    case 'j': case 'J': if (list.length) selectTracklet(list[Math.min(list.length - 1, i + 1)].id, { from: 'list' }); break;
    case 'k': case 'K': if (list.length) selectTracklet(list[Math.max(0, i - 1)].id, { from: 'list' }); break;
    case ' ': e.preventDefault(); blink.toggle(); break;
    case 'ArrowRight': blink.stop(); blink.step(1); break;
    case 'ArrowLeft': blink.stop(); blink.step(-1); break;
    case 'f': case 'F': blink.setMode('frame'); break;
    case 'd': case 'D': blink.setMode('diff'); break;
    case 'l': case 'L': document.body.classList.toggle('drawer'); break;
    case '+': case '=': blink.zoomAt(blink.zoom * 1.5); break;
    case '-': blink.zoomAt(blink.zoom / 1.5); break;
    case '0': blink.fit(); break;
    case 'c': case 'C': {
      const t = S.detail[S.sel] || S.tracklets.find(x => x.id === S.sel); const g = S.groups.find(x => x.id === S.group);
      const txt = t && F.fin(t.ra) ? F.raDecPlain(t.ra, t.dec) : g ? F.raDecPlain(g.ra, g.dec) : null;
      if (txt) navigator.clipboard?.writeText(txt).then(() => toast(`copied ${txt}`), () => toast(txt));
      break;
    }
    case 'r': case 'R': demo.closeAll('research'); research.toggle(); break;
    case 's': case 'S': demo.closeAll('science'); science.toggle(); break;
    case 'o': case 'O': demo.toggle('overview'); break;
    case 'Escape': document.body.classList.remove('drawer'); if (research.open) research.close(); if (science.open) science.close(); demo.closeAll(); break;
  }
});
document.addEventListener('click', e => { const c = e.target.closest('[data-copy]'); if (c && e.altKey) navigator.clipboard?.writeText(c.dataset.copy); });

/* ───────── Simple / Advanced ───────── */
document.addEventListener('parallax-view', () => {
  document.body.classList.remove('data-insp', 'drawer');
  if (simple() && (document.body.dataset.view === 'blink' || document.body.dataset.view === 'log')) setView('sky');
  renderStatus(); renderCounts(); renderRows(); renderPin();
  // Panels change size: let the sky atlas, blink canvas and timeline re-measure.
  requestAnimationFrame(() => { window.dispatchEvent(new Event('resize')); drawTimeline(); });
});

/* ───────── boot ───────── */
readHash();
blink.mode = S.mode; blink.onMode(S.mode); blink.idx = S.frame;
if (S.sel) selectTracklet(S.sel, { quiet: true, keepFrame: true });
window.addEventListener('hashchange', () => { if (demo.route()) return; const p = S.sel, pg = S.group; readHash(); if (S.sel && S.sel !== p) selectTracklet(S.sel, { keepFrame: true }); else if (!S.sel && S.group && (S.group !== pg || p)) { S.group = pg; selectGroup(new URLSearchParams(location.hash.slice(1)).get('g')); } else if (S.frame !== blink.idx) blink.show(S.frame); if (S.mode !== blink.mode) blink.setMode(S.mode); });
renderGroups();
demo.route(true);
