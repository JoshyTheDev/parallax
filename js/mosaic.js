// Homepage background (demo/overlay/preview.html): an oversized, slowly drifting mosaic of recorded telescope
// exposures, tilted 12°, that visitors can inspect.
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
const day = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SPEED = 9, TILT = -12, DELAY = 250;

export class Backdrop {
  constructor(hero, { still }) {
    Object.assign(this, { hero, still, bg: hero.querySelector('.hb'), move: hero.querySelector('.hb-move'),
      grid: hero.querySelector('.hb-grid'), lab: hero.querySelector('#hb-lab'), btn: hero.querySelector('#hb-pause'),
      text: hero.querySelector('.intro-text') });
    this.off = 0; this.v = still ? 0 : SPEED; this.vt = this.v; this.m = [0, 0]; this.mt = [0, 0];
    this.init();
  }

  async init() {
    const [mz, ins] = await Promise.all([get('data/api/mosaic.json'), get('data/api/inspect/764647-2010.json')]);
    const sets = (mz?.sets || []).filter(s => s.frames?.length).map(s => {
      const med = s.frames.reduce((a, f) => a + f.median, 0) / s.frames.length;
      return { name: s.object || 'Known asteroid', note: s.potential_precovery ? 'Potential earlier sighting, unconfirmed' : '',
        survey: 'ZTF', date: day(s.frames[0].utc), href: `research.html#t=${encodeURIComponent(s.tracklet)}`,
        // Display gain only: a gentle, uniform brightness factor per sequence so neighbouring tiles sit closer in tone.
        g: clamp(.86 * Math.sqrt(.24 / Math.max(med, .02)), .72, 1.2).toFixed(3),
        frames: s.frames.map(f => ({ src: f.src, w: f.width, h: f.height, x: f.x, y: f.y, ox: f.ox || 0, oy: f.oy || 0, med: f.median })) };
    });
    if (ins?.frames?.length) sets.splice(Math.floor(sets.length / 2), 0, {
      name: '764647 (2013 EH178)', note: 'Potential earlier sighting, unconfirmed', survey: 'Pan-STARRS1',
      date: day(ins.frames[0].utc), href: 'research.html#precovery=764647', g: '.9',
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
    addEventListener('resize', () => { if (innerWidth === this.w) return; this.w = innerWidth; this.release(true); this.build(); });
    this.events();
    this.visible = true;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (!this.visible) this.release(true); this.wake(); }).observe(this.hero);
    document.addEventListener('visibilitychange', () => { if (!this.live()) this.release(true); this.wake(); });
    this.wake();
    setTimeout(() => this.auto(), this.still ? 400 : 2200);
    this.autoT = setInterval(() => this.auto(), 11000);
  }

  live() { return this.visible && !document.hidden; }
  wake() { if (this.live() && !this.still && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.frame(t)); } }

  build() {
    const s = innerWidth < 760 ? 140 : 200, n = this.sets.length, period = n * s;
    const W = this.bg.clientWidth, H = this.bg.clientHeight, span = Math.hypot(W, H) * 1.1;
    const rows = Math.ceil(span / s) + 1, cols = Math.ceil((span + period) / s) + 2;
    this.s = s; this.period = period;
    let html = '';
    for (let r = 0; r < rows; r++) {
      const o = (r * 11) % n;                            // each row starts elsewhere in the sequence
      let row = '';
      for (let c = 0; c < cols; c++) { const si = (c + o) % n, t = this.sets[si]; row += `<span class="hb-t" data-s="${si}" style="--g:${t.g}"><img src="data/${esc(t.frames[0].src)}" alt="" decoding="async" draggable="false"></span>`; }
      html += `<div class="hb-row" style="margin-left:${-(r % 2) * s / 2}px">${row}</div>`;
    }
    const g = this.grid;
    g.innerHTML = html + '<i class="hb-dim"></i>';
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
    if (this.cur) this.placeLabel();
    this.raf = requestAnimationFrame(tt => this.frame(tt));
  }

  // Tiles may be inspected only where they are exposed: not under the introduction, the label or the pause control.
  ok(el) {
    const b = el.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const h = this.hero.getBoundingClientRect(), t = this.text.getBoundingClientRect(), p = 16;
    if (cx < 8 || cx > innerWidth - 8 || cy < Math.max(h.top + 70, 64) || cy > Math.min(h.bottom - 40, innerHeight - 8)) return false;
    // The whole tile (and so its caption) must sit above the statistics that follow the introduction.
    const next = this.hero.nextElementSibling?.getBoundingClientRect();
    if (next && b.bottom > next.top - 6) return false;
    if (cx > t.left - p - b.width / 4 && cx < t.right + p + b.width / 4 && cy > t.top - p - b.height / 4 && cy < t.bottom + p + b.height / 4) return false;
    return true;
  }

  events() {
    const tileAt = e => e.target.closest?.('.hb-t');
    this.bg.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const el = tileAt(e); if (!el) return;
      clearTimeout(this.outT);
      const ok = this.ok(el); el.classList.toggle('x', ok);
      if (!ok || (el === this.cur?.el && this.cur.mode !== 'auto')) return;
      clearTimeout(this.inT); this.inT = setTimeout(() => { if (el.matches(':hover') && this.ok(el)) this.activate(el, 'hover'); }, DELAY);
    });
    this.bg.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(this.inT);
      if (this.cur && this.cur.mode !== 'auto' && !this.lab.contains(e.relatedTarget) && e.relatedTarget?.closest?.('.hb-t') !== this.cur.el) this.later();
    });
    this.bg.addEventListener('pointerdown', e => { this.pt = e.pointerType; });
    this.bg.addEventListener('click', e => {
      const el = tileAt(e);
      if (!el || !this.ok(el)) { if (this.pt !== 'mouse') this.release(); return; }
      if (this.pt === 'mouse' && this.cur?.el === el) { location.href = this.cur.set.href; return; }
      this.activate(el, this.pt === 'mouse' ? 'hover' : 'tap');   // touch: first tap plays; the label link opens it
    });
    document.addEventListener('click', e => { if (this.cur?.mode === 'tap' && !this.bg.contains(e.target) && !this.lab.contains(e.target)) this.release(); });
    this.lab.addEventListener('pointerenter', () => clearTimeout(this.outT));
    this.lab.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && this.cur?.mode === 'hover') this.later(); });
    this.lab.addEventListener('focusin', () => { if (this.cur) { this.cur.mode = 'focus'; clearTimeout(this.cur.end); this.hold(true); } });
    this.lab.addEventListener('focusout', e => { if (!this.lab.contains(e.relatedTarget)) this.later(); });
    // Barely perceptible depth from the pointer position (fine pointers only).
    if (!this.still && matchMedia('(pointer:fine)').matches)
      addEventListener('pointermove', e => { if (this.cur && this.cur.mode !== 'auto') return; this.mt = [(.5 - e.clientX / innerWidth) * 10, (.5 - e.clientY / innerHeight) * 6]; }, { passive: true });
    addEventListener('scroll', () => { if (!this.raf) this.paint(); if (this.cur) this.placeLabel(); }, { passive: true });
    this.btn.addEventListener('click', () => {
      this.paused = !this.paused;
      this.btn.setAttribute('aria-pressed', String(this.paused));
      const l = this.paused ? 'Resume background motion' : 'Pause background motion';
      this.btn.setAttribute('aria-label', l); this.btn.title = l;
      this.hold(this.cur && this.cur.mode !== 'auto');
    });
    if (this.still) { this.btn.hidden = true; }
  }

  later() { clearTimeout(this.outT); this.outT = setTimeout(() => this.release(), DELAY); }
  hold(stop) { this.vt = stop || this.paused || this.still ? 0 : SPEED; }

  activate(el, mode) {
    if (this.cur?.el === el) { const c = this.cur; c.mode = mode; clearTimeout(c.end); this.grid.classList.toggle('insp', mode !== 'auto'); this.hold(mode !== 'auto'); return; }
    this.release(true);
    const set = this.sets[+el.dataset.s], img = el.querySelector('img');
    const mk = document.createElement('i'); mk.className = 'hb-mk'; el.append(mk);
    let trk = null;
    if (set.play) {
      const f0 = set.frames[0];
      trk = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); trk.setAttribute('class', 'hb-trk');
      trk.setAttribute('viewBox', `${set.crop.x} ${set.crop.y} ${set.crop.c} ${set.crop.c}`); trk.setAttribute('aria-hidden', 'true');
      trk.innerHTML = `<polyline points="${set.track.map(p => p.map(v => (v + .5).toFixed(2)).join(',')).join(' ')}"/>${set.track.map(p => `<circle cx="${(p[0] + .5).toFixed(2)}" cy="${(p[1] + .5).toFixed(2)}" r="${(set.crop.c / 128).toFixed(2)}"/>`).join('')}`;
      el.append(trk);
    }
    const c = this.cur = { el, set, img, mk, trk, k: 0, mode };
    set.frames.forEach(f => { if (!f.im) { f.im = new Image(); f.im.src = 'data/' + f.src; } });   // this sequence only
    this.mark();
    el.classList.add('on', 'fr'); setTimeout(() => el.classList.remove('fr'), 500);
    this.grid.classList.toggle('insp', mode !== 'auto');
    this.hold(mode !== 'auto');
    this.lab.style.setProperty('--s', this.s + 'px');
    this.lab.innerHTML = `<b>${esc(set.name)}</b><span>${esc(set.date)} · ${esc(set.survey)}${set.note ? ' · unconfirmed' : ''}</span><a href="${esc(set.href)}">Open observation →</a>`;
    this.lab.hidden = false; this.placeLabel(); requestAnimationFrame(() => this.lab.classList.add('on'));
    if (set.play && !this.still) c.play = setInterval(() => {
      if (!this.live() || this.cur !== c) return;
      const nk = (c.k + 1) % set.frames.length, f = set.frames[nk];
      if (f.im && !f.im.complete) return;                  // wait for the next exposure rather than skip it
      c.k = nk; this.mark();
    }, 750);
    if (mode === 'auto') c.end = setTimeout(() => { if (this.cur === c && c.mode === 'auto') this.release(); }, 6600);
  }

  mark() {
    const c = this.cur, t = c.set, f = t.frames[c.k], [px, py] = t.track[c.k];
    const apply = () => {
      if (this.cur !== c) return;
      // Shift this exposure by its own sky offset (stars fixed); the marker sits on this exposure's measurement.
      // Exposure pixel u sits at frame-0 coordinate u - o; the tile shows the crop square [x, x + c].
      const { c: cs, x: cx, y: cy } = t.crop, k = f.w / cs;
      c.img.style.transform = t.play ? `translate(${(-(f.ox + cx) / cs * 100).toFixed(3)}%,${(-(f.oy + cy) / cs * 100).toFixed(3)}%) scale(${k.toFixed(4)})` : '';
      c.el.style.setProperty('--fk', f.fk || 1);
      c.mk.style.left = (px + .5 - cx) / cs * 100 + '%'; c.mk.style.top = (py + .5 - cy) / cs * 100 + '%';
    };
    const src = 'data/' + f.src;
    if (c.img.getAttribute('src') === src) return apply();
    c.img.src = src; c.img.decode().catch(() => {}).then(apply);
  }

  release(now) {
    clearTimeout(this.outT); clearTimeout(this.inT);
    const c = this.cur; if (!c) return; this.cur = null;
    clearInterval(c.play); clearTimeout(c.end);
    c.el.classList.remove('on'); this.grid.classList.remove('insp'); this.lab.classList.remove('on');
    this.hold(false);
    c.img.style.transform = ''; c.el.style.removeProperty('--fk'); c.trk?.classList.add('out');
    const done = () => { c.mk.remove(); c.trk?.remove(); c.img.src = 'data/' + c.set.frames[0].src; if (!this.cur) this.lab.hidden = true; };
    now ? done() : setTimeout(done, 450);
  }

  // Occasional unprompted highlight in the open, bright part of the background (does not slow the drift).
  auto() {
    // Phone layouts reserve the imagery behind the introduction for readability.
    if (innerWidth < 760) return;
    if (this.cur || this.paused || !this.live() || this.lab.matches(':focus-within')) return;
    const wide = innerWidth >= 760, hr = this.hero.getBoundingClientRect();
    const all = [...this.grid.querySelectorAll('.hb-t')].filter(el => {
      const b = el.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      return (wide ? cx > innerWidth * .58 && cx < innerWidth - 120 && cy < hr.top + hr.height * .72 : cy < this.text.getBoundingClientRect().top - 50) && this.ok(el);
    });
    const fresh = all.filter(el => +el.dataset.s !== this.lastSet), pick = fresh.length ? fresh : all;
    if (!pick.length) return;
    const el = pick[Math.floor(Math.random() * pick.length)]; this.lastSet = +el.dataset.s;
    this.activate(el, this.still ? 'focus' : 'auto');
  }

  // Caption integrated into the lower edge of the active tile, rotated with it. It lives outside the aria-hidden
  // mosaic so its link stays reachable from the keyboard and by assistive technology.
  placeLabel() {
    if (!this.cur) return;
    const L = this.lab, hb = this.hero.getBoundingClientRect(), b = this.cur.el.getBoundingClientRect();
    const s = this.s, h = L.offsetHeight, r = TILT * Math.PI / 180, t = this.cur.set;
    // Lower edge by default; the upper edge when the measured track runs through the lower part of the tile.
    if (this.cur.top == null) {
      const vs = t.track.map(p => (p[1] - t.crop.y) / t.crop.c), lim = h / s + .08;
      this.cur.top = Math.max(...vs) > 1 - lim && Math.min(...vs) > lim;
      L.classList.toggle('top', this.cur.top);
    }
    const d = (this.cur.top ? -1 : 1) * (s / 2 - h / 2);
    const cx = b.left + b.width / 2 - d * Math.sin(r), cy = b.top + b.height / 2 + d * Math.cos(r);
    L.style.transform = `translate3d(${(cx - s / 2 - hb.left).toFixed(2)}px,${(cy - h / 2 - hb.top).toFixed(2)}px,0) rotate(${TILT}deg)`;
    // Test the rotated caption itself, not just the tile centre. Drift and scrolling can move
    // an initially safe caption into the introduction; never let it cover text or actions.
    const label = L.getBoundingClientRect(), text = this.text.getBoundingClientRect(), gap = 12;
    const overlap = label.right > text.left - gap && label.left < text.right + gap &&
      label.bottom > text.top - gap && label.top < text.bottom + gap;
    const clipped = label.left < 8 || label.right > innerWidth - 8 || label.top < Math.max(64, hb.top);
    L.style.visibility = overlap || clipped ? 'hidden' : 'visible';
    L.style.pointerEvents = overlap || clipped ? 'none' : '';

  }

}
