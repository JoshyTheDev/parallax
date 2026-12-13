// Science results panel. Display only: every value comes from GET /api/science; absent values render as an em dash.
// Public demonstration copy (demo/overlay): recorded file, no refresh timer, the credible definition shown in full.
// Categories are never merged: known-object recoveries, unidentified candidates, rejected linkages, precovery results.
import { get } from './api.js';
import * as F from './fmt.js';

const { esc, DASH } = F;
const n = (v, d = 0) => F.fin(v) ? v.toFixed(d) : DASH;
const sect = (title, right, body) => `<section class="nw-sec"><h4 class="rs-h">${esc(title)}${right ? `<span class="nw-hr mono">${right}</span>` : ''}</h4>${body}</section>`;
const table = (cols, rows, empty) => rows.length
  ? `<div class="nw-scroll"><table class="rs-t nw-t"><thead><tr>${cols.map(c => `<th class="${c[1] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<p class="rs-state">${esc(empty)}</p>`;
const jdIso = jd => F.fin(jd) ? new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 16).replace('T', ' ') : DASH;
const VERDICT = { image_confirmed: 'ok', static_source: 'err', not_detected: 'err', inconclusive: 'warn', unavailable: 'warn' };
const verdict = v => v ? `<span class="nw-s ${VERDICT[v] || ''}">${esc(v.replace(/_/g, ' '))}</span>` : '<span class="dim">not attempted</span>';
const level = v => v ? `<span class="nw-s ${v === 'strong' ? 'ok' : v === 'plausible' ? 'warn' : 'err'}">${esc(v)}</span>` : DASH;
const gifUrl = u => window.ParallaxDemo ? window.ParallaxDemo.mapUrl(u) : u;
const sci = e => F.fin(e) ? (e < 1e-3 ? e.toExponential(1) : e.toFixed(3)) : DASH;

function spark(series, key) {
  const v = series.slice().reverse().map(r => r[key] || 0); const m = Math.max(1, ...v);
  const w = 240, h = 34, bw = w / v.length;
  return `<svg class="sc-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(key)} per hour, last ${v.length} h">${v.map((x, i) => `<rect x="${(i * bw).toFixed(1)}" y="${(h - x / m * h).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${(x / m * h).toFixed(1)}" fill="var(--accent, #e5bb66)"><title>${x} in hour −${v.length - i}</title></rect>`).join('')}</svg>`;
}

export class Science {
  constructor({ onTracklet } = {}) { this.onTracklet = onTracklet; this.open = false; this.build(); }
  build() {
    document.body.insertAdjacentHTML('beforeend', `
<aside class="nw sc" id="sc" hidden aria-label="Science results">
  <div class="ph"><span class="ph-l">Science</span><span class="ph-c mono" id="sc-age"></span>
    <span class="ph-r"><button class="ib" id="sc-x" type="button" title="Close (S)" aria-label="Close science panel">×</button></span></div>
  <div class="loadline" id="sc-load"></div>
  <div class="nw-body" id="sc-body"></div>
</aside>`);
    document.querySelector('.topbar #open-search')?.insertAdjacentHTML('beforebegin', '<button class="btn" id="open-science" type="button" title="Science results (S)">Science</button>');
    this.el = document.getElementById('sc'); this.body = document.getElementById('sc-body');
    document.getElementById('open-science').onclick = () => this.toggle();
    document.getElementById('sc-x').onclick = () => this.close();
    this.body.addEventListener('click', e => {
      const r = e.target.closest('[data-track]'); if (!r || e.target.closest('a')) return;
      this.close(); this.onTracklet?.(r.dataset.track);
    });
  }
  toggle() { this.open ? this.close() : this.show(); }
  show() { this.open = true; document.body.classList.add('panel-open'); this.el.hidden = false; this.tick(); }
  close() { this.open = false; document.body.classList.remove('panel-open'); this.el.hidden = true; clearTimeout(this.timer); }
  async tick() {
    clearTimeout(this.timer); if (!this.open) return;
    const ld = document.getElementById('sc-load'); ld.classList.add('on');
    try { this.data = await get('/api/science'); this.err = null; } catch (e) { this.err = e; }
    ld.classList.remove('on'); this.render();

  }
  render() {
    if (this.err && !this.data) { this.body.innerHTML = `<p class="rs-state err">Science summary not in the public demonstration: <span class="mono">${esc(this.err.message)}</span>. No data substituted.</p>`; return; }
    const d = this.data; if (!d) return;
    document.getElementById('sc-age').textContent = `recorded ${new Date(d.generated * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
    const K = d.known_recoveries, C = d.candidates;
    let h = `<p class="rs-state">${esc(d.note)}</p>`;
    h += `<div class="nw-status sc-tiles">
      <div title="${esc(C.credible_definition ?? '')}"><span class="lbl">credible unidentified candidates</span><b class="mono">${C.credible ?? 0}</b><span class="dim"> distinct objects, of ${C.count} listed${C.duplicates ? ` (${C.duplicates} duplicate)` : ''} · ${C.strong} strong · ${C.image_confirmed} image-confirmed</span></div>
      <div><span class="lbl">known objects recovered</span><b class="mono">${K.unique_objects}</b><span class="dim"> objects · ${K.tracklets} tracklets</span></div>
      <div><span class="lbl">rejected linkages (kept)</span><b class="mono">${d.rejected_linkages}</b></div>
      <div><span class="lbl">potential precoveries</span><b class="mono">${d.precoveries.filter(p => /precovery/.test(p.classification || '')).length}</b><span class="dim"> list entries · unconfirmed</span></div>
      <div><span class="lbl">confirmed discoveries</span><b class="mono">0</b><span class="dim"> manual review only</span></div></div>
    <p class="rs-note">Credible means: ${esc(C.credible_definition ?? DASH)}.</p>`;
    const fields = Object.entries(d.fields);
    h += sect('Fields searched', '', table([['survey / method'], ['groups', 'r'], ['sky area deg²', 'r'], ['linked', 'r'], ['kept', 'r'], ['strong', 'r'], ['rejected', 'r'], ['per hour, last 48 h']],
      fields.map(([k, f]) => `<tr><td>${esc(k)}</td><td class="mono r">${f.groups}</td><td class="mono r">${n(f.area_deg2, 2)}</td><td class="mono r">${f.linked}</td><td class="mono r">${f.kept}</td><td class="mono r">${f.strong}</td><td class="mono r">${f.rejected}</td><td>${spark(d.throughput_groups_per_hour, k)}</td></tr>`), 'No fields searched yet.'));
    h += sect('Data providers', 'requests recorded by the archive client', table([['provider'], ['requests', 'r'], ['ok', 'r'], ['MB', 'r'], ['s', 'r']],
      d.providers.map(p => `<tr><td>${esc(p.provider)}</td><td class="mono r">${p.requests}</td><td class="mono r">${p.ok}</td><td class="mono r">${n(p.megabytes, 1)}</td><td class="mono r">${n(p.seconds, 0)}</td></tr>`), 'No archive requests recorded.'));
    h += sect('Unidentified candidates', `not discoveries · awaiting further observations · expected chance linkages among those estimated: ${sci(C.expected_chance_total)}${C.unestimated ? ` (${C.unestimated} without an estimate)` : ''}`, table(
      [['animation'], ['tracklet'], ['date (UTC)'], ['RA Dec'], ['″/h', 'r'], ['epochs', 'r'], ['profile'], ['confidence', 'r'], ['level'], ['E(false)', 'r'], ['image check'], ['other nights'], ['status']],
      C.items.map(r => `<tr class="sc-row" data-track="${esc(r.id)}" title="Open tracklet ${esc(r.id)}"><td>${r.gif && gifUrl(r.gif) ? `<img class="sc-gif" src="${esc(gifUrl(r.gif))}" alt="animation ${esc(r.id)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'dim sc-gif-note',textContent:'This image is not included in the public demonstration. Recorded measurements remain available.'}))">` : '<span class="dim">' + (r.gif ? 'Replay unavailable' : '—') + '</span>'}</td><td class="mono">${esc(r.id)}</td><td class="mono">${jdIso(r.jd)}</td><td class="mono">${F.fin(r.ra) ? `${F.ra(r.ra)} ${F.dec(r.dec)}` : DASH}</td><td class="mono r">${n(r.speed_arcsec_hour, 1)}</td><td class="mono r">${r.epochs}</td><td>${esc(r.profile ?? DASH)}</td><td class="mono r">${n(r.confidence, 2)}</td><td>${level(r.level)}</td><td class="mono r">${sci(r.expected_false_linkages)}</td><td>${verdict(r.image)}</td><td>${esc((r.arc || 'not attempted').replace(/_/g, ' '))}</td><td class="mono">${r.duplicate_of ? `<span class="dim">same detections as ${esc(r.duplicate_of)}</span> · ` : r.credible ? '<b>credible</b> · ' : ''}${esc((r.classification || '').replace(/_/g, ' '))}</td></tr>`),
      'No unidentified candidate has passed the evidence thresholds. A lack of candidates is a valid scientific outcome.'));
    h += sect('Known-object recoveries', `${K.unique_objects} objects · ${Object.entries(K.by_survey).map(([k, v]) => `${k}: ${v}`).join(' · ')}`, table(
      [['object'], ['survey'], ['date (UTC)'], ['″/h', 'r'], ['epochs', 'r'], ['confidence', 'r'], ['image check'], ['obs. codes']],
      K.recent.map(r => `<tr class="sc-row" data-track="${esc(r.id)}"><td>${esc(r.object ?? DASH)}</td><td>${esc(r.survey ?? DASH)}</td><td class="mono">${jdIso(r.jd)}</td><td class="mono r">${n(r.speed_arcsec_hour, 1)}</td><td class="mono r">${r.epochs}</td><td class="mono r">${n(r.confidence, 2)}</td><td>${verdict(r.image)}</td><td class="mono">${esc(r.stations.join(' ') || DASH)}</td></tr>`), 'No known objects recovered yet.'));
    h += sect('Precovery searches', 'labels come from each search’s own novelty and association checks', table([['target'], ['classification'], ['summary']],
      d.precoveries.map(p => `<tr><td class="mono">${esc(p.target ?? p.file)}</td><td>${esc(p.classification ?? DASH)}</td><td>${esc(typeof p.summary === 'object' ? JSON.stringify(p.summary) : (p.summary ?? ''))}</td></tr>`), 'No precovery results recorded.'));
    h += sect('Image confirmation outcomes', '', `<p class="mono">${Object.entries(d.image_confirmation).map(([k, v]) => `${esc(k)}: ${v}`).join(' · ') || DASH}</p>`);
    this.body.innerHTML = h;
  }
}
