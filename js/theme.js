'use strict';
// Applies a stored light/dark choice before first paint; without one the page follows the system (dark by default).
(() => {
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem('parallax-theme'); } catch { return null; } };
  const write = v => { try { v ? localStorage.setItem('parallax-theme', v) : localStorage.removeItem('parallax-theme'); } catch {} };
  const stored = read();
  if (stored === 'light' || stored === 'dark') root.dataset.theme = stored;
  const system = () => matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const current = () => root.dataset.theme || system();
  const label = b => {
    const next = current() === 'dark' ? 'light' : 'dark';
    b.setAttribute('aria-label', `Switch to ${next} theme`);
    b.title = `Switch to ${next} theme`;
    b.dataset.mode = current();
  };
  const wire = () => document.querySelectorAll('[data-theme-toggle]').forEach(b => {
    label(b);
    b.addEventListener('click', () => {
      const next = current() === 'dark' ? 'light' : 'dark';
      // Choosing the system's own scheme clears the override, so the page follows the system again.
      if (next === system()) { delete root.dataset.theme; write(null); } else { root.dataset.theme = next; write(next); }
      document.querySelectorAll('[data-theme-toggle]').forEach(label);
      document.dispatchEvent(new CustomEvent('parallax-theme'));
    });
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => document.querySelectorAll('[data-theme-toggle]').forEach(label));
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();
})();
