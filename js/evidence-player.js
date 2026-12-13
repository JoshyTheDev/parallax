// Derived playback reads sanitised visualisation metadata only. No scientific input is changed.
export async function mountEvidence(root = document, { still = false } = {}) {
  const $ = s => root.querySelector(s);
  const get = f => fetch(f).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!$('#bl-a')) return;
  const data = await get('data/api/registered-764647.json');
  if (!data?.frames?.length) return;
  const F = data.frames, image = $('#bl-a'), mk = $('#bl-mk'), dots = $('#bl-dots');
  const playButton = $('#bl-play'), view = $('#bl-view'), overlay = $('#bl-overlay');
  let k = 0, playing = !still, visible = false, timer = null;
  const loaded = await Promise.all(F.flatMap(f => [f.aligned, f.original]).map(src => new Promise(resolve => {
    const im = new Image(); im.onload = () => resolve([src, im]); im.onerror = () => resolve([src, null]); im.src = 'data/' + src;
  })));
  const images = new Map(loaded);
  dots.innerHTML = F.map((f,i) => `<button type="button" data-i="${i}" class="${f.flagged ? 'flag' : ''}" aria-label="Exposure ${i+1}${f.flagged ? ', flagged' : ', catalogue position'}">${i+1}${f.flagged ? ' *' : ''}</button>`).join('');
  const show = i => {
    k = i;
    const aligned = view.value === 'aligned', f = F[k], src = aligned ? f.aligned : f.original;
    if (!images.get(src)) { $('#bl-status').textContent = 'Exposure image unavailable'; return; }
    image.src = images.get(src).src; image.classList.add('on');
    image.alt = `Pan-STARRS1 exposure ${k+1}, ${f.utc}, ${f.flagged ? 'flagged diagnostic' : 'catalogue position'}; ${aligned ? 'derived aligned view' : 'original cutout'}`;
    const positions = aligned ? f.positions : f.original_positions, q = positions[k];
    mk.setAttribute('transform', `translate(${q.x} ${q.y})`); mk.classList.toggle('flag', f.flagged);
    // Omit the diagnostic exposure from the displayed catalogue path.
    $('#bl-track').setAttribute('points', positions.filter(p => !F[p.epoch].flagged).map(p => `${p.x},${p.y}`).join(' '));
    $('#bl-track').style.display = overlay.checked ? '' : 'none';
    dots.querySelectorAll('button').forEach((b,j) => b.setAttribute('aria-current', String(j === k)));
    $('#bl-status').textContent = `Exposure ${k+1} / 4 · ${f.utc.slice(11,23)} UTC · ${f.flagged ? 'Flagged — diagnostic only' : 'Catalogue position'}`;
    $('#bl-derived').textContent = aligned ? 'Aligned: derived WCS visualisation, north up and east left; 0.25 arcsec/pixel. Blank chequered regions have no valid pixels.' : 'Original archived cutout, original orientation and per-image intensity stretch. The marker shows the projected catalogue position.';
    image.parentNode.dataset.exposure = k; image.parentNode.dataset.view = view.value;
  };
  const run = () => {
    clearInterval(timer); timer = null;
    playButton.textContent = playing ? 'Pause' : 'Play';
    playButton.setAttribute('aria-label', playing ? 'Pause real exposures' : 'Play real exposures');
    playButton.setAttribute('aria-pressed', String(playing));
    if (playing && visible && !document.hidden) timer = setInterval(() => show((k+1)%F.length), 1200);
  };
  playButton.addEventListener('click', () => { playing = !playing; run(); });
  view.addEventListener('change', () => show(k)); overlay.addEventListener('change', () => show(k));
  dots.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { playing = false; run(); show(+b.dataset.i); } });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(image.parentNode);
  document.addEventListener('visibilitychange', run);
  show(0); run();
}
