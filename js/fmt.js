// Formatting helpers. Every value shown originates from an API field; missing → "—".
export const DASH = '—';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fin = v => typeof v === 'number' && Number.isFinite(v);
export const num = (v, d = 2) => fin(v) ? v.toFixed(d) : DASH;
export const missing = why => `<span class="dim" title="${esc(why)}">${DASH}</span>`;
export const val = (v, d, unit, why = 'field absent in API response') =>
  fin(v) ? `${v.toFixed(d)}${unit ? `<span class="u"> ${unit}</span>` : ''}` : missing(why);
export const pm = (v, s, d, unit) => fin(v)
  ? `${v.toFixed(d)}${fin(s) ? `<span class="u"> ± </span>${s.toFixed(d)}` : ''}${unit ? `<span class="u"> ${unit}</span>` : ''}`
  : missing('field absent in API response');

function sexa(v, hours) {
  let x = hours ? (((v % 360) + 360) % 360) / 15 : Math.abs(v);
  const sgn = !hours && v < 0 ? '−' : (!hours ? '+' : '');
  let a = Math.floor(x), m = Math.floor((x - a) * 60), s = ((x - a) * 60 - m) * 60;
  const sd = hours ? 3 : 2;
  if (+s.toFixed(sd) >= 60) { s = 0; m += 1; } if (m >= 60) { m = 0; a += 1; }
  return `${sgn}${String(a).padStart(2, '0')}${hours ? 'ʰ' : '°'}${String(m).padStart(2, '0')}${hours ? 'ᵐ' : '′'}${s.toFixed(sd).padStart(sd + 3, '0')}${hours ? 'ˢ' : '″'}`;
}
let coordMode = 'sexa';
try { coordMode = localStorage.getItem('parallax.coord') || 'sexa'; } catch { }
export const getCoordMode = () => coordMode;
export function toggleCoordMode() { coordMode = coordMode === 'sexa' ? 'deg' : 'sexa'; try { localStorage.setItem('parallax.coord', coordMode); } catch { } }
export const ra = v => !fin(v) ? DASH : coordMode === 'sexa' ? sexa(v, true) : `${v.toFixed(6)}°`;
export const dec = v => !fin(v) ? DASH : coordMode === 'sexa' ? sexa(v, false) : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(6)}°`;
export const raDecPlain = (r, d) => `${r.toFixed(6)} ${d >= 0 ? '+' : ''}${d.toFixed(6)}`;

export const jdToDate = jd => new Date((jd - 2440587.5) * 86400000);
export const isot = jd => fin(jd) ? jdToDate(jd).toISOString().replace('Z', '').slice(0, 23) : DASH;
export const hms = t => new Date(t * 1000).toISOString().slice(11, 19);
export function ago(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${(s / 3600).toFixed(1)}h`;
}
export function bytes(b) {
  if (!fin(b)) return DASH;
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; }
  return `${b.toFixed(b < 10 && i ? 2 : 1)} ${u[i]}`;
}

// classification → semantic class (UI_DESIGN §2). Labels are always the exact backend string.
export const CLASS_TONE = {
  probable_known_object_match: 'ok', ambiguous_match: 'warn', awaiting_further_observations: 'info',
  unmatched_candidate: 'info', catalogue_verification_unavailable: 'err',
};
// Human label for display; exact backend string stays in the tooltip (and raw JSON).
export const CLASS_LABEL = {
  probable_known_object_match: 'probable known object', ambiguous_match: 'ambiguous match',
  awaiting_further_observations: 'awaiting observations', unmatched_candidate: 'unmatched candidate',
  catalogue_verification_unavailable: 'catalogue check unavailable',
};
export const human = k => CLASS_LABEL[k] || String(k ?? DASH).replace(/_/g, ' ');
// Plain wording for the Simple view. Anything preliminary says it is not yet confirmed.
export const PLAIN_LABEL = {
  probable_known_object_match: 'known asteroid', ambiguous_match: 'could be one of several known asteroids · not yet confirmed',
  awaiting_further_observations: 'unidentified · not yet confirmed', unmatched_candidate: 'unidentified candidate · not yet confirmed',
  catalogue_verification_unavailable: 'not yet checked against the catalogues',
};
export const plain = k => PLAIN_LABEL[k] || human(k);
export const badge = c => `<span class="cb ${CLASS_TONE[c] || ''}" title="classification: ${esc(c ?? DASH)}"><span class="adv-only">${esc(c ? human(c) : DASH)}</span><span class="simple-only">${esc(c ? plain(c) : DASH)}</span></span>`;
export const CLASS_CAVEAT = {
  catalogue_verification_unavailable: ['err', 'Service/configuration/schema failure is not evidence of novelty.'],
  unmatched_candidate: ['', 'Unmatched tracklets are not discoveries.'],
  awaiting_further_observations: ['', 'Not an orbit determination or discovery claim.'],
  probable_known_object_match: ['', 'Probable match to a catalogued object; catalogue coverage is finite.'],
  ambiguous_match: ['', 'More than one catalogued object is compatible with the measurements.'],
};

// Parsing for the search form: sexagesimal (hours for RA) or decimal degrees.
export function parseAngle(s, isRA) {
  s = String(s).trim(); if (!s) return NaN;
  const parts = s.replace(/[hdms°′″'":]/g, ' ').trim().split(/\s+/);
  if (parts.length === 1) return +parts[0];
  const neg = /^-|^−/.test(s);
  const [a, m = 0, sec = 0] = parts.map(p => Math.abs(parseFloat(p.replace('−', '-'))));
  const v = a + m / 60 + sec / 3600;
  return (neg ? -1 : 1) * (isRA ? v * 15 : v);
}
export function parseEpoch(s) {
  s = String(s).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return +s;
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isFinite(t) ? t / 86400000 + 2440587.5 : NaN;
}
