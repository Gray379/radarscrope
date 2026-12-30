export class HttpError extends Error {
  constructor(message, status = 0, url = '') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
  }
}

// Bound only in the model worker. UI requests keep their own cancellation signals.
let radarSignal;
export function setModelSignal(signal) { radarSignal = signal; }
function modelController() {
  const controller = new AbortController();
  if (radarSignal) {
    radarSignal.throwIfAborted();
    return { signal: AbortSignal.any([controller.signal, radarSignal]), abort: () => controller.abort() };
  }
  return controller;
}

const DEFAULT_TIMEOUT = 20000;

export async function fetchText(url, opts = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT, headers = {}, maxBytes = 14 * 1024 * 1024, method = 'GET', body, signal, includeErrorBody = false } = opts;
  const controller = modelController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : body,
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow'
    });
    const buf = await res.arrayBuffer();
    const ms = Date.now() - t0;
    if (!res.ok) {
      let detail = '';
      if (includeErrorBody) {
        const snippet = new TextDecoder('utf-8').decode(buf).replace(/\s+/g, ' ').trim().slice(0, 300);
        if (snippet) detail = ' — ' + snippet;
      }
      throw Object.assign(new HttpError('HTTP ' + res.status + detail, res.status, url), { ms });
    }
    if (buf.byteLength > maxBytes) throw Object.assign(new HttpError('响应过大 ' + buf.byteLength + 'B', res.status, url), { ms });
    let text = new TextDecoder('utf-8').decode(buf);
    if (/^\uFEFF/.test(text)) text = text.slice(1);
    return { text, ms, status: res.status, bytes: buf.byteLength, url };
  } catch (err) {
    const ms = Date.now() - t0;
    if (err instanceof HttpError) { if (err.ms === undefined) err.ms = ms; throw err; }
    if (err && err.name === 'AbortError') {
      const cancelled = Boolean(signal && signal.aborted);
      throw Object.assign(new HttpError(cancelled ? '已取消' : '超时 ' + timeoutMs + 'ms', 0, url), { ms, cancelled });
    }
    throw Object.assign(new HttpError(String((err && err.message) || err), 0, url), { ms });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function fetchBytes(url, opts = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT, headers = {}, maxBytes = 12 * 1024 * 1024, method = 'GET', signal } = opts;
  const controller = modelController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { method, headers, signal: controller.signal, cache: 'no-store', credentials: 'omit', redirect: 'follow' });
    const ms = Date.now() - t0;
    if (!res.ok) throw Object.assign(new HttpError('HTTP ' + res.status, res.status, url), { ms });
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) throw Object.assign(new HttpError('响应过大 ' + ab.byteLength + 'B', res.status, url), { ms });
    if (ab.byteLength === 0) throw Object.assign(new HttpError('空响应', res.status, url), { ms });
    return { bytes: new Uint8Array(ab), byteLength: ab.byteLength, ms, status: res.status, url };
  } catch (err) {
    const ms = Date.now() - t0;
    if (err instanceof HttpError) { if (err.ms === undefined) err.ms = ms; throw err; }
    if (err && err.name === 'AbortError') throw Object.assign(new HttpError('超时 ' + timeoutMs + 'ms', 0, url), { ms });
    throw Object.assign(new HttpError(String((err && err.message) || err), 0, url), { ms });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function fetchFirstBytes(candidates, opts = {}) {
  const tried = [];
  for (const url of candidates) {
    try {
      return await fetchBytes(url, opts);
    } catch (err) {
      tried.push({ url, error: err.message, status: err.status || 0, ms: err.ms || 0 });
    }
  }
  const detail = tried.map(t => t.url + ' → ' + t.error).join(' | ');
  throw Object.assign(new HttpError('候选地址全部失败: ' + detail, 0, candidates[0] || ''), { tried });
}

export async function fetchJson(url, opts = {}) {
  const r = await fetchText(url, opts);
  try {
    return { ...r, data: JSON.parse(r.text) };
  } catch {
    throw Object.assign(new HttpError('JSON 解析失败', r.status, url), { ms: r.ms });
  }
}

export const asText = (t) => t;

export async function fetchFirst(candidates, opts = {}, parse = (t) => JSON.parse(t)) {
  const tried = [];
  for (const url of candidates) {
    try {
      const r = await fetchText(url, opts);
      let data;
      try {
        data = parse(r.text);
      } catch (e) {
        tried.push({ url, error: '解析失败: ' + String((e && e.message) || e).slice(0, 120), status: r.status, ms: r.ms });
        continue;
      }
      return { url, text: r.text, data, ms: r.ms, tried };
    } catch (err) {
      tried.push({ url, error: err.message, status: err.status || 0, ms: err.ms || 0 });
    }
  }
  const detail = tried.map(t => t.url + ' → ' + t.error).join(' | ');
  throw Object.assign(new HttpError('候选地址全部失败: ' + detail, 0, candidates[0] || ''), { tried });
}

export function pickUrls(custom, defaults) {
  if (Array.isArray(custom) && custom.length) return custom.filter(u => /^https?:\/\//.test(u));
  return defaults;
}

export function preview(text, n = 1500) {
  return String(text || '').slice(0, n);
}
