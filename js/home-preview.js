// Public homepage: recorded statistics and imagery, plus a clearly labelled procedural simulation.
import { Backdrop } from './mosaic.js';
import { Story } from './story.js';
import { mountEvidence } from './evidence-player.js';

const get = f => fetch(f).then(r => r.ok ? r.json() : null).catch(() => null);
const $ = s => document.querySelector(s);
const fmt = v => Number.isFinite(v) ? v.toLocaleString('en-GB') : '—';
let pref = null; try { pref = localStorage.getItem('parallax-motion'); } catch { }
const still = pref === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
if (still) document.documentElement.dataset.motion = 'reduce';
(async () => {
  if (!$('#hero')) return;   // The shared site chrome also runs on documentation pages.
  const [sc, groups] = await Promise.all([get('data/api/science.json'), get('data/api/groups.json')]);
  const pre = (sc?.precoveries || []).filter(p => /precovery/.test(p.classification || ''));

  // Statistics: same definitions as the research pages.
  if (sc) {
    $('#s-fields').textContent = fmt(Array.isArray(groups) ? groups.length : NaN);   // same count as Research overview
    $('#s-known').textContent = fmt(sc.known_recoveries?.unique_objects);
    $('#s-pre').textContent = fmt(pre.length);
    $('#s-cand').textContent = fmt(sc.candidates?.credible);
  }

  new Backdrop($('#hero'), { still });
  if ($('.hw')) new Story($('.hw'), { still });
  mountEvidence(document, { still });
})();

