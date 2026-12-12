'use strict';
// Live Research, public demonstration (demo/overlay): a replay of the recorded event log
// data/api/replay/events.json (demo/CONTRACT.md section 4) in the production Live Research layout.
// The playback state at time t is the last event with event.t <= t, or `initial` before the first event, so the
// counts change only at recorded events. Only the playback clock is a demonstration device; nothing is simulated.
const el = id => document.getElementById(id);
const esc = v => String(v ?? '—').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const num = v => Number.isFinite(v) ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : '—';
const iso = t => new Date(t * 1000).toISOString();
const utc = t => iso(t).slice(5, 19).replace('T', ' ');
const hms = t => iso(t).slice(11, 19);
const span = secs => { const n = Math.max(0, Math.round(secs)); return n < 60 ? `${n} s` : n < 3600 ? `${Math.floor(n / 60)} min` : `${Math.floor(n / 3600)} h ${Math.floor(n / 60) % 60} min`; };
const update = (id, html) => { const e = el(id); if (e && e.innerHTML !== html) e.innerHTML = html; };
const simple = () => document.documentElement.dataset.view !== 'advanced';
const R = window.ParallaxDemo.replay;

const SPEEDS = [1, 10, 60, 300, 1800];
const KIND = { survey: 'Survey', identify: 'Identification', validate: 'Verification', candidate: 'Candidate', precovery: 'Precovery', orbit: 'Orbit fitting', scheduler: 'Scheduler', research: 'Research', archive: 'Archive', system: 'System' };
// Stat labels follow the production Live page; categories stay separate and are never summed.
const LABEL = {
  field_nights_ps1: 'Pan-STARRS1 catalogue field-nights', image_fields: 'Image fields (ZTF, PS1 warps)', tracklets_kept: 'Tracklets kept',
  rejected_linkages: 'Rejected linkages', known_recoveries: 'Known recoveries (tracklets)', unique_known_objects: 'Known objects recovered',
  potential_precoveries: 'Potential precoveries (unconfirmed)', image_confirmed: '↳ Image-confirmed tracklets', candidates: 'Unidentified tracklets listed',
  candidates_credible: 'Credible unidentified candidates', historical_searches_complete: 'Targeted historical searches complete',
  research_tasks_complete: 'Research tasks complete', investigations_complete: 'Investigations complete', orbit_fits: 'Orbit fits recorded', scheduler_runs: 'Scheduler runs recorded'};
const GROUPS = [
  ['Identifications', ['unique_known_objects', 'known_recoveries']],
  ['Preliminary evidence', ['potential_precoveries', 'candidates_credible', 'candidates', 'image_confirmed']],
  ['Manually reviewed', ['discoveries']],
  ['Survey work', ['field_nights_ps1', 'image_fields', 'tracklets_kept', 'rejected_linkages']],
  ['Research', ['historical_searches_complete', 'research_tasks_complete', 'investigations_complete', 'orbit_fits', 'scheduler_runs']]];

let D, E = [], t0 = 0, t1 = 0, t = 0, playing = false, speed = 60, kind = '', expanded = false;
let shownIdx = null, lastPaint = 0, lastFrame = 0, raf = 0, byKind = {};

function href(ref) {
  if (!ref?.id) return null;
  const id = encodeURIComponent(ref.id);
  return { tracklet: `index.html#t=${id}`, group: `index.html#g=${id}`, investigation: `index.html#inv=${id}`, association: `index.html#assoc=${id}`, object: `index.html#precovery=${id}`, case: `index.html#precovery=${id}` }[ref.type] || null;
}
const refLabel = r => ({ tracklet: 'tracklet', group: 'field', investigation: 'investigation', association: 'association', object: 'object', case: 'case' }[r.type] || r.type);
const statsAt = i => (i < 0 ? D.initial : E[i].stats) || {};
const val = (s, k) => k === 'discoveries' ? 0 : s[k];
// Number of events of a kind with index <= i (binary search in that kind's index list).
function countKind(k, i) { const L = byKind[k] || []; let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m] <= i) lo = m + 1; else hi = m; } return lo; }
function lastOf(kinds, i, limit) { const out = []; for (let j = i; j >= 0 && out.length < limit; j--) if (kinds.includes(E[j].kind)) out.push(E[j]); return out; }

/* ── player ── */
function buildPlayer() {
  update('now', `<div class="player">
    <div class="state-main state-scheduled"><div class="badge"><i aria-hidden="true"></i><span id="pl-state">Paused</span></div>
      <h3 id="pl-clock" class="mono">—</h3>
      <p class="explain" id="pl-note"></p></div>
    <div class="pl-ctl">
      <button type="button" id="pl-prev" title="Previous recorded event (←)">‹ Previous event</button>
      <button type="button" id="pl-play" class="pl-play" aria-pressed="false" title="Play or pause (Space)">Play</button>
      <button type="button" id="pl-next" title="Next recorded event (→)">Next event ›</button>
      <div class="pl-speed" role="group" aria-label="Demonstration clock speed"><span class="label">Demonstration clock speed</span>${SPEEDS.map(s => `<button type="button" data-speed="${s}" aria-pressed="${s === speed}">${s}×</button>`).join('')}</div>
    </div>
    <label class="pl-scrub"><span class="label">Recorded time</span><input type="range" id="pl-range" min="${t0}" max="${t1}" step="1" value="${t}" aria-label="Replay position, recorded time UTC"><span class="pl-ends mono"><span>${hms(t0)}</span><span id="pl-pos"></span><span>${hms(t1)} UTC</span></span></label>
    <div id="pl-cur" class="pl-cur" aria-live="polite"></div></div>`);
  el('pl-play').onclick = () => playing ? pause() : play();
  el('pl-prev').onclick = () => { pause(); const i = R.indexAt(t - 0.001); seek(i >= 0 ? E[i].t : t0); };
  el('pl-next').onclick = () => { pause(); const i = R.indexAt(t); seek(E[i + 1]?.t ?? t1); };
  el('now').querySelector('.pl-speed').onclick = e => { const b = e.target.closest('[data-speed]'); if (!b) return; speed = +b.dataset.speed; syncSpeed(); writeHash(); };
  const r = el('pl-range');
  r.addEventListener('input', () => { pause(); seek(+r.value, true); });
  r.addEventListener('change', () => writeHash());
}
function syncSpeed() { el('now').querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.speed === speed))); clock(); }
function play() {
  if (t >= t1) t = t0;
  playing = true; lastFrame = performance.now();
  el('pl-play').textContent = 'Pause'; el('pl-play').setAttribute('aria-pressed', 'true');
  el('now').querySelector('.state-main').className = 'state-main state-active';
  el('pl-state').textContent = `Playing · ${speed}× demonstration clock`;
  if (!raf) raf = requestAnimationFrame(frame);
}
function pause() {
  if (!playing) return;
  playing = false; cancelAnimationFrame(raf); raf = 0;
  el('pl-play').textContent = 'Play'; el('pl-play').setAttribute('aria-pressed', 'false');
  el('now').querySelector('.state-main').className = 'state-main state-scheduled';
  el('pl-state').textContent = t >= t1 ? 'End of the recorded window' : 'Paused';
  paint(true); writeHash();
}
// One animation frame: advance the demonstration clock; re-render the record only when the event index changes,
// and at most every 120 ms while playing, so a fast clock does not re-render the page on every frame.
function frame(now) {
  raf = 0; if (!playing) return;
  const dt = Math.min(0.25, (now - lastFrame) / 1000); lastFrame = now;
  t = Math.min(t1, t + dt * speed);
  clock();
  if (now - lastPaint > 120) { paint(); lastPaint = now; }
  if (t >= t1) { pause(); return; }
  raf = requestAnimationFrame(frame);
}
function seek(x, quiet) { t = Math.max(t0, Math.min(t1, x)); clock(); paint(true); if (!quiet) writeHash(); }
function clock() {
  el('pl-clock').textContent = `${new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ${hms(t)} UTC`;
  el('pl-note').textContent = `Recorded time. ${span(t - t0)} into the ${span(t1 - t0)} recorded window · demonstration clock ${playing ? `running at ${speed}×` : `paused · ${speed}× selected`}.`;
  if (playing) el('pl-state').textContent = `Playing · ${speed}× demonstration clock`;
  const r = el('pl-range'); if (r && document.activeElement !== r) r.value = String(Math.round(t));
  el('pl-pos').textContent = hms(t);
}
function writeHash() { history.replaceState(null, '', `#at=${Math.round(t)}&speed=${speed}${kind ? `&kind=${kind}` : ''}`); }
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const at = +h.get('at'); if (Number.isFinite(at) && at >= t0 && at <= t1) t = at;
  const s = +h.get('speed'); if (SPEEDS.includes(s)) speed = s;
  const k = h.get('kind'); if (k && KIND[k]) kind = k;
}

/* ── record at the replay time ── */
function paint(force) {
  const i = R.indexAt(t);
  if (!force && i === shownIdx) { drawPlayhead(); return; }
  shownIdx = i;
  const e = E[i];
  update('pl-cur', e ? `<span class="label">Last recorded event · ${hms(e.t)} UTC · ${esc(KIND[e.kind] || e.kind)}</span><div>${link(e)}${e.detail ? ` <small>${esc(e.detail)}</small>` : ''}</div>` : '<span class="label">Before the first recorded event</span><div>Counts are those at the start of the recorded window.</div>');
  stats(i); feed(i); panels(i); drawPlayhead();
  el('sync').className = 'good'; el('sync').textContent = `Replay · ${i + 1} of ${E.length} recorded events`;
}
function link(e) { const h = href(e.ref); return h ? `<a href="${esc(h)}" title="Open the evidence for this ${esc(refLabel(e.ref))}">${esc(e.title)}</a>` : esc(e.title); }
function stats(i) {
  const s = statsAt(i), s0 = D.initial || {}, keys = D.stats_keys || Object.keys(s);
  const d = k => { const v = val(s, k) - val(s0, k); return Number.isFinite(v) ? (v > 0 ? `+${num(v)}` : num(v)) : '—'; };
  if (simple()) {
    const tiles = [['Matches to known asteroids', s.unique_known_objects, 'Already in the asteroid catalogues', 'cat-known'],
      ['Possible earlier sightings', s.potential_precoveries, `Of known asteroids · ${num(s.image_confirmed)} tracklets image-checked`, 'cat-prelim', true],
      ['Unidentified candidates', s.candidates_credible, `Credible · of ${num(s.candidates)} unidentified tracklets`, 'cat-prelim', true],
      ['Confirmed discoveries', 0, 'Only after manual review', 'cat-confirmed']];
    update('stats', `<div class="tiles">${tiles.map(([l, v, note, cls, pre]) => `<div class="tile ${cls}"><span>${l}</span><b>${num(v)}</b><small>${note}${pre ? '<br><span class="nyc">Not yet confirmed</span>' : ''}</small></div>`).join('')}</div>
      <p><small>Totals at ${hms(t)} UTC in the recorded replay. Switch to Advanced for every count.</small></p>`);
    return;
  }
  const tiles = [['Known objects recovered', s.unique_known_objects, 'Catalogue identifications', 'cat-known'], ['Potential precoveries', s.potential_precoveries, 'Preliminary · known objects · unconfirmed', 'cat-prelim'],
    ['Credible candidates', s.candidates_credible, 'Preliminary · unidentified', 'cat-prelim'], ['Confirmed discoveries', 0, 'Manual review only', 'cat-confirmed']];
  update('stats', `<div class="tiles">${tiles.map(([l, v, note, cls]) => `<div class="tile ${cls}"><span>${l}</span><b>${num(v)}</b><small>${note}</small></div>`).join('')}</div>
    <table class="record"><thead><tr><th>Outcome</th><th>Window start</th><th>Change</th><th>At ${hms(t)}</th></tr></thead>${GROUPS.map(([name, ks]) => {
      const rows = ks.filter(k => k === 'discoveries' || keys.includes(k));
      return rows.length ? `<tbody><tr class="group"><th colspan="4" scope="colgroup">${name}</th></tr>${rows.map(k => `<tr><td>${k === 'discoveries' ? 'Confirmed discoveries' : esc(LABEL[k] || k.replace(/_/g, ' '))}</td><td>${num(val(s0, k))}</td><td>${d(k)}</td><td>${num(val(s, k))}</td></tr>`).join('')}</tbody>` : '';
    }).join('')}</table>
    <p><small>Each count is the value recorded with the last event at or before the replay time; it changes only at recorded events.</small></p>`);
}
function feed(i) {
  const plain = simple(), limit = expanded ? 60 : plain ? 6 : 12;
  const kinds = Object.keys(KIND).filter(k => byKind[k]?.length);
  update('kinds', `<button type="button" data-kind="" aria-pressed="${!kind}">All <span>${num(i + 1)}</span></button>${kinds.map(k => `<button type="button" data-kind="${k}" aria-pressed="${kind === k}">${esc(KIND[k])} <span>${num(countKind(k, i))}</span></button>`).join('')}`);
  const list = [];
  for (let j = i; j >= 0 && list.length < limit; j--) if (!kind || E[j].kind === kind) list.push(E[j]);
  update('events', list.map(r => `<article><time datetime="${iso(r.t)}">${hms(r.t)}<small>${esc(KIND[r.kind] || r.kind)}</small></time><div>${link(r)}${r.detail && (!plain || r.kind === 'identify' || r.kind === 'precovery') ? `<small>${esc(r.detail)}</small>` : ''}</div></article>`).join('') || '<p>No recorded events of this kind yet at this time.</p>');
  const total = kind ? countKind(kind, i) : i + 1;
  el('more').hidden = total <= (plain ? 6 : 12);
  el('more').textContent = expanded ? 'Show fewer events' : 'Show earlier events';
}
const counters = (s, s0, ks) => `<dl class="facts">${ks.filter(k => k in s).map(k => `<div><dt>${esc(LABEL[k] || k)}</dt><dd>${num(s[k])}<small>${s[k] - s0[k] > 0 ? `+${num(s[k] - s0[k])} in this replay` : 'no change in this replay'}</small></dd></div>`).join('')}</dl>`;
const rows = L => L.length ? `<div class="evlist">${L.map(e => `<article><time datetime="${iso(e.t)}">${hms(e.t)}<small>${esc(KIND[e.kind] || e.kind)}</small></time><div>${link(e)}${e.detail ? `<small>${esc(e.detail)}</small>` : ''}</div></article>`).join('')}</div>` : '';
function panels(i) {
  const s = statsAt(i), s0 = D.initial || {};
  if (!simple()) {
    update('p-survey', counters(s, s0, ['field_nights_ps1', 'image_fields', 'tracklets_kept', 'rejected_linkages']) + (rows(lastOf(['survey', 'archive'], i, 6)) || '<p>No survey events yet at this time.</p>'));
    update('p-valid', counters(s, s0, ['potential_precoveries', 'historical_searches_complete', 'image_confirmed', 'candidates', 'candidates_credible'])
      + `<p><small>${num(countKind('validate', i))} post-detection verifications and ${num(countKind('identify', i))} catalogue identifications recorded so far in the replay.</small></p>`
      + (rows(lastOf(['precovery', 'candidate'], i, 6)) || '<p>No precovery or candidate events yet at this time.</p>'));
    const orb = lastOf(['orbit'], i, 6);
    update('p-orbit', counters(s, s0, ['orbit_fits']) + (orb.length ? rows(orb) : `<p>No orbit-fitting events in the recorded window up to this time. The ${num(s.orbit_fits)} recorded fits are listed on the <a href="index.html#orbits">Orbits</a> page.</p>`));
  }
  const runs = lastOf(['scheduler'], i, simple() ? 4 : 8);
  update('p-sched', (simple() ? '' : counters(s, s0, ['scheduler_runs', 'research_tasks_complete'])) + (rows(runs) || '<p>No scheduler runs recorded yet at this time.</p>')
    + `<p><small>Recorded runs of the research scheduler (research_runs), in the order they happened. ${num(countKind('research', i))} research task events so far.</small></p>`);
}

/* ── hourly activity, drawn once; only the playhead moves ── */
function charts() {
  const h0 = Math.floor(t0 / 3600) * 3600, n = Math.ceil((t1 - h0) / 3600), W = 288, top = 14, base = 66, bw = W / n;
  const kinds = [['survey', 'Survey events'], ['identify', 'Catalogue identifications'], ['candidate', 'Unidentified tracklets retained'], ['scheduler', 'Scheduler runs']];
  update('charts', kinds.map(([k, title]) => {
    const bins = Array(n).fill(0); for (const j of byKind[k] || []) bins[Math.min(n - 1, Math.floor((E[j].t - h0) / 3600))]++;
    const m = Math.max(1, ...bins);
    return `<figure><figcaption>${title}<b>${num(bins.reduce((a, b) => a + b, 0))}</b></figcaption><svg viewBox="0 0 ${W} 84" role="img" aria-label="${title} per hour in the recorded window" data-h0="${h0}" data-n="${n}">
      <path class="grid" d="M0 ${top}H${W} M0 ${base}H${W}"/><text class="ax" x="0" y="${top - 4}">${m} / h</text>
      ${bins.map((v, j) => { const ht = Math.max(v > 0 ? 1.5 : 0, v / m * (base - top)); return `<rect class="col" data-end="${h0 + (j + 1) * 3600}" x="${(j * bw + 1).toFixed(1)}" width="${(bw - 2).toFixed(1)}" y="${(base - ht).toFixed(1)}" height="${ht.toFixed(1)}" rx="1"><title>${hms(h0 + j * 3600).slice(0, 5)} UTC · ${v}</title></rect>`; }).join('')}
      <line class="playhead" x1="0" x2="0" y1="${top - 2}" y2="${base + 2}"/>
      <g class="ax"><text y="81">${hms(h0).slice(0, 5)}</text><text x="${W}" y="81" text-anchor="end">${hms(h0 + n * 3600).slice(0, 5)} UTC</text></g></svg></figure>`;
  }).join('') + '<p class="note"><small>Bars count recorded events per hour. The gold line is the replay time; later hours are dimmed.</small></p>');
}
function drawPlayhead() {
  document.querySelectorAll('#charts svg').forEach(s => {
    const h0 = +s.dataset.h0, n = +s.dataset.n, x = ((t - h0) / (n * 3600) * 288).toFixed(1);
    const l = s.querySelector('.playhead'); l.setAttribute('x1', x); l.setAttribute('x2', x);
    s.querySelectorAll('rect.col').forEach(r => r.classList.toggle('future', +r.dataset.end - 3600 > t));
  });
}

/* ── boot ── */
el('more').onclick = () => { expanded = !expanded; feed(shownIdx); };
el('kinds').onclick = e => { const b = e.target.closest('[data-kind]'); if (!b) return; kind = b.dataset.kind; feed(shownIdx); writeHash(); };
document.addEventListener('keydown', e => {
  const tag = document.activeElement?.tagName || '';
  if (!D || /INPUT|SELECT|TEXTAREA/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A') { e.preventDefault(); playing ? pause() : play(); }
  if (e.key === 'ArrowRight') el('pl-next').click();
  if (e.key === 'ArrowLeft') el('pl-prev').click();
});
document.addEventListener('parallax-view', () => { expanded = false; if (D) paint(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
R.load().then(d => {
  if (!d || !Array.isArray(d.events) || !d.events.length) { update('now', '<p>The recorded replay is not in the public demonstration.</p>'); el('sync').textContent = 'Replay unavailable'; el('sync').className = 'bad'; return; }
  D = d; E = d.events;
  t0 = d.window?.start_epoch ?? E[0].t; t1 = Math.max(d.window?.end_epoch ?? 0, E[E.length - 1].t);
  E.forEach((e, j) => (byKind[e.kind] ||= []).push(j));
  t = t0; readHash();
  buildPlayer(); syncSpeed(); charts();
  update('defs', `<p>${esc(d.speed_note || '')}</p><p>The replay covers ${hms(t0)} to ${hms(t1)} UTC on 12 December 2026, with ${num(E.length)} recorded events. Counts come from the event log and cover the whole survey record at each moment. Potential precoveries count objects; the Science page lists entries, and one object can have several. Candidates and precoveries are preliminary. The confirmed-discovery count is 0 and automated detections cannot change it.</p>`);
  paint(true);
});
