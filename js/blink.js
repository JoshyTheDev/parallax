// Blink comparator over real evidence images on the aligned reference (frame-0) pixel grid.
// Marker pixel positions come from GET /api/groups/{id}/viewer (origin 0, y downward).
// Public demonstration copy (demo/overlay): pixels are requested only where a stored product is published.
// Without pixels, the frame is drawn as an empty grid at its recorded size and the measured markers are kept.
import { esc, isot, num } from './fmt.js';

const $ = id => document.getElementById(id);
const CURVES = {
  linear: x => x, sqrt: Math.sqrt, square: x => x * x,
  log: x => Math.log10(1 + 999 * x) / 3, asinh: x => Math.asinh(10 * x) / Math.asinh(10),
};

export class Blink {
  constructor({ onFrame, onMode }) {
    this.well = $('bk-well'); this.cv = $('bk'); this.ctx = this.cv.getContext('2d');
    this.ov = $('bk-ov'); this.hud = $('bk-hud'); this.msg = $('bk-msg'); this.read = $('bk-read');
    this.onFrame = onFrame; this.onMode = onMode;
    this.group = null; this.viewer = null; this.sel = null; this.idx = 0; this.mode = 'frame'; this.src = 'png';
    this.cache = new Map(); this.zoom = 1; this.px = 0; this.py = 0; this.fitted = false;
    this.levels = { lo: 0, hi: 255, curve: 'linear', inv: false };
    this.fits = { stretch: 'asinh', low: 20, high: 99.7 };
    this.interval = 500; this.timer = null;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    new ResizeObserver(() => this.resize()).observe(this.well);
    this.visible = false; new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }).observe(this.well);
    this.bind();
  }
  bind() {
    const W = this.well;
    const ptrs = new Map(); let start = null, pinch = null, press = null;
    W.addEventListener('pointerdown', e => {
      W.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (ptrs.size === 1) { start = { x: e.offsetX, y: e.offsetY, px: this.px, py: this.py, t: performance.now() }; W.classList.add('drag');
        press = setTimeout(() => { if (start && Math.hypot(this.lx - start.x, this.ly - start.y) < 6) { this.setMode(this.mode === 'frame' ? 'diff' : 'frame'); start = null; } }, 600); }
      if (ptrs.size === 2) { clearTimeout(press); const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.zoom, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; start = null; }
    });
    W.addEventListener('pointermove', e => {
      this.lx = e.offsetX; this.ly = e.offsetY;
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; this.zoomAt(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, pinch.cx, pinch.cy); return; }
      if (start) { this.px = start.px + e.offsetX - start.x; this.py = start.py + e.offsetY - start.y; this.fitted = false; this.render(); }
      this.readout(e.offsetX, e.offsetY);
    });
    const end = e => {
      clearTimeout(press); ptrs.delete(e.pointerId); W.classList.remove('drag');
      if (start && e.type === 'pointerup') {
        const dx = e.offsetX - start.x, dt = performance.now() - start.t;
        if (e.pointerType === 'touch' && this.fitted && Math.abs(dx) > 50 && dt < 400) { this.px = start.px; this.py = start.py; this.step(dx < 0 ? 1 : -1); }
      }
      start = null; if (ptrs.size < 2) pinch = null;
    };
    W.addEventListener('pointerup', end); W.addEventListener('pointercancel', end);
    W.addEventListener('pointerleave', () => { this.read.textContent = ''; });
    W.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(this.zoom * Math.pow(1.0015, -e.deltaY), e.offsetX, e.offsetY); }, { passive: false });
    W.addEventListener('dblclick', e => this.zoomAt(this.zoom * 2, e.offsetX, e.offsetY));
  }
  get frames() { return this.group?.frames || []; }
  url(i) {
    const g = this.group.id, d = this.mode === 'diff', f = this.frames[i] || {};
    // A frame lists its published images; anything else is not in the public demonstration and is not requested.
    const own = this.src === 'png' ? (d ? f.difference_png : f.png) : (d ? null : f.render_png);
    return own ? (window.ParallaxDemo?.mapUrl(own) ?? own) : `absent:${g}/${this.src}/${d ? 'diff' : 'frame'}/${i}`;
  }
  load(i) {
    const u = this.url(i);
    let c = this.cache.get(u);
    if (!c) {
      c = { status: 'loading', url: u };
      c.p = new Promise(res => {
        const img = new Image(); img.decoding = 'async';
        img.onload = () => { c.status = 'ok'; c.img = img; res(c); };
        img.onerror = () => { c.status = 'missing'; res(c); };
        if (u.startsWith('absent:')) { c.status = 'missing'; res(c); return; }
        img.src = u;
      });
      while (this.cache.size >= 9) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(u, c);
    }
    return c;
  }
  setGroup(group, viewer, sel) {
    const same = this.group?.id === group?.id;
    this.group = group; this.viewer = viewer; this.sel = sel;
    if (!same) { this.stop(); this.idx = Math.min(this.idx, Math.max(0, this.frames.length - 1)); this.fitted = false; this.processed = null; }
    this.buildFrameButtons(); this.show(this.idx);
    if (!same) this.frames.forEach((_, i) => this.load(i));
  }
  setViewer(viewer) { this.viewer = viewer; this.render(); }
  setSelected(id) { this.sel = id; this.render(); }
  buildFrameButtons() {
    const box = $('bk-frames'); box.innerHTML = '';
    this.frames.forEach((f, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = f.index ?? i;
      b.title = `epoch ${f.index ?? i} · JD ${num(f.jd, 6)} · ${f.timestamp ?? isot(f.jd)}`;
      b.onclick = () => { this.stop(); this.show(i); }; box.appendChild(b);
    });
  }
  async show(i) {
    if (!this.group || !this.frames.length) { this.blank(this.group ? 'Catalogue-first field: no image frames.\nMeasurements and residuals are in the evidence inspector.' : 'select a tracklet or group'); return; }
    this.idx = i; const n = this.frames.length;
    [...$('bk-frames').children].forEach((b, k) => b.setAttribute('aria-current', k === i ? 'true' : 'false'));
    const c = this.load(i); const token = (this.token = {});
    this.cur = null; this.msg.textContent = ''; $('bk-load').classList.add('on');
    if (c.status === 'loading') { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); this.msg.classList.remove('err'); this.msg.textContent = `loading frame ${i + 1}/${n}`; this.ov.innerHTML = ''; this.drawHud(); }
    await c.p; if (token !== this.token) return;
    $('bk-load').classList.remove('on');
    if (c.status !== 'ok') {
      $('bk-frames').children[i]?.classList.add('missing');
      // No pixels: keep the comparator useful with the recorded frame geometry and measured markers.
      this.cur = { placeholder: true, url: c.url }; this.msg.classList.remove('err'); this.msg.textContent = '';
      if (!this.fitted) this.fit();
      this.render(); this.onFrame?.(i); return;
    }
    this.msg.textContent = ''; this.cur = c;
    if (!this.fitted) this.fit();
    this.render(); this.onFrame?.(i);
  }
  blank(t) { this.cur = null; this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); this.ov.innerHTML = ''; this.hud.innerHTML = ''; this.msg.classList.remove('err'); this.msg.textContent = t; $('bk-frames').innerHTML = ''; }
  step(d) {
    const n = this.frames.length; if (!n) return;
    let i = this.idx;
    for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (this.load(i).status !== 'missing') break; }
    this.show(i);
  }
  play() {
    if (this.timer || this.frames.length < 2) return;
    $('bk-play').textContent = '❚❚'; $('bk-play').setAttribute('aria-pressed', 'true');
    this.timer = setInterval(() => { if (this.visible && !document.hidden && !document.body.classList.contains('panel-open') && !document.body.classList.contains('rs-open')) this.step(1); }, this.interval);
  }
  stop() { clearInterval(this.timer); this.timer = null; $('bk-play').textContent = '▶'; $('bk-play').setAttribute('aria-pressed', 'false'); }
  toggle() { this.timer ? this.stop() : this.play(); }
  setInterval(ms) { this.interval = ms; if (this.timer) { this.stop(); this.play(); } }
  setMode(m) { this.mode = m; this.processed = null; this.onMode?.(m); this.show(this.idx); }
  setSrc(s) { this.src = s; this.processed = null; this.show(this.idx); }
  setFits(p) { Object.assign(this.fits, p); this.show(this.idx); }
  setLevels(p) { Object.assign(this.levels, p); this.processed = null; this.render(); }
  dims() { const f = this.frames[0] || {}; return [this.cur?.img?.naturalWidth || f.width || 1, this.cur?.img?.naturalHeight || f.height || 1]; }
  resize() {
    const r = this.well.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    this.cv.width = Math.max(1, Math.round(r.width * dpr)); this.cv.height = Math.max(1, Math.round(r.height * dpr));
    this.W = r.width; this.H = r.height;
    if (this.fitted) this.fit(); this.render();
  }
  fit() {
    const [w, h] = this.dims(); if (!this.W) return;
    this.zoom = Math.min(this.W / w, this.H / h); this.px = (this.W - w * this.zoom) / 2; this.py = (this.H - h * this.zoom) / 2; this.fitted = true; this.render();
  }
  zoomAt(z, cx = this.W / 2, cy = this.H / 2) {
    z = Math.min(64, Math.max(0.05, z));
    this.px = cx - (cx - this.px) * z / this.zoom; this.py = cy - (cy - this.py) * z / this.zoom; this.zoom = z; this.fitted = false; this.render();
  }
  centreOn(x, y, z) { if (z) this.zoom = z; this.px = this.W / 2 - (x + 0.5) * this.zoom; this.py = this.H / 2 - (y + 0.5) * this.zoom; this.fitted = false; this.render(); }
  centreSelected() {
    const t = this.viewer?.tracks?.find(t => t.id === this.sel); if (!t?.markers?.length) return;
    const xs = t.markers.map(m => m.x), ys = t.markers.map(m => m.y);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 20);
    this.centreOn((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, Math.min(16, Math.min(this.W, this.H) / (span + 80)));
  }
  source() {
    // PNG mode applies a display LUT (levels / curve / invert) to the 8-bit image.
    const img = this.cur.img, L = this.src === 'png' ? this.levels : { lo: 0, hi: 255, curve: 'linear', inv: this.levels.inv };
    const identity = L.lo === 0 && L.hi === 255 && L.curve === 'linear' && !L.inv;
    if (identity) return img;
    const key = `${this.src}|${this.cur.url}|${L.lo}|${L.hi}|${L.curve}|${L.inv}`;
    if (this.processed?.key === key) return this.processed.cv;
    const cv = this.processed?.cv || document.createElement('canvas');
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height), a = d.data, lut = new Uint8ClampedArray(256), f = CURVES[L.curve];
    for (let v = 0; v < 256; v++) { let x = Math.min(1, Math.max(0, (v - L.lo) / Math.max(1, L.hi - L.lo))); x = f(x); if (L.inv) x = 1 - x; lut[v] = x * 255; }
    for (let k = 0; k < a.length; k += 4) { a[k] = lut[a[k]]; a[k + 1] = lut[a[k + 1]]; a[k + 2] = lut[a[k + 2]]; }
    cx.putImageData(d, 0, 0); this.processed = { key, cv };
    return cv;
  }
  render() {
    if (this.cur?.placeholder) { this.renderPlaceholder(); return; }
    if (!this.cur?.img) { this.drawHud(); return; }
    const dpr = devicePixelRatio || 1, c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0b0c0d'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.imageSmoothingEnabled = this.zoom < 1; // nearest-neighbour when magnified
    c.setTransform(dpr * this.zoom, 0, 0, dpr * this.zoom, dpr * this.px, dpr * this.py);
    const src = this.source();
    c.drawImage(src, 0, 0);
    this.drawOverlay(); this.drawHud();
  }
  renderPlaceholder() {
    const dpr = devicePixelRatio || 1, c = this.ctx, [w, h] = this.dims();
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0b0c0d'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(dpr * this.zoom, 0, 0, dpr * this.zoom, dpr * this.px, dpr * this.py);
    c.fillStyle = '#121518'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#242a30'; c.lineWidth = 1 / this.zoom; c.beginPath();
    const step = Math.max(16, Math.round(Math.min(w, h) / 8));
    for (let x = step; x < w; x += step) { c.moveTo(x, 0); c.lineTo(x, h); }
    for (let y = step; y < h; y += step) { c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke(); c.strokeStyle = '#343c44'; c.strokeRect(0, 0, w, h);
    this.drawOverlay(); this.drawHud();
    this.hud.insertAdjacentHTML('beforeend', '<div class="dim">no pixels in the public demonstration · markers at measured positions</div>');
  }
  drawOverlay() {
    const showM = $('bk-marks').checked, showT = $('bk-trail').checked, all = $('bk-all').checked;
    const S = (x, y) => [this.px + (x + 0.5) * this.zoom, this.py + (y + 0.5) * this.zoom];
    let s = '';
    const tracks = (this.viewer?.tracks || []).filter(t => all || t.id === this.sel);
    for (const t of tracks) {
      const isSel = t.id === this.sel, col = isSel ? '#e5bb66' : '#8a6f3c';
      const ms = (t.markers || []).slice().sort((a, b) => a.epoch - b.epoch);
      if (showT && ms.length > 1) s += `<polyline points="${ms.map(m => S(m.x, m.y).join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="1" stroke-opacity="${isSel ? .75 : .5}" stroke-dasharray="${isSel ? '' : '3 3'}"/>`;
      if (showM) for (const m of ms) {
        const [x, y] = S(m.x, m.y), active = m.epoch === (this.frames[this.idx]?.index ?? this.idx);
        const r = Math.max(6, 4 * this.zoom);
        s += `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${col}" stroke-width="1" stroke-opacity="${active ? 1 : .45}"${active ? '' : ' stroke-dasharray="2 2"'}/>`;
        if (active && isSel) s += `<path d="M${x - r - 6},${y}h5M${x + r + 1},${y}h5M${x},${y - r - 6}v5M${x},${y + r + 1}v5" stroke="${col}" stroke-width="1"/>`;
      }
      if (showM && (isSel || all) && ms.length) { const [x, y] = S(ms[0].x, ms[0].y); s += `<text x="${x + Math.max(6, 4 * this.zoom) + 4}" y="${y - 6}" fill="${col}" font-family="IBM Plex Mono, monospace" font-size="10">${esc(t.id.split('-').pop())}</text>`; }
    }
    this.ov.innerHTML = s;
  }
  drawHud() {
    const f = this.frames[this.idx]; if (!f) { this.hud.innerHTML = ''; return; }
    const n = this.frames.length, kind = this.mode === 'diff' ? 'difference (frame − median ref.)' : 'frame';
    const src = this.cur?.placeholder ? 'recorded frame geometry' : this.src === 'png' ? 'evidence PNG' : 'stored render';
    this.hud.innerHTML = `<div><span class="fr">epoch ${f.index ?? this.idx}</span> <span class="dim">${this.idx + 1}/${n}</span> · ${esc(kind)}</div>
      ${f.timestamp || f.jd ? `<div>${esc(f.timestamp ?? isot(f.jd))} UTC</div><div>JD ${num(f.jd, 6)}</div>` : ''}
      <div class="dim">${esc(src)} · ${this.zoom >= 1 ? `${this.zoom.toFixed(2)}×` : `1:${(1 / this.zoom).toFixed(2)}`}</div>`;
  }
  readout(sx, sy) {
    if (!this.cur?.img && !this.cur?.placeholder) return;
    const x = Math.floor((sx - this.px) / this.zoom), y = Math.floor((sy - this.py) / this.zoom);
    const [w, h] = this.dims(); if (x < 0 || y < 0 || x >= w || y >= h) { this.read.textContent = ''; return; }
    let v = '';
    if (this.cur.img) try {
      if (!this.probe) { this.probe = document.createElement('canvas'); this.probe.width = this.probe.height = 1; this.pctx = this.probe.getContext('2d', { willReadFrequently: true }); }
      this.pctx.clearRect(0, 0, 1, 1); this.pctx.drawImage(this.cur.img, x, y, 1, 1, 0, 0, 1, 1); v = ` · display ${this.pctx.getImageData(0, 0, 1, 1).data[0]}/255`;
    } catch { }
    this.read.textContent = `x ${x} y ${y}${v}`;
  }
}
