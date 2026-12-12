'use strict';
// Simple / Advanced level of detail. Applied to <html data-view> before first paint.
// Simple is the default for a first visit; the choice is remembered when storage is available.
(() => {
  const root = document.documentElement, KEY = 'parallax-view';
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const write = v => { try { localStorage.setItem(KEY, v); } catch {} };
  root.dataset.view = read() === 'advanced' ? 'advanced' : 'simple';
  const sync = () => document.querySelectorAll('[data-view-set]').forEach(b => {
    const on = b.dataset.viewSet === root.dataset.view;
    b.setAttribute('aria-pressed', String(on));
  });
  const set = v => {
    if (v !== 'simple' && v !== 'advanced') return;
    if (v === root.dataset.view) { sync(); return; }
    root.dataset.view = v; write(v); sync();
    document.dispatchEvent(new CustomEvent('parallax-view', { detail: v }));
  };
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-view-set]');
    if (b) set(b.dataset.viewSet);
  });
  // Another tab changed the choice: follow it.
  addEventListener('storage', e => { if (e.key === KEY) set(e.newValue === 'advanced' ? 'advanced' : 'simple'); });
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', sync) : sync();
})();
