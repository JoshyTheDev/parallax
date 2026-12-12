// Sky atlas, public demonstration version (demo/overlay). Drawn locally on a canvas from the recorded
// footprints and measured tracklet positions only: no survey background, no third-party script or tiles.
// Same interface as the production Aladin Lite atlas (frontend/js/atlas.js).
const D2R = Math.PI / 180;
const wrap = d => ((d % 360) + 540) % 360 - 180;
const STEPS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 45, 90];

export class Atlas {
  constructor(el, msgEl, { onPick, onPickGroup }) {
    this.el = el; this.msg = msgEl; this.onPick = onPick; this.onPickGroup = onPickGroup;
    this.groups = []; this.tracklets = []; this.sel = null; this.selGroup = null; this.research = null;
    this.layers = { cov: true, trk: true };
    this.view = { ra: 203.19, dec: -5.07, scale: 400 };
    this.ready = true;
    el.classList.add('demo-atlas');
    el.innerHTML = `<canvas aria-label="Sky map of recorded footprints and measured tracklet positions" role="img"></canvas>
      <div class="da-ctl"><button class="ib" type="button" data-z="in" title="Zoom in">+</button><button class="ib" type="button" data-z="out" title="Zoom out">−</button><button class="ib" type="button" data-z="all" title="Show every recorded field">all</button></div>
      <div class="da-read mono" aria-live="off"></div>`;
    this.cv = el.querySelector('canvas'); this.ctx = this.cv.getContext('2d'); this.read = el.querySelector('.da-read');
    el.querySelector('.da-ctl').addEventListener('click', e => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      if (b.dataset.z === 'all') this.frameAll(); else this.zoomAt(b.dataset.z === 'in' ? 1.6 : 1 / 1.6);
    });
    new ResizeObserver(() => this.resize()).observe(el);
    document.addEventListener('parallax-theme', () => { this.colours = null; this.draw(); });
    matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { this.colours = null; this.draw(); });
    this.bind();
  }
  setMsg(t, err) { this.msg.hidden = !t; this.msg.textContent = t || ''; this.msg.classList.toggle('err', !!err); }
  col() {
    if (this.colours) return this.colours;
    const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
    return (this.colours = { bg: v('--plot') || '#0c0e10', grid: v('--chart-grid') || '#242a30', label: v('--fg-2') || '#8D9CB0', cov: v('--info') || '#97acc4', covSel: v('--fg-0') || '#E6EDF3', trk: v('--accent-dim') || '#86703c', sel: v('--accent') || '#D2AE58', rcov: v('--ok') || '#8fc19d', font: v('--font-mono') || 'monospace' });
  }
  resize() {
    const r = this.el.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    this.W = r.width; this.H = r.height;
    this.cv.width = Math.max(1, Math.round(r.width * dpr)); this.cv.height = Math.max(1, Math.round(r.height * dpr));
    this.cv.style.width = r.width + 'px'; this.cv.style.height = r.height + 'px';
    if (!this.framed && this.groups.length) this.frame();
    this.draw();
  }
  // Plate carrée about the view centre, east to the left, scaled by cos(dec) at the centre.
  P(ra, dec) { const v = this.view; return [this.W / 2 - wrap(ra - v.ra) * Math.cos(v.dec * D2R) * v.scale, this.H / 2 - (dec - v.dec) * v.scale]; }
  inv(x, y) { const v = this.view; return [((v.ra - (x - this.W / 2) / (Math.cos(v.dec * D2R) * v.scale)) % 360 + 360) % 360, v.dec - (y - this.H / 2) / v.scale]; }
  bind() {
    const c = this.cv, ptrs = new Map(); let drag = null, pinch = null, moved = false;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); moved = false;
      if (ptrs.size === 1) drag = { x: e.offsetX, y: e.offsetY, ra: this.view.ra, dec: this.view.dec };
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.view.scale }; drag = null; }
    });
    c.addEventListener('pointermove', e => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; this.setScale(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d); moved = true; return; }
      if (drag) {
        const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        this.view.ra = ((drag.ra + dx / (Math.cos(this.view.dec * D2R) * this.view.scale)) % 360 + 360) % 360;
        this.view.dec = Math.max(-89, Math.min(89, drag.dec + dy / this.view.scale));
        this.draw();
      }
      const [ra, dec] = this.inv(e.offsetX, e.offsetY);
      this.read.textContent = `RA ${ra.toFixed(4)}° Dec ${dec >= 0 ? '+' : ''}${dec.toFixed(4)}°`;
    });
    const end = e => {
      ptrs.delete(e.pointerId);
      if (e.type === 'pointerup' && drag && !moved) this.pick(e.offsetX, e.offsetY);
      drag = null; if (ptrs.size < 2) pinch = null;
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { this.read.textContent = ''; });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(Math.pow(1.0015, -e.deltaY), e.offsetX, e.offsetY); }, { passive: false });
    c.addEventListener('dblclick', e => this.zoomAt(2, e.offsetX, e.offsetY));
  }
  setScale(s) { this.view.scale = Math.min(200000, Math.max(0.6, s)); this.draw(); }
  zoomAt(f, x = this.W / 2, y = this.H / 2) {
    const [ra, dec] = this.inv(x, y); this.setScale(this.view.scale * f);
    const [nx, ny] = this.P(ra, dec);
    this.view.ra = ((this.view.ra + (x - nx) / (Math.cos(this.view.dec * D2R) * this.view.scale)) % 360 + 360) % 360;
    this.view.dec = Math.max(-89, Math.min(89, this.view.dec + (y - ny) / this.view.scale));
    this.draw();
  }
  pick(x, y) {
    let best = null, bd = 10;
    if (this.layers.trk) for (const t of this.tracklets) for (const m of t.measurements || []) {
      if (!Number.isFinite(m.ra)) continue;
      const [px, py] = this.P(m.ra, m.dec), d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = t.id; }
    }
    if (best) { this.onPick(best); return; }
    if (!this.layers.cov) return;
    for (const g of this.groups.slice().reverse()) {
      const fp = g.footprint; if (!Array.isArray(fp) || fp.length < 3) continue;
      const pts = fp.map(p => this.P(p[0], p[1]));
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) { this.onPickGroup(g.id); return; }
    }
  }
  setLayer(which, on) { this.layers[which] = on; this.draw(); }
  setSurvey() { }
  setResearch(o) { this.research = o; this.draw(); }
  update(groups, tracklets) {
    this.groups = groups; this.tracklets = tracklets;
    if (!this.framed && this.W) this.frame();
    this.draw();
  }
  select(groupId, trackletId, recenter) {
    const changed = groupId !== this.selGroup;
    this.selGroup = groupId; this.sel = trackletId; this.draw();
    if (recenter || changed) this.frame();
  }
  frame() {
    const g = this.groups.find(x => x.id === this.selGroup) || this.groups[0];
    if (!g) { this.setMsg('No recorded coverage in the public demonstration data.'); return; }
    this.framed = true;
    this.view.ra = g.ra; this.view.dec = g.dec;
    const fov = Math.max(0.3, (g.width_deg || 0.5) * 1.6);
    this.view.scale = Math.min(this.W || 400, this.H || 300) / fov;
    this.draw();
  }
  frameAll() {
    const G = this.groups; if (!G.length || !this.W) return;
    // Circular mean of RA so that fields either side of 0h stay together.
    const sx = G.reduce((a, g) => a + Math.cos(g.ra * D2R), 0), sy = G.reduce((a, g) => a + Math.sin(g.ra * D2R), 0);
    const ra0 = (Math.atan2(sy, sx) / D2R + 360) % 360, decs = G.map(g => g.dec);
    const dec0 = (Math.max(...decs) + Math.min(...decs)) / 2;
    const span = Math.max(...G.map(g => Math.abs(wrap(g.ra - ra0)) * Math.cos(dec0 * D2R))) * 2 + 2;
    this.view.ra = ra0; this.view.dec = dec0;
    this.setScale(Math.min(this.W / span, this.H / (Math.max(...decs) - Math.min(...decs) + 2)) * 0.9);
  }
  focusTracklet() {
    const t = this.tracklets.find(x => x.id === this.sel); if (!t) return;
    const m = (t.measurements || []).filter(p => Number.isFinite(p.ra)); if (!m.length) return;
    const mid = m[Math.floor(m.length / 2)];
    this.view.ra = mid.ra; this.view.dec = mid.dec; this.setScale(Math.min(this.W, this.H) / 0.05);
  }
  draw() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
  }
  paint() {
    if (!this.W) return;
    const C = this.col(), c = this.ctx, dpr = devicePixelRatio || 1, W = this.W, H = this.H;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
    // Coordinate grid with adaptive spacing.
    const step = STEPS.find(s => s * this.view.scale >= 80) || 90;
    c.strokeStyle = C.grid; c.lineWidth = 1; c.font = `10px ${C.font}`; c.fillStyle = C.label;
    const [raA] = this.inv(W, 0), [raB] = this.inv(0, 0), [, decT] = this.inv(0, 0), [, decB] = this.inv(0, H);
    c.beginPath();
    for (let d = Math.ceil(decB / step) * step; d <= decT; d += step) { const y = this.P(this.view.ra, d)[1]; c.moveTo(0, y); c.lineTo(W, y); c.fillText(`${d >= 0 ? '+' : ''}${+d.toFixed(3)}°`, 4, y - 3); }
    const raSpan = (raB - raA + 360) % 360 || 360, raStep = STEPS.find(s => s * Math.cos(this.view.dec * D2R) * this.view.scale >= 80) || 90;
    for (let k = Math.ceil(raA / raStep); k * raStep <= raA + raSpan && raSpan < 359; k++) {
      const r = ((k * raStep) % 360 + 360) % 360, x = this.P(r, this.view.dec)[0];
      c.moveTo(x, 0); c.lineTo(x, H); c.fillText(`${+r.toFixed(3)}°`, x + 3, H - 4);
    }
    c.stroke();
    // Footprints.
    if (this.layers.cov) for (const g of this.groups) {
      const fp = g.footprint; if (!Array.isArray(fp) || fp.length < 3) continue;
      const sel = g.id === this.selGroup;
      c.beginPath(); fp.forEach((p, i) => { const [x, y] = this.P(p[0], p[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath();
      c.setLineDash(sel ? [] : [5, 4]); c.strokeStyle = sel ? C.covSel : C.cov; c.globalAlpha = sel ? 1 : 0.7; c.stroke(); c.globalAlpha = 1;
    }
    c.setLineDash([]);
    // Research overlay (server regions or association hypothesis positions).
    const o = this.research;
    if (o) {
      c.strokeStyle = C.rcov; c.setLineDash([2, 3]);
      for (const fp of o.regions || []) { c.beginPath(); fp.forEach((p, i) => { const [x, y] = this.P(p[0], p[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.stroke(); }
      const pos = o.positions || [];
      if (pos.length > 1) { c.strokeStyle = C.sel; c.setLineDash([4, 4]); c.beginPath(); pos.forEach((p, i) => { const [x, y] = this.P(p.ra, p.dec); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); }
      c.setLineDash([]);
      for (const p of pos) { const [x, y] = this.P(p.ra, p.dec); c.beginPath(); c.arc(x, y, 4, 0, 7); c.strokeStyle = C.sel; c.stroke(); }
    }
    // Tracklets: measured positions; the selected one last, in gold.
    if (this.layers.trk) {
      const draw = (t, sel) => {
        const m = (t.measurements || []).filter(p => Number.isFinite(p.ra) && Number.isFinite(p.dec)); if (!m.length) return;
        const pts = m.map(p => this.P(p.ra, p.dec));
        if (pts.every(([x, y]) => x < -20 || y < -20 || x > W + 20 || y > H + 20)) return;
        c.strokeStyle = sel ? C.sel : C.trk; c.lineWidth = sel ? 1.5 : 1;
        if (pts.length > 1) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
        for (const [x, y] of pts) { c.beginPath(); c.arc(x, y, sel ? 5 : 3.5, 0, 7); c.stroke(); }
        c.lineWidth = 1;
      };
      for (const t of this.tracklets) if (t.id !== this.sel) draw(t, false);
      const s = this.tracklets.find(t => t.id === this.sel); if (s) draw(s, true);
    }
    c.fillStyle = C.label; c.textAlign = 'right';
    c.fillText(`grid ${step}° · N up, E left`, W - 6, 14); c.textAlign = 'left';
    if (!this.groups.length) this.setMsg('No recorded coverage in the public demonstration data.');
    else if (this.msg.textContent.startsWith('No recorded')) this.setMsg('');
  }
}
