// "How Parallax works" (demo/overlay/preview.html): an illustrative, procedurally generated SVG loop. Not research
// data. Each page load draws a new scene from a fresh seed (?hwseed=N reproduces one): one star field shared by four
// simulated exposures that differ only in faint noise, overall brightness and the asteroid's position.
// Sequence: four exposures in a 2 x 2 grid -> the first opens into one aligned view ("Aligning exposures") -> exposures
// alternate and each position is circled ("Detected position") -> the circles are joined ("Tracklet") -> the
// exposures replay in order over the finished track -> back to the four exposures. The loop ends where it began.

const NS = 'http://www.w3.org/2000/svg';
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const seg = (t, a, b) => ease((t - a) / (b - a));
const c01 = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const two = n => String(n).padStart(2, '0');

const FW = 560, FH = 280, L = 23;                             // field size (field units); loop length (s)
const D = [7.5, 8.6, 9.7, 10.8];                               // detection phase: exposure k comes forward
const CYC = 14.2, STEP = .6, REPS = 3;                         // replay: 3 x 4 exposures, 0.5 s each
const LAYOUT = {
  wide: { W: 750, H: 340, main: { x: 95, y: 30, w: 560, h: 280 }, thumbs: [0, 1, 2, 3].map(i => ({ x: 123 + (i % 2) * 264, y: 44 + Math.floor(i / 2) * 154, w: 240, h: 120 })), r: 10, fs: 13 },
  narrow: { W: 400, H: 270, main: { x: 8, y: 40, w: 384, h: 192 }, thumbs: [0, 1, 2, 3].map(i => ({ x: 8 + (i % 2) * 208, y: 32 + Math.floor(i / 2) * 130, w: 184, h: 92 })), r: 8, fs: 12 },
};

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function scene(seed) {
  const r = mulberry32(seed), u = (a, b) => a + (b - a) * r();
  // Asteroid: straight track at constant rate (four evenly spaced positions), inside a margin that leaves room for
  // the annotations at every layout.
  const A = { x0: 110, x1: FW - 110, y0: 64, y1: FH - 64 };
  let P;
  for (let i = 0; i < 1000; i++) {
    const ang = u(0, Math.PI * 2), step = u(40, 62), x = u(A.x0, A.x1), y = u(A.y0, A.y1);
    P = [0, 1, 2, 3].map(k => [x + Math.cos(ang) * step * k, y + Math.sin(ang) * step * k]);
    if (P.every(([px, py]) => px >= A.x0 && px <= A.x1 && py >= A.y0 && py <= A.y1)) break;
  }
  const ast = { r: u(.8, 1.05), a: u(.5, .72) };              // faint: like an ordinary dim star
  const n = Math.round(u(130, 220)), stars = [];
  while (stars.length < n) {
    const x = u(2, FW - 2), y = u(2, FH - 2);
    if (P.some(([px, py]) => Math.hypot(px - x, py - y) < 16)) continue;
    const m = Math.pow(r(), 3.4);
    stars.push({ x, y, rad: .4 + m * 1.8, a: .34 + m * .64, soft: m > .4 });
  }
  const exps = P.map(() => ({ dx: u(-12,12), dy: u(-9,9), k: u(.88, 1), noise: Array.from({ length: Math.round(u(16, 30)) }, () => ({ x: u(0, FW), y: u(0, FH), rad: u(.3, .55), a: u(.06, .16) })) }));
  // Simulated capture times: a random start during the night, a regular cadence.
  const t0 = Math.floor(u(1, 5) * 3600 + u(0, 3599)), dt = Math.round(u(12, 20) * 60 + u(0, 59));
  const times = P.map((_, i) => { const s = t0 + i * dt; return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; });
  return { seed, P, ast, stars, exps, times };
}

export class Story {
  constructor(root, { still }) {
    this.root = root; this.still = still; this.paused = still; this.t = still ? 16 : 0; this.st = root.querySelector('.hw-stage');
    const q = +new URLSearchParams(location.search).get('hwseed');
    this.S = scene(q || (crypto.getRandomValues(new Uint32Array(1))[0] || 1)); this.st.dataset.seed = this.S.seed;
    this.build();
    addEventListener('resize', () => { if (this.mode() !== this.lay) { this.build(); this.render(this.still ? this.stillT : this.t || 0); } });
    this.play = root.querySelector('#hw-play');
    this.play.textContent = this.paused ? 'Play' : 'Pause';
    this.play.addEventListener('click', () => { this.paused = !this.paused; this.play.textContent = this.paused ? 'Play' : 'Pause'; this.play.setAttribute('aria-label', this.paused ? 'Play simulation' : 'Pause simulation'); this.run(); });
    root.querySelector('#hw-replay').addEventListener('click', () => { this.t = 0; this.render(0); this.paused = false; this.play.textContent = 'Pause'; this.run(); });
    root.story = this;
    this.vis = false;
    new IntersectionObserver(([e]) => { this.vis = e.isIntersecting; this.run(); }, { rootMargin: '40px' }).observe(this.st);
    document.addEventListener('visibilitychange', () => this.run());
  }
  mode() { return innerWidth > 760 ? 'wide' : 'narrow'; }

  build() {
    const S = this.S, lay = this.lay = this.mode(), G = this.G = LAYOUT[lay], f = v => v.toFixed(1);
    const M = G.main, s = M.w / FW, mp = ([x, y]) => [M.x + x * s, M.y + y * s];
    const P = this.P = S.P.map(mp);
    // Image of one exposure in field units; placed with a transform onto any rectangle.
    const img = i => `<g clip-path="url(#hw-clip)"><rect class="hw-bg" width="${FW}" height="${FH}"/><g class="hw-pointing"><use href="#hw-field" opacity="${S.exps[i].k.toFixed(3)}"/>
        <g fill="#E8EAEE">${S.exps[i].noise.map(p => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${p.rad.toFixed(2)}" fill-opacity="${p.a.toFixed(2)}"/>`).join('')}</g>
        <circle cx="${f(S.P[i][0])}" cy="${f(S.P[i][1])}" r="${S.ast.r.toFixed(2)}" fill="#E8EAEE" fill-opacity="${(S.ast.a * S.exps[i].k).toFixed(3)}"/></g></g>`;
    const place = R => `translate(${f(R.x)} ${f(R.y)}) scale(${(R.w / FW).toFixed(5)})`;
    const star = q => `<circle cx="${f(q.x)}" cy="${f(q.y)}" r="${q.rad.toFixed(2)}" fill-opacity="${q.a.toFixed(2)}" stroke="#E8EAEE" stroke-width=".65" stroke-opacity="${(q.a*.7).toFixed(2)}" vector-effect="non-scaling-stroke"${q.soft ? ' filter="url(#hw-soft)"' : ''}/>${q.soft ? `<circle cx="${f(q.x)}" cy="${f(q.y)}" r="${(q.rad * .5).toFixed(2)}" fill-opacity="${Math.min(1, q.a + .2).toFixed(2)}"/>` : ''}`;
    const ref = [...S.stars].sort((a,b) => (Math.hypot(a.x-FW/2,a.y-FH/2)-a.a*100) - (Math.hypot(b.x-FW/2,b.y-FH/2)-b.a*100))[0];
    const lab = this.labels();
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${G.W} ${G.H}`); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'hw-svg');
    svg.style.setProperty('--fs', G.fs + 'px');
    svg.innerHTML = `<defs>
        <filter id="hw-soft" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation=".85"/></filter>
        <clipPath id="hw-clip"><rect width="${FW}" height="${FH}"/></clipPath>
        <g id="hw-field" fill="#E8EAEE">${S.stars.map(star).join('')}</g>
        <mask id="hw-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${G.W}" height="${G.H}"><rect width="${G.W}" height="${G.H}" fill="#fff"/>${P.map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${G.r + 2.5}" fill="#000"/>`).join('')}</mask>
      </defs>
      <g class="hw-main">${S.exps.map((_, i) => `<g class="hw-m" transform="${place(M)}">${img(i)}</g>`).join('')}</g>
      <g class="hw-outl">${[1, 2, 3].map(() => '<rect class="hw-frame"/>').join('')}</g>
      <g class="hw-thumbs">${G.thumbs.map((R, i) => `<g class="hw-th"><g class="hw-ti" transform="${place(R)}">${img(i)}</g><path class="hw-ref" d="M${f(R.x+ref.x*R.w/FW-5)} ${f(R.y+ref.y*R.w/FW)}h10M${f(R.x+ref.x*R.w/FW)} ${f(R.y+ref.y*R.w/FW-5)}v10" fill="none" stroke="#ADB5C0" stroke-width=".7"/><rect class="hw-frame" x="${R.x}" y="${R.y}" width="${R.w}" height="${R.h}"/>
        <text class="hw-t" x="${R.x}" y="${R.y - 7}">Exposure ${two(i + 1)}</text><text class="hw-t hw-mono" x="${R.x + R.w}" y="${R.y - 7}" text-anchor="end">${S.times[i]}</text></g>`).join('')}</g>
      <polyline class="hw-line" points="${P.map(p => p.map(f).join(',')).join(' ')}" mask="url(#hw-cut)"/>
      ${P.map(([x, y]) => `<circle class="hw-ring" cx="${f(x)}" cy="${f(y)}" r="${G.r}"/>`).join('')}
      <text class="hw-t hw-note-a" x="${M.x + M.w / 2}" y="${M.y + 18}" text-anchor="middle">Aligning exposures</text>
      <g class="hw-ann hw-det"><path d="${lab.det.path}"/><text class="hw-t" x="${f(lab.det.tx)}" y="${f(lab.det.ty)}" text-anchor="${lab.det.anchor}">Detected position</text></g>
      <g class="hw-ann hw-trk"><path d="${lab.trk.path}"/><text class="hw-t hw-gold" x="${f(lab.trk.tx)}" y="${f(lab.trk.ty)}" text-anchor="${lab.trk.anchor}">Tracklet — detected path</text></g>
      <text class="hw-t hw-mono hw-ind" x="${M.x + 10}" y="${M.y + M.h - 10}"></text>`;
    this.st.replaceChildren(svg);
    const q = sel => [...svg.querySelectorAll(sel)];
    Object.assign(this, { svg, mains: q('.hw-m'), outl: q('.hw-outl rect'), ths: q('.hw-th'), th0: svg.querySelector('.hw-th .hw-ti'),
      rings: q('.hw-ring'), line: svg.querySelector('.hw-line'), noteA: svg.querySelector('.hw-note-a'), det: svg.querySelector('.hw-det'), trk: svg.querySelector('.hw-trk'), ind: svg.querySelector('.hw-ind') });
    this.len = P.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0);
    this.line.style.strokeDasharray = this.len;
    this.lab = lab;
    this.stillT = CYC + 1.1;                                   // static alternative: replay phase, track and labels shown
    this.render(this.t || 0);
  }

  // Annotation placement around this scene's track: try directions perpendicular to the track (and diagonals), keep
  // the label inside the view and clear of every circle and the track. Positions in SVG units of the current layout.
  labels() {
    const G = this.G, M = G.main, P = this.P, fs = G.fs, cw = fs * .56;
    const dir = [P[3][0] - P[0][0], P[3][1] - P[0][1]], dl = Math.hypot(...dir), ux = dir[0] / dl, uy = dir[1] / dl;
    const nrm = [[-uy, ux], [uy, -ux]];
    const segs = P.slice(1).map((p, i) => [P[i], p]);
    const distSeg = (x, y, [a, b]) => { const vx = b[0] - a[0], vy = b[1] - a[1], k = c01(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy)); return Math.hypot(x - a[0] - k * vx, y - a[1] - k * vy); };
    const tryPlace = (from, text, prefer, avoid = []) => {
      const w = text.length * cw, h = fs * 1.2, outs = [];
      for (const n of prefer === 1 ? [nrm[1], nrm[0]] : [nrm[0], nrm[1]])
        for (const rot of [0, .5, -.5, .9, -.9]) for (const len of [26, 38, 52]) {
          const c = Math.cos(rot), s = Math.sin(rot), dx = n[0] * c - n[1] * s, dy = n[0] * s + n[1] * c;
          const sx = from[0] + dx * (G.r + 3), sy = from[1] + dy * (G.r + 3), ex = sx + dx * len, ey = sy + dy * len;
          const anchor = dx >= 0 ? 'start' : 'end', tx = ex + (dx >= 0 ? 4 : -4), ty = ey + fs * .35;
          const bx = anchor === 'start' ? tx : tx - w, by = ty - fs * .9;
          const box = { x0: bx - 3, x1: bx + w + 3, y0: by - 3, y1: by + h + 3 };
          if (box.x0 < M.x + 6 || box.x1 > M.x + M.w - 6 || box.y0 < M.y + 26 || box.y1 > M.y + M.h - 24) continue;
          const pts = []; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 2; j++) pts.push([box.x0 + (box.x1 - box.x0) * i / 8, box.y0 + (box.y1 - box.y0) * j / 2]);
          if (P.some(([px, py]) => pts.some(([x, y]) => Math.hypot(x - px, y - py) < G.r + 5))) continue;
          if (pts.some(([x, y]) => segs.some(sg => distSeg(x, y, sg) < 5))) continue;
          if (avoid.some(b => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1))) continue;
          // the leader itself must not cross another circle
          if (P.some(([px, py]) => px !== from[0] && distSeg(px, py, [[sx, sy], [ex, ey]]) < G.r + 2)) continue;
          return { path: `M${sx.toFixed(1)} ${sy.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`, tx, ty, anchor, box, side: n === nrm[0] ? 0 : 1 };
        }
      return null;
    };
    const det = tryPlace(P[0], 'Detected position', 0) || tryPlace(P[1], 'Detected position', 0);
    const mid = [(P[1][0] + P[2][0]) / 2, (P[1][1] + P[2][1]) / 2];
    const trk = tryPlace(mid, 'Tracklet — detected path', det ? 1 - det.side : 1, det ? [det.box] : []) || tryPlace(mid, 'Tracklet — detected path', det ? det.side : 0);
    const none = { path: '', tx: -999, ty: -999, anchor: 'start', box: null };
    return { det: det || none, trk: trk || none, ok: !!(det && trk) };
  }

  run() {
    const on = this.vis && !document.hidden && !this.paused;
    if (on && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(n => this.frame(n)); }
    if (!on && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
  }
  frame(now) {
    this.t = (this.t + Math.min(.1, (now - this.last) / 1000)) % L; this.last = now;
    this.render(this.t);
    this.raf = requestAnimationFrame(n => this.frame(n));
  }

  fwd(t) {
    if (t < D[0]) return 0;
    if (t < CYC) { let k = 0; for (let j = 0; j < 4; j++) if (t >= D[j]) k = j; return k; }
    if (t < CYC + REPS * 4 * STEP) return Math.floor((t - CYC) / STEP) % 4;
    return 3;
  }

  render(t) {
    const G = this.G, M = G.main, f = v => v.toFixed(3);
    const stage = t < 3 ? 0 : t < 7.2 ? 1 : t < 11.8 ? 2 : t < CYC ? 3 : 4;
    const explanations = [
      'Four images record the same sky at different times.',
      'Small pointing differences are corrected so the same stars line up.',
      'The stars stay still. Circles mark the faint object in each image.',
      'The measured positions form a tracklet: a short path across the sky.',
      'Replay the actual simulated exposures: only the asteroid changes position.'
    ];
    if (this.stage !== stage) {
      this.stage = stage;
      this.root.querySelectorAll('.hw-steps li').forEach((el,i) => { if(i===stage) el.setAttribute('aria-current','step'); else el.removeAttribute('aria-current'); });
      this.root.querySelector('#hw-explain').textContent = explanations[stage];
      this.st.dataset.stage = ['Observe','Align','Detect','Track','Replay'][stage];
    }
    // Register within separate exposure panels. The images never slide into a pile.
    const correction = 1-seg(t,3.3,5.9), grid = 1-seg(t,6.1,7.1), reset = seg(t,22,23);
    this.ths.forEach((g,i) => {
      g.style.opacity = f(Math.max(grid,reset));
      g.querySelector('.hw-ref').style.opacity=f(seg(t,3.1,3.5)*(1-seg(t,6,6.2)));
      const q=this.S.exps[i];
      g.querySelector('.hw-pointing').setAttribute('transform',`translate(${f(q.dx*Math.max(correction,reset))} ${f(q.dy*Math.max(correction,reset))})`);
    });
    this.outl.forEach(r => { r.style.opacity=0; });
    const k=this.fwd(t), main=seg(t,6.4,7.2)*(1-seg(t,21.7,22.4));
    this.mains.forEach((g,i) => { g.style.opacity=i===k ? f(main) : 0; });
    this.noteA.style.opacity=0;
    const out=1-seg(t,21.7,22.2), replay=t>=CYC;
    this.rings.forEach((el,j) => {
      const e=seg(t,D[j]+.2,D[j]+.55);
      el.style.opacity=f(e*out*(replay && j!==k ? .48 : 1));
      el.setAttribute('r',f(G.r*(replay && j===k ? 1.1 : 1)));
    });
    this.det.style.opacity=f(seg(t,8,8.4)*(1-seg(t,11.4,11.8)));
    this.line.style.strokeDashoffset=f(this.len*(1-seg(t,11.9,13.7)));
    this.line.style.opacity=t<11.9 ? 0 : f(out);
    this.trk.style.opacity=f(seg(t,13.4,13.8)*out);
    this.ind.textContent=`Exposure ${two(k+1)} / 04`;
    this.ind.style.opacity=f(main);
    this.st.dataset.time=f(t);
  }
}
