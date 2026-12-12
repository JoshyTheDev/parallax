// Read-only client for the public demonstration. The production write helper is not shipped.
export class ApiError extends Error { constructor(status, detail, url) { super(detail || `HTTP ${status}`); this.status = status; this.url = url; } }
export async function get(url, { signal } = {}) {
  const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store', signal });
  if (!r.ok) { let d; try { d = (await r.json()).detail; } catch { } throw new ApiError(r.status, typeof d === 'string' ? d : null, url); }
  return r.json();
}
// Poller with exponential backoff on failure. onData(data) / onError(err).
export function poll(fn, ms, onData, onError) {
  let delay = ms, timer = null, stopped = false;
  const tick = async () => {
    try { onData(await fn()); delay = ms; } catch (e) { onError?.(e); delay = Math.min(delay * 2, 60000); }
    if (!stopped) timer = setTimeout(tick, document.hidden ? Math.max(delay, 30000) : delay);
  };
  tick();
  return { now() { clearTimeout(timer); tick(); }, stop() { stopped = true; clearTimeout(timer); } };
}
