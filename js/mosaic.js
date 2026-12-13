// Homepage background: a slowly drifting mosaic of recorded telescope exposures.
// Mouse hover replays a tile. Devices without hover replay one visible tile at a time.
//
// Imagery: data/api/mosaic.json (stored ZTF cutouts of known-asteroid tracklets, one sequence per field) plus the
// 764647 Pan-STARRS1 sequence from data/api/inspect/. Each tile is one tracklet; inspecting it plays that tracklet's
// own exposures in recorded order with a gold circle at the measured position for each exposure. Positions are
// measurements projected through each frame's WCS, never interpolated. Nothing is generated or simulated.
//
// Motion: one transform on one element per frame (requestAnimationFrame); the rows repeat with an exact period, so
// the drift has no visible reset. The loop stops when the section is off-screen or the tab is hidden.

const get = f => fetch(f).then(r => r.ok ? r.json() : null).catch(() => null);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SPEED = 9, TILT = -12, DELAY = 250;

export class Backdrop {
  constructor(hero, { still }) {
    Object.assign(this, { hero, still, bg: hero.querySelector('.hb'), move: hero.querySelector('.hb-move'),
      grid: hero.querySelector('.hb-grid'), btn: hero.querySelector('#hb-pause') });
    this.off = 0; this.v = still ? 0 : SPEED; this.vt = this.v; this.m = [0, 0]; this.mt = [0, 0];
    this.touch = matchMedia('(hover: none)');
    this.autoAt = 0;
    this.init();
  }

  async init() {
    const [mz, ins] = await Promise.all([get('data/api/mosaic.json'), get('data/api/inspect/764647-2010.json')]);
    const sets = (mz?.sets || []).filter(s => s.frames?.length).map(s => {
      const med = s.frames.reduce((a, f) => a + f.median, 0) / s.frames.length;
      return {
        // Display gain only: a gentle, uniform brightness factor per sequence so neighbouring tiles sit closer in tone.
        g: clamp(.86 * Math.sqrt(.24 / Math.max(med, .02)), .72, 1.2).toFixed(3),
        frames: s.frames.map(f => ({ src: f.src, w: f.width, h: f.height, x: f.x, y: f.y, ox: f.ox || 0, oy: f.oy || 0, med: f.median })) };
    });
    if (ins?.frames?.length) sets.splice(Math.floor(sets.length / 2), 0, {
      g: '.9',
      frames: ins.frames.map((f, i) => { const p = (f.positions || []).find(q => q.epoch === f.epoch), o = mz?.ps1_764647?.[i]; return p && o && { src: f.src, w: f.width, h: f.height, x: p.x, y: p.y, ox: o.ox, oy: o.oy }; }).filter(Boolean) });
    // Registration: each exposure is shifted by its WCS offset so the stars hold still and the asteroid moves along
    // its measured track. Sequences whose cutouts barely overlap on the sky (large motion) stay static when inspected.
    sets.forEach(t => {
      const F = t.frames, P = F.map(f => [f.x - f.ox, f.y - f.oy]);
      const ext = Math.max(...F.flatMap(a => F.map(b => Math.hypot(a.ox - b.ox, a.oy - b.oy))));
      t.play = F.length > 1 && ext <= 64;
      const [mx, my] = t.play ? [(Math.min(...P.map(p => p[0])) + Math.max(...P.map(p => p[0]))) / 2, (Math.min(...P.map(p => p[1])) + Math.max(...P.map(p => p[1]))) / 2] : [F[0].w / 2, F[0].h / 2];
      // Crop: the largest square of sky covered by every exposure (frame-0 pixel coordinates), placed as close to the
      // middle of the track as it allows. Scaling that square to the tile means every exposure fills the tile: no
      // exposed background, no fabricated pixels. Static sequences keep the whole first exposure.
      const W = F[0].w, H = F[0].h;
      const x0 = Math.max(...F.map(f => -f.ox)), x1 = Math.min(...F.map(f => W - f.ox));
      const y0 = Math.max(...F.map(f => -f.oy)), y1 = Math.min(...F.map(f => H - f.oy));
      const c = t.play ? Math.floor(Math.min(x1 - x0, y1 - y0)) : W;
      t.crop = t.play ? { c, x: clamp(mx - c / 2, Math.ceil(x0), Math.floor(x1) - c), y: clamp(my - c / 2, Math.ceil(y0), Math.floor(y1) - c) } : { c: W, x: 0, y: 0 };
      t.track = P;                                        // frame-0 coordinates of each measurement
      // Display-only tone matching across the sequence: a uniform brightness factor per exposure towards the
      // sequence median (from the stored stretch statistics). Pixel structure is untouched.
      const meds = F.map(f => f.med).filter(Number.isFinite), ref = meds.length ? meds.reduce((a, b) => a + b, 0) / meds.length : 0;
      F.forEach(f => { f.fk = ref && f.med ? clamp(Math.pow(ref / f.med, .6), .75, 1.35).toFixed(3) : 1; });
    });
    if (!sets.length) return;
    this.sets = sets;
    this.build(); this.w = innerWidth;
    addEventListener('resize', () => { if (innerWidth === this.w) return; this.w = innerWidth; this.release(); this.build(); });
    this.events();
    this.visible = true;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (!this.visible) this.release(); this.wake(); }).observe(this.hero);
    document.addEventListener('visibilitychange', () => { if (!this.live()) this.release(); this.wake(); });
    this.wake();
  }

  live() { return this.visible && !document.hidden; }
  wake() { if (this.live() && !this.still && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.frame(t)); } }

  build() {
    const s = innerWidth < 760 ? 140 : 200, n = this.sets.length, period = n * s;
    const W = this.bg.clientWidth, H = this.bg.clientHeight, span = Math.hypot(W, H) * 1.1;
    const rows = Math.ceil(span / s) + 1, cols = Math.ceil((span + period) / s) + 2;
    this.period = period;
    let html = '';
    for (let r = 0; r < rows; r++) {
      const o = (r * 11) % n;                            // each row starts elsewhere in the sequence
      let row = '';
      for (let c = 0; c < cols; c++) { const si = (c + o) % n, t = this.sets[si]; row += `<span class="hb-t" data-s="${si}" style="--g:${t.g}"><img src="data/${esc(t.frames[0].src)}" alt="" decoding="async" draggable="false"></span>`; }
      html += `<div class="hb-row" style="margin-left:${-(r % 2) * s / 2}px">${row}</div>`;
    }
    const g = this.grid;
    g.innerHTML = html;
    g.style.cssText = `--s:${s}px;width:${cols * s}px;margin-left:${-span / 2}px;margin-top:${-rows * s / 2}px;transform-origin:${span / 2}px ${rows * s / 2}px`;
    this.paint();
  }

  paint() {
    const y = scrollY, h = this.hero.offsetHeight;
    this.grid.style.transform = `rotate(${TILT}deg) translate3d(${(-this.off).toFixed(1)}px,0,0)`;
    if (y < h * 1.6) {
      this.move.style.transform = `translate3d(${this.m[0].toFixed(2)}px,${(this.m[1] + (this.still ? 0 : y * .35)).toFixed(2)}px,0)`;
      this.bg.style.opacity = this.still ? 1 : Math.max(0, 1 - y / (h * 1.05)).toFixed(3);
    }
  }

  frame(t) {
    this.raf = 0; if (!this.live()) return;
    const dt = Math.min(.1, (t - this.last) / 1000); this.last = t;
    const k = 1 - Math.exp(-dt / .45);                   // ~0.5 s easing for speed and pointer depth
    this.v += (this.vt - this.v) * k; if (Math.abs(this.v - this.vt) < .3) this.v = this.vt;
    this.off = (this.off + this.v * dt) % this.period;
    this.m[0] += (this.mt[0] - this.m[0]) * k; this.m[1] += (this.mt[1] - this.m[1]) * k;
    if (Math.abs(this.mt[0] - this.m[0]) + Math.abs(this.mt[1] - this.m[1]) < .02) this.m = [...this.mt];
    this.paint();
    if (this.touch.matches && !this.paused && t >= this.autoAt) {
      this.autoAt = t + 4200;
      this.playVisibleTile();
    }
    this.raf = requestAnimationFrame(tt => this.frame(tt));
  }

  events() {
    this.hero.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || this.still || this.paused || !this.live()) return;
      // The hit stack includes the backdrop behind the introduction and its links.
      const tile = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.matches('.hb-t'));
      const next = tile && this.sets[Number(tile.dataset.s)].play ? tile : null;
      if (next !== this.hovered) {
        this.release();
        this.hovered = next;
        if (next) this.inT = setTimeout(() => this.activate(next), DELAY);
      }
      if (!next) this.mt = [(.5 - e.clientX / innerWidth) * 10, (.5 - e.clientY / innerHeight) * 6];
    }, { passive: true });
    this.hero.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.release(); });
    addEventListener('scroll', () => {
      this.release();
      if (!this.raf) this.paint();
    }, { passive: true });
    this.btn.addEventListener('click', () => {
      this.paused = !this.paused;
      this.release();
      this.autoAt = 0;
      this.btn.setAttribute('aria-pressed', String(this.paused));
      const label = this.paused ? 'Resume background motion' : 'Pause background motion';
      this.btn.setAttribute('aria-label', label);
      this.btn.title = label;
    });
    if (this.still) this.btn.hidden = true;
  }

  playVisibleTile() {
    const hero = this.hero.getBoundingClientRect();
    const top = Math.max(72, hero.top), bottom = Math.min(innerHeight, hero.bottom);
    if (bottom - top < 120) return;
    // Prefer tiles near the top of the hero, where the exposure changes are easiest to see.
    const x = innerWidth * .7, y = top + (bottom - top) * .27;
    let pick, best = Infinity;
    for (const tile of this.grid.querySelectorAll('.hb-t')) {
      const id = Number(tile.dataset.s);
      if (!this.sets[id].play) continue;
      const b = tile.getBoundingClientRect();
      const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
      if (cx < 30 || cx > innerWidth - 30 || cy < top + 24 || cy > bottom - 40) continue;
      const distance = Math.hypot(cx - x, cy - y) + (id === this.lastAutoSet ? innerWidth + innerHeight : 0);
      if (distance < best) { pick = tile; best = distance; }
    }
    if (!pick || this.cur?.el === pick) return;
    this.release();
    this.lastAutoSet = Number(pick.dataset.s);
    this.activate(pick, true);
  }

  activate(el, automatic = false) {
    const set = this.sets[+el.dataset.s], img = el.querySelector('img');
    const mk = document.createElement('i'); mk.className = 'hb-mk'; el.append(mk);
    const trk = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); trk.setAttribute('class', 'hb-trk');
    trk.setAttribute('viewBox', `${set.crop.x} ${set.crop.y} ${set.crop.c} ${set.crop.c}`); trk.setAttribute('aria-hidden', 'true');
    trk.innerHTML = `<polyline points="${set.track.map(p => p.map(v => (v + .5).toFixed(2)).join(',')).join(' ')}"/>${set.track.map(p => `<circle cx="${(p[0] + .5).toFixed(2)}" cy="${(p[1] + .5).toFixed(2)}" r="${(set.crop.c / 128).toFixed(2)}"/>`).join('')}`;
    el.append(trk);
    const c = this.cur = { el, set, img, mk, trk, k: 0 };
    set.frames.forEach(f => { if (!f.im) { f.im = new Image(); f.im.src = 'data/' + f.src; } });   // this sequence only
    this.mark();
    el.classList.add('on', 'fr');
    c.reframe = setTimeout(() => el.classList.remove('fr'), 500);
    if (!automatic) this.vt = 0;
    c.play = setInterval(() => {
      if (!this.live() || this.cur !== c) return;
      const nk = (c.k + 1) % set.frames.length, f = set.frames[nk];
      if (f.im && !f.im.complete) return;                  // wait for the next exposure rather than skip it
      c.k = nk; this.mark();
    }, 750);
  }

  mark() {
    const c = this.cur, t = c.set, f = t.frames[c.k], [px, py] = t.track[c.k];
    const apply = () => {
      if (this.cur !== c) return;
      // Shift this exposure by its own sky offset (stars fixed); the marker sits on this exposure's measurement.
      // Exposure pixel u sits at frame-0 coordinate u - o; the tile shows the crop square [x, x + c].
      const { c: cs, x: cx, y: cy } = t.crop, k = f.w / cs;
      c.img.style.transform = `translate(${(-(f.ox + cx) / cs * 100).toFixed(3)}%,${(-(f.oy + cy) / cs * 100).toFixed(3)}%) scale(${k.toFixed(4)})`;
      c.el.style.setProperty('--fk', f.fk || 1);
      c.mk.style.left = (px + .5 - cx) / cs * 100 + '%'; c.mk.style.top = (py + .5 - cy) / cs * 100 + '%';
    };
    const src = 'data/' + f.src;
    if (c.img.getAttribute('src') === src) return apply();
    c.img.src = src; c.img.decode().catch(() => {}).then(apply);
  }

  release() {
    clearTimeout(this.inT);
    this.hovered = null;
    this.vt = this.paused || this.still ? 0 : SPEED;
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    clearInterval(c.play);
    clearTimeout(c.reframe);
    c.el.classList.remove('on', 'fr');
    c.img.style.transform = '';
    c.el.style.removeProperty('--fk');
    c.mk.remove();
    c.trk.remove();
    c.img.src = 'data/' + c.set.frames[0].src;
  }
}
