'use strict';
// Visual components of the public demonstration (demo/overlay): the heliocentric orbit view on the home page,
// the observation inspector and the results explorer. Every value drawn comes from the recorded data tree:
// orbital elements from JPL SBDB (data/api/orbits/sbdb.json), frames and positions from data/api/inspect/.
// Nothing is enhanced, interpolated into images or simulated.

const localMotionReduced = () => { try { return localStorage.getItem('parallax-motion') === 'reduce'; } catch { return false; } };
const RAD = Math.PI / 180, J2000 = 2451545.0, K = 0.01720209895; // Gaussian gravitational constant (rad/day)
// Arc extension: whole days below a year, otherwise years to one decimal. Used everywhere so values agree.
export const fmtExt = d => { const n = Math.round(d); return n < 365 ? `+${n} d` : `+${(n / 365.25).toFixed(1)} yr`; };
export const jd2iso = jd => Number.isFinite(jd) ? new Date((jd - 2440587.5) * 864e5).toISOString().slice(0, 10) : '—';
export const iso2jd = s => Date.parse(s + 'T00:00:00Z') / 864e5 + 2440587.5;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── two-body positions ── */
function kepler(M, e) { let E = M + e * Math.sin(M); for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return E; }
function xyz(o, E) {
  const x = o.a * (Math.cos(E) - o.e), y = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const cO = Math.cos(o.om * RAD), sO = Math.sin(o.om * RAD), cw = Math.cos(o.w * RAD), sw = Math.sin(o.w * RAD), ci = Math.cos(o.i * RAD), si = Math.sin(o.i * RAD);
  return [(cO * cw - sO * sw * ci) * x + (-cO * sw - sO * cw * ci) * y, (sO * cw + cO * sw * ci) * x + (-sO * sw + cO * cw * ci) * y, (sw * si) * x + (cw * si) * y];
}
const meanMotion = a => K / Math.pow(a, 1.5); // rad/day
export function posAt(o, jd) { const M = o.ma * RAD + meanMotion(o.a) * (jd - o.epoch_jd); return xyz(o, kepler(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), o.e)); }
// Planets: JPL approximate Keplerian elements (Standish), J2000, valid 1800-2050; mean longitude L, perihelion varpi.
export const PLANETS = [
  { name: 'Earth', a: 1.00000261, e: 0.01671123, i: -0.00001531, L: 100.46457166, Ld: 35999.37244981, vp: 102.93768193, om: 0 },
  { name: 'Mars', a: 1.52371034, e: 0.09339410, i: 1.84969142, L: -4.55343205, Ld: 19140.30268499, vp: -23.94362959, om: 49.55953891 },
  { name: 'Jupiter', a: 5.20288700, e: 0.04838624, i: 1.30439695, L: 34.39644051, Ld: 3034.74612775, vp: 14.72847983, om: 100.47390909 },
].map(p => ({ ...p, w: p.vp - p.om, ma: p.L - p.vp, epoch_jd: J2000, planet: true }));
export function planetAt(p, jd) { const T = (jd - J2000) / 36525, M = (p.L + p.Ld * T - p.vp) * RAD; return xyz(p, kepler(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), p.e)); }
export function ring(o, n = 256) { const pts = []; for (let k = 0; k <= n; k++) pts.push(xyz(o, (k / n) * 2 * Math.PI)); return pts; }

/* ── Orbit view ── */
export class OrbitView {
  // host: element to fill; data: sbdb.json; focus: designation to highlight; events: [{jd,label,kind}]
  constructor(host, data, { focus, events = [], onSelect } = {}) {
    this.host = host; this.events = events; this.onSelect = onSelect;
    this.objs = (data?.objects || []).filter(o => [o.a, o.e, o.i, o.om, o.w, o.ma, o.epoch_jd].every(Number.isFinite) && o.e < 1);
    this.objs.forEach(o => { o.ring = ring(o, 200); });
    PLANETS.forEach(p => { p.ring = ring(p, 256); });
    this.sel = this.objs.find(o => o.target === focus) || this.objs[0];
    this.focus = this.sel;
    const ev = events.map(e => e.jd).filter(Number.isFinite);
    this.t0 = Math.min(...ev) - 120; this.t1 = Math.max(...ev) + 120;
    this.jd = ev[0] ?? this.t0;
    this.az = -0.5; this.tilt = 1.0; this.play = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.rate = 30; // days per second of playback
    host.innerHTML = `<canvas class="ov-c" aria-label="Heliocentric view of the orbits of Earth, Mars, Jupiter and ${this.objs.length} asteroids with potential precoveries"></canvas><div class="ov-lab" aria-hidden="true"></div>`;
    this.c = host.querySelector('canvas'); this.lab = host.querySelector('.ov-lab');
    this.c.addEventListener('pointerdown', e => this.down(e));
    this.c.addEventListener('pointermove', e => this.moveHover(e));
    addEventListener('pointerup', () => { this.drag = null; });
    new ResizeObserver(() => this.size()).observe(host);
    this.size();
    this.visible = false;
    this.wake = () => {
      const on = this._play && this.visible && !document.hidden && this.host.isConnected;
      if (!on && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
      if (on && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(loop); }
    };
    const loop = t => {
      this.raf = 0; if (!this._play || !this.visible || document.hidden || !this.host.isConnected) return;
      const dt = Math.min(.1,(t-this.last)/1000); this.last=t;
      this.jd += dt*this.rate; if(this.jd>this.t1)this.jd=this.t0;
      this.ontime?.(this.jd); this.draw(); this.raf=requestAnimationFrame(loop);
    };
    this._play = this.play && !localMotionReduced();
    Object.defineProperty(this,'play',{get:()=>this._play,set:v=>{this._play=v;this.wake();}});
    new IntersectionObserver(([e])=>{this.visible=e.isIntersecting;this.wake();}).observe(host);
    document.addEventListener('visibilitychange',this.wake);
    document.addEventListener('parallax-theme',()=>this.draw());
  }
  hidden() { return !this.host.offsetParent; }
  size() { const r = this.host.getBoundingClientRect(), d = devicePixelRatio || 1; this.w = r.width; this.h = r.height; this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d); this.c.style.width = r.width + 'px'; this.c.style.height = r.height + 'px'; this.d = d; this.draw(); }
  reset() { this.az = -0.5; this.tilt = 1.0; this.draw(); }
  setTime(jd) { this.jd = jd; this.draw(); }
  select(o) { this.sel = o; this.onSelect?.(o); this.draw(); }
  proj([X, Y, Z]) {
    const ca = Math.cos(this.az), sa = Math.sin(this.az), x = X * ca - Y * sa, y = X * sa + Y * ca;
    const ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
    // The main belt fills the panel; Jupiter's orbit may run past the edge.
    const cx = this.w / 2, cy = this.h / 2;
    const s = Math.min(this.w / 2 / 3.7, this.h / 2 / (3.6 * Math.cos(this.tilt) + 0.45));
    return [cx + x * s, cy - (y * ct + Z * st) * s, y * st - Z * ct];
  }
  down(e) {
    const hit = this.pick(e);
    if (hit) { this.select(hit); return; }
    this.drag = { x: e.clientX, az: this.az, y: e.clientY, tilt: this.tilt };
    const mv = ev => { if (!this.drag) { removeEventListener('pointermove', mv); return; } this.az = this.drag.az + (ev.clientX - this.drag.x) * 0.006; this.tilt = Math.max(0.15, Math.min(1.35, this.drag.tilt + (ev.clientY - this.drag.y) * 0.004)); this.draw(); };
    addEventListener('pointermove', mv);
  }
  pick(e) {
    const r = this.c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 14;
    for (const o of this.objs) { const [x, y] = this.proj(posAt(o, this.jd)); const d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  moveHover(e) { const h = this.pick(e); if (h !== this.hover) { this.hover = h; this.c.style.cursor = h ? 'pointer' : 'grab'; this.draw(); } }
  path(ctx, pts) { ctx.beginPath(); pts.forEach((p, k) => { const [x, y] = this.proj(p); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); }
  draw() {
    const ctx = this.c.getContext('2d'), light = document.documentElement.dataset.theme === 'light';
    const ink = light ? '26,31,38' : '228,232,238', gold = light ? '138,106,32' : '201,171,101';
    ctx.setTransform(this.d, 0, 0, this.d, 0, 0); ctx.clearRect(0, 0, this.w, this.h);
    // Reference plane: 1 AU rings, faint.
    ctx.lineWidth = 1;
    for (const r of [1, 2, 3, 4, 5]) { this.path(ctx, Array.from({ length: 129 }, (_, k) => [r * Math.cos(k / 64 * Math.PI), r * Math.sin(k / 64 * Math.PI), 0])); ctx.strokeStyle = `rgba(${ink},.045)`; ctx.stroke(); }
    // Asteroid orbits.
    for (const o of this.objs) {
      if (o === this.sel) continue;
      this.path(ctx, o.ring); ctx.strokeStyle = `rgba(${ink},${o === this.hover ? .35 : .085})`; ctx.stroke();
    }
    // Planet orbits.
    for (const p of PLANETS) { this.path(ctx, p.ring); ctx.strokeStyle = `rgba(${ink},.32)`; ctx.lineWidth = 1; ctx.stroke(); }
    // Selected orbit.
    if (this.sel) { this.path(ctx, this.sel.ring); ctx.strokeStyle = `rgba(${gold},.85)`; ctx.lineWidth = 1.4; ctx.stroke(); ctx.lineWidth = 1; }
    // Sun.
    const [sx, sy] = this.proj([0, 0, 0]); ctx.fillStyle = light ? '#B8860B' : '#E9D7A6'; ctx.beginPath(); ctx.arc(sx, sy, 3.2, 0, 7); ctx.fill();
    // Bodies.
    const labs = [];
    for (const o of this.objs) {
      const [x, y] = this.proj(posAt(o, this.jd)), on = o === this.sel;
      ctx.fillStyle = on ? `rgb(${gold})` : `rgba(${ink},${o === this.hover ? .95 : .55})`;
      ctx.beginPath(); ctx.arc(x, y, on ? 3.4 : 1.8, 0, 7); ctx.fill();
      if (o === this.hover && !on) labs.push([x, y, o.target, '']);
    }
    let earth;
    for (const p of PLANETS) {
      const q = planetAt(p, this.jd), [x, y] = this.proj(q); if (p.name === 'Earth') earth = q;
      ctx.fillStyle = `rgba(${ink},.95)`; ctx.beginPath(); ctx.arc(x, y, p.name === 'Jupiter' ? 3.6 : 2.6, 0, 7); ctx.fill();
      labs.push([x, y, p.name, 'pl']);
    }
    // Line of sight from Earth to the selected asteroid near a recorded observation date.
    if (this.sel && earth) {
      const near = this.events.find(e => Math.abs(e.jd - this.jd) < 40 && e.sight);
      const a = posAt(this.sel, this.jd), [ex, ey] = this.proj(earth), [ax, ay] = this.proj(a);
      if (near) {
        const fade = 1 - Math.abs(near.jd - this.jd) / 40;
        ctx.setLineDash([3, 4]); ctx.strokeStyle = `rgba(${gold},${.75 * fade})`; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ax, ay); ctx.stroke(); ctx.setLineDash([]);
      }
      labs.push([ax, ay, this.sel.target, 'sel']);
    }
    this.lab.innerHTML = labs.map(([x, y, t, k, o = 1]) => `<span class="ov-t ${k}${x > this.w - 150 ? ' lt' : ''}" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px);opacity:${o.toFixed(2)}">${esc(t)}</span>`).join('');
  }
}

/* ── Observation inspector ── */
export class Inspector {
  // host: element; rec: data/api/inspect/<id>.json; base: url prefix for images
  constructor(host, rec, { base = 'data/', compact = false, onFrame } = {}) {
    this.onFrame = onFrame;
    this.host = host; this.rec = structuredClone(rec); this.is764 = rec.id === '764647-2010'; this.originalFrames = structuredClone(rec.frames); this.k = 0; this.zoom = 1; this.px = 0; this.py = 0;
    this.lo = 0; this.hi = 255; this.mk = true; this.tr = true; this.compact = compact;
    const F = rec.frames || [];
    const B = (a, label, tip, extra = '') => `<button type="button" class="in-b" data-a="${a}" title="${tip}" ${extra}>${label}</button>`;
    host.innerHTML = `<div class="in ${compact ? 'in-compact' : ''}">
      <div class="in-bar" role="toolbar" aria-label="Image tools">
        <div class="in-g in-frames" role="tablist" aria-label="Exposures">${F.map((f, i) => `<button type="button" role="tab" data-f="${i}" title="Exposure ${i + 1} · ${esc((f.utc || '').slice(11, 19))} UTC (← →)"><span class="mono">${i + 1}</span>${compact ? '' : `<small class="mono">${esc((f.utc || '').slice(11, 16))}</small>`}</button>`).join('')}</div>
        <div class="in-g">${B('blink', 'Blink', 'Blink exposures (Space)', 'aria-pressed="false"')}</div>
        <div class="in-g">${B('out', '−', 'Zoom out (−)', 'aria-label="Zoom out"')}<span class="in-z mono" title="Zoom">1×</span>${B('in', '+', 'Zoom in (+)', 'aria-label="Zoom in"')}${B('fit', 'Fit', 'Fit image (0)')}</div>
        <div class="in-g">${B('mk', 'Marker', 'Detection marker (M)', 'aria-pressed="true"')}${B('tr', 'Track', 'Track through all measured positions (T)', 'aria-pressed="true"')}</div>
        <label class="in-g in-ct" title="Black and white points of the stored 8-bit pixels"><span>Contrast</span><input type="range" min="0" max="100" value="0" data-a="ct" aria-label="Contrast"></label>
      </div>
      <div class="in-stage" tabindex="0" aria-label="Exposure viewer">
        <canvas class="in-c"></canvas><svg class="in-o" aria-hidden="true"></svg>
        <div class="in-hud"><span class="in-utc mono"></span><span class="in-meta mono"></span></div>
      </div></div>`;
    this.stage = host.querySelector('.in-stage'); this.c = host.querySelector('.in-c'); this.svg = host.querySelector('.in-o');
    this.imgs = F.map(f => { const im = new Image(); im.decoding = 'async'; im.src = base + f.src; im.onload = () => { this.raw = null; this.draw(); }; return im; });
    host.querySelector('.in-bar').addEventListener('click', e => this.act(e));
    host.querySelector('[data-a="ct"]').addEventListener('input', e => { const v = +e.target.value / 100; this.lo = Math.round(v * 90); this.hi = Math.round(255 - v * 150); this.cache = {}; this.draw(); });
    this.stage.addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (k === 'arrowright') this.go(this.k + 1); else if (k === 'arrowleft') this.go(this.k - 1);
      else if (k === '+' || k === '=') this.zoomBy(1.5); else if (k === '-') this.zoomBy(1 / 1.5); else if (k === ' ') this.blink();
      else if (k === '0') { this.zoom = 1; this.px = this.py = 0; this.draw(); }
      else if (k === 'm') this.host.querySelector('[data-a="mk"]').click(); else if (k === 't') this.host.querySelector('[data-a="tr"]').click(); else return;
      e.preventDefault();
    });
    this.stage.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.25 : 0.8, e); }, { passive: false });
    this.stage.addEventListener('dblclick', e => this.zoomBy(2, e));
    this.stage.addEventListener('pointerdown', e => {
      const s = { x: e.clientX, y: e.clientY, px: this.px, py: this.py }; this.stage.setPointerCapture(e.pointerId);
      const mv = ev => { this.px = s.px + (ev.clientX - s.x); this.py = s.py + (ev.clientY - s.y); this.clamp(); this.draw(); };
      const up = () => { this.stage.removeEventListener('pointermove', mv); this.stage.removeEventListener('pointerup', up); };
      this.stage.addEventListener('pointermove', mv); this.stage.addEventListener('pointerup', up);
    });
    this.stage.addEventListener('pointermove', e => this.readout(e));
    this.cache = {};
    new ResizeObserver(() => this.draw()).observe(this.stage);
    this.visible = false;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }).observe(this.stage);
    this.go(0);
    if (this.is764) this.loadRegistered(base);
  }
  async loadRegistered(base) {
    const data = await fetch(base + 'api/registered-764647.json').then(r => r.ok ? r.json() : null).catch(() => null);
    if (!data || !this.host.isConnected) return;
    this.registered = data;
    const label = document.createElement('label'); label.className = 'in-g';
    label.innerHTML = '<span>View</span><select aria-label="Exposure alignment"><option value="aligned">Aligned (derived)</option><option value="original">Original</option></select>';
    this.host.querySelector('.in-bar').append(label);
    const setView = () => {
      const aligned = label.querySelector('select').value === 'aligned';
      this.rec.frames.forEach((f,i) => {
        const d = data.frames[i]; f.src = aligned ? d.aligned : d.original; f.utc = d.utc;
        f.positions = (aligned ? d.positions : d.original_positions).map(p => ({...p,x:p.x-.5,y:p.y-.5}));
        if (aligned) {f.north=[0,-40];f.east=[-40,0];f.px_per_arcsec=4;} else {const old=this.originalFrames[i];f.north=old.north;f.east=old.east;f.px_per_arcsec=old.px_per_arcsec;}
      });
      this.cache={}; this.imgs=this.rec.frames.map(f => {const im=new Image();im.onload=()=>this.draw();im.src=base+f.src;return im;});
      this.host.querySelectorAll('[data-f]').forEach((b,i)=>{b.title=`Exposure ${i+1} · ${data.frames[i].utc.slice(11,23)} UTC${i===0?' · flagged, diagnostic only':''}`;const small=b.querySelector('small');if(small)small.textContent=data.frames[i].utc.slice(11,16);});
      this._last = undefined; this.draw();
    };
    label.querySelector('select').onchange=setView;setView();
  }
  act(e) {
    const b = e.target.closest('[data-f],[data-a]'); if (!b || b.type === 'range') return;
    if (b.dataset.f != null) { this.stopBlink(); this.go(+b.dataset.f); return; }
    const a = b.dataset.a;
    if (a === 'blink') this.blink();
    if (a === 'mk') { this.mk = !this.mk; b.setAttribute('aria-pressed', this.mk); this.draw(); }
    if (a === 'tr') { this.tr = !this.tr; b.setAttribute('aria-pressed', this.tr); this.draw(); }
    if (a === 'in') this.zoomBy(1.5); if (a === 'out') this.zoomBy(1 / 1.5);
    if (a === 'fit') { this.zoom = 1; this.px = this.py = 0; this.draw(); }
  }
  blink() { if (this.timer) { this.stopBlink(); return; } this.host.querySelector('[data-a="blink"]').setAttribute('aria-pressed', 'true'); this.timer = setInterval(() => { if (!this.host.isConnected) return this.stopBlink(); if (!this.visible || document.hidden || this.host.closest('[hidden]')) return; this.go(this.k + 1); }, 600); }
  stopBlink() { clearInterval(this.timer); this.timer = null; this.host.querySelector('[data-a="blink"]')?.setAttribute('aria-pressed', 'false'); }
  go(k) { const n = this.rec.frames.length; this.k = ((k % n) + n) % n; this.host.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-selected', String(+b.dataset.f === this.k))); this.draw(); }
  zoomBy(f, e) {
    const z0 = this.zoom, z = Math.max(1, Math.min(12, z0 * f)); if (z === z0) return;
    if (e) { const r = this.stage.getBoundingClientRect(), mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2; this.px = mx - (mx - this.px) * z / z0; this.py = my - (my - this.py) * z / z0; }
    else { this.px *= z / z0; this.py *= z / z0; }
    this.zoom = z; this.clamp(); this.draw();
  }
  clamp() { const m = (this.fitS * this.zoom * (this.rec.frames[0]?.width || 1)) / 2; this.px = Math.max(-m, Math.min(m, this.px)); this.py = Math.max(-m, Math.min(m, this.py)); }
  // Linear black/white point remap of the stored 8-bit pixels. No other processing.
  stretched(im) {
    if (this.lo === 0 && this.hi === 255) return im;
    const key = this.k + ':' + this.lo + ':' + this.hi; if (this.cache[key]) return this.cache[key];
    const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    const x = cv.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data, s = 255 / (this.hi - this.lo);
    for (let j = 0; j < p.length; j += 4) { const v = Math.max(0, Math.min(255, (p[j] - this.lo) * s)); p[j] = p[j + 1] = p[j + 2] = v; }
    x.putImageData(d, 0, 0); return (this.cache[key] = cv);
  }
  draw() {
    const f = this.rec.frames[this.k], im = this.imgs[this.k]; if (!f) return;
    const r = this.stage.getBoundingClientRect(), d = devicePixelRatio || 1; if (!r.width) return;
    this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d);
    const W = f.width, H = f.height; this.fitS = Math.min(r.width / W, r.height / H) * 0.96;
    const s = this.fitS * this.zoom, ox = r.width / 2 + this.px - (W * s) / 2, oy = r.height / 2 + this.py - (H * s) / 2;
    this.geo = { s, ox, oy };
    const ctx = this.c.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = '#05070A'; ctx.fillRect(0, 0, r.width, r.height);
    if (im.complete && im.naturalWidth) { ctx.imageSmoothingEnabled = s < 3; ctx.drawImage(this.stretched(im), ox, oy, W * s, H * s); }
    // Vector overlays, in screen space so they stay crisp at any zoom.
    const P = (f.positions || []).map(p => [ox + (p.x + 0.5) * s, oy + (p.y + 0.5) * s, p.epoch]);
    const ring = Math.max(9, 3.2 * f.px_per_arcsec * s);
    let o = '';
    const cleanP = this.is764 ? P.filter(p => p[2] !== 0) : P;
    if (this.tr && cleanP.length > 1) o += `<polyline class="in-trk" points="${cleanP.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>` + cleanP.map(p => `<circle class="in-tick" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="1.6"/>`).join('');
    if (this.mk) { const c = P.find(p => p[2] === f.epoch); if (c) o += `<circle class="in-mk" ${this.is764 && this.k === 0 ? 'stroke-dasharray="3 3"' : ''} cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${ring.toFixed(1)}"/><path class="in-mk" d="M${(c[0] - ring - 9).toFixed(1)} ${c[1].toFixed(1)}h7M${(c[0] + ring + 2).toFixed(1)} ${c[1].toFixed(1)}h7"/>`; }
    // Compass and 10″ scale bar, from the frame's own WCS.
    const cx = r.width - 46, cy = r.height - 58, nv = f.north || [0, -10], ev = f.east || [-10, 0], L = 22 / Math.hypot(...nv);
    o += `<g class="in-cmp"><line x1="${cx}" y1="${cy}" x2="${(cx + nv[0] * L).toFixed(1)}" y2="${(cy + nv[1] * L).toFixed(1)}"/><line x1="${cx}" y1="${cy}" x2="${(cx + ev[0] * L).toFixed(1)}" y2="${(cy + ev[1] * L).toFixed(1)}"/><text x="${(cx + nv[0] * L * 1.4).toFixed(1)}" y="${(cy + nv[1] * L * 1.4 + 4).toFixed(1)}">N</text><text x="${(cx + ev[0] * L * 1.4).toFixed(1)}" y="${(cy + ev[1] * L * 1.4 + 4).toFixed(1)}">E</text></g>`;
    const bar = 10 * f.px_per_arcsec * s, bl = bar > 160 ? 2 : bar < 30 ? 30 : 10, bw = bl * f.px_per_arcsec * s;
    o += `<g class="in-scale"><line x1="16" y1="${r.height - 22}" x2="${(16 + bw).toFixed(1)}" y2="${r.height - 22}"/><text x="16" y="${r.height - 30}">${bl}″</text></g>`;
    this.svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`); this.svg.innerHTML = o;
    this.host.querySelector('.in-utc').textContent = (f.utc || '').replace('T', ' ').replace('Z', ' UTC');
    this.host.querySelector('.in-meta').textContent = `${this.k + 1} / ${this.rec.frames.length}${this.is764 && this.k === 0 ? " · Flagged — diagnostic only" : ""}`;
    if (this._last !== this.k) { this._last = this.k; this.onFrame?.(this.k, f); }
    this.host.querySelector('.in-z').textContent = (this.zoom < 10 ? this.zoom.toFixed(1).replace('.0', '') : Math.round(this.zoom)) + '×';
  }
  readout() { }
}

/* ── results explorer ── */
export class Explorer {
  constructor(host, rows, { onOpen, preview } = {}) {
    this.host = host; this.rows = rows; this.onOpen = onOpen; this.preview = preview;
    this.q = ''; this.cls = 'pre'; this.img = 'any'; this.ext = false; this.sort = ['date', -1]; this.sel = null;
    const count = k => rows.filter(r => k === 'all' || r.cls === k).length;
    host.innerHTML = `<div class="rx">
      <div class="rx-tools">
        <input class="rx-q" type="search" placeholder="Search objects, tracklets, dates" aria-label="Search results">
        <div class="rx-seg" role="radiogroup" aria-label="Classification">${[['all', 'All'], ['pre', 'Potential precoveries'], ['cand', 'Unidentified candidates'], ['known', 'Known recoveries']].map(([k, l]) => `<button type="button" role="radio" data-cls="${k}" aria-checked="${k === 'pre'}">${l} <span class="mono">${count(k)}</span></button>`).join('')}</div>
        <label class="rx-sel"><span>Image check</span><select data-img><option value="any">Any</option><option value="image_confirmed">Confirmed in images</option><option value="other">Inconclusive or not run</option></select></label>
        <label class="rx-chk"><input type="checkbox" data-ext> Extends the known arc</label>
      </div>
      <div class="rx-main">
        <div class="rx-tbl-w"><table class="rx-tbl"><thead><tr>${[['name', 'Object or tracklet'], ['cls', 'Classification', 'opt2'], ['date', 'Observed'], ['ext', 'Arc extension', 'r'], ['img', 'Image check', 'opt2'], ['val', 'Validation', 'opt']].map(([k, l, c = '']) => `<th class="${c}"><button type="button" data-sort="${k}">${l}<i></i></button></th>`).join('')}</tr></thead><tbody></tbody></table><p class="rx-empty" hidden>No recorded result matches these filters.</p></div>
        <aside class="rx-pv" aria-live="polite"></aside>
      </div></div>`;
    host.querySelector('.rx-q').addEventListener('input', e => { this.q = e.target.value.trim().toLowerCase(); this.render(); });
    host.querySelector('.rx-seg').addEventListener('click', e => { const b = e.target.closest('[data-cls]'); if (!b) return; this.setCls(b.dataset.cls); });
    host.querySelector('[data-img]').addEventListener('change', e => { this.img = e.target.value; this.render(); });
    host.querySelector('[data-ext]').addEventListener('change', e => { this.ext = e.target.checked; this.render(); });
    host.querySelector('thead').addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (!b) return; const k = b.dataset.sort; this.sort = [k, this.sort[0] === k ? -this.sort[1] : (k === 'name' || k === 'cls' ? 1 : -1)]; this.render(); });
    const tb = host.querySelector('tbody');
    tb.addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (tr) this.pick(+tr.dataset.i); });
    tb.addEventListener('keydown', e => {
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const nx = e.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling; if (nx) { nx.focus(); this.pick(+nx.dataset.i); } e.preventDefault(); }
      if (e.key === 'Enter') this.onOpen?.(this.rows[+tr.dataset.i]);
    });
    this.render();
  }
  setCls(k) { this.cls = k; this.host.querySelectorAll('[data-cls]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.cls === k))); this.render(); }
  list() {
    const [k, d] = this.sort, q = this.q;
    return this.rows.map((r, i) => [r, i]).filter(([r]) => (this.cls === 'all' || r.cls === this.cls)
      && (this.img === 'any' || (this.img === 'image_confirmed' ? r.img === 'image_confirmed' : r.img !== 'image_confirmed'))
      && (!this.ext || r.ext > 0)
      && (!q || r.search.includes(q)))
      .sort(([a], [b]) => { const x = a[k] ?? (typeof b[k] === 'string' ? '' : -Infinity), y = b[k] ?? (typeof a[k] === 'string' ? '' : -Infinity); return (x > y ? 1 : x < y ? -1 : 0) * d; });
  }
  render() {
    const L = this.list(), tb = this.host.querySelector('tbody');
    this.host.querySelectorAll('[data-sort]').forEach(b => { const on = b.dataset.sort === this.sort[0]; b.closest('th').setAttribute('aria-sort', on ? (this.sort[1] > 0 ? 'ascending' : 'descending') : 'none'); });
    tb.innerHTML = L.map(([r, i]) => `<tr data-i="${i}" tabindex="0" class="${this.sel === i ? 'on' : ''}"><td><span class="${r.mono ? 'mono' : ''}">${esc(r.name)}</span>${r.sub ? `<small class="mono">${esc(r.sub)}</small>` : ''}</td><td class="opt2"><span class="rx-c ${r.cls}">${esc(r.clsLabel)}</span></td><td class="mono">${esc(r.dateLabel)}</td><td class="mono r">${r.ext > 0 ? `<span class="${r.ext >= 365.25 ? 'g' : ''}">${fmtExt(r.ext)}</span>` : '<span class="dim">—</span>'}</td><td class="opt2">${esc(r.imgLabel)}</td><td class="opt">${esc(r.valLabel)}</td></tr>`).join('');
    this.host.querySelector('.rx-empty').hidden = L.length > 0;
    if (this.sel == null || !L.some(([, i]) => i === this.sel)) { if (L.length) this.pick(L[0][1], true); else this.host.querySelector('.rx-pv').innerHTML = ''; }
  }
  pick(i, quiet) {
    this.sel = i; this.host.querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('on', +tr.dataset.i === i));
    const pv = this.host.querySelector('.rx-pv'); pv.innerHTML = this.preview(this.rows[i]); pv.classList.remove('in'); void pv.offsetWidth; pv.classList.add('in');
    if (!quiet && matchMedia('(max-width: 899px)').matches) pv.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
