import { SOURCES, getSource } from './sources/index.js';
import * as store from './store.js';
import { mergeAll } from './merge.js';
import { scoreAll } from './scoring.js';

export function sourceStatus(source, payload) {
  const fetch = (payload && payload.fetch) || {};
  const ageMin = fetch.at ? Math.round((Date.now() - fetch.at) / 60000) : null;
  return {
    id: source.id,
    label: source.label,
    homepage: source.homepage,
    ttlMinutes: source.ttlMinutes,
    enabled: true,
    ok: Boolean(fetch.ok),
    error: fetch.error || null,
    count: Array.isArray(payload && payload.items) ? payload.items.length : 0,
    at: fetch.at || 0,
    ageMin,
    stale: ageMin === null || ageMin > source.ttlMinutes,
    detail: fetch.detail || '',
    url: fetch.url || '',
    tried: fetch.tried || [],
    preview: (payload && payload.preview) || ''
  };
}

export async function refreshSource(id, opts = {}) {
  const source = getSource(id);
  if (!source) throw new Error('未知数据源: ' + id);
  const settings = opts.settings || (await store.getSettings());
  const prev = await store.getSourceData(id);
  const fresh = prev && prev.fetch && prev.fetch.ok && Date.now() - prev.fetch.at < source.ttlMinutes * 60000;
  if (fresh && !opts.force) {
    return { id, skipped: true, ok: true, count: (prev.items || []).length, detail: '缓存仍新鲜，跳过' };
  }
  const urls = settings.sourceUrls && settings.sourceUrls[id] ? String(settings.sourceUrls[id]).split(/[\s,]+/).filter(Boolean) : undefined;
  try {
    const out = await source.run({ settings, prev, urls, log: opts.log });
    if (opts.signal?.aborted) return { id, cancelled: true };
    const payload = {
      id,
      fetchedAt: Date.now(),
      fetch: {
        ok: true,
        at: Date.now(),
        ms: out.ms || null,
        count: out.partials.length,
        detail: (out.notes && out.notes.detail) || '',
        url: (out.notes && out.notes.url) || (urls ? urls[0] : '')
      },
      items: out.partials,
      preview: out.preview || '',
      meta: { ...((prev && prev.meta) || {}), ...(out.meta || {}) }
    };
    await store.saveSourceData(id, payload);
    return { id, ok: true, count: out.partials.length, detail: payload.fetch.detail };
  } catch (err) {
    if (opts.signal?.aborted) return { id, cancelled: true };
    const payload = {
      ...(prev || {}),
      id,
      fetch: {
        ...((prev && prev.fetch) || {}),
        ok: false,
        error: String((err && err.message) || err),
        at: (prev && prev.fetch && prev.fetch.at) || 0,
        failedAt: Date.now(),
        tried: (err && err.tried) || []
      }
    };
    await store.saveSourceData(id, payload);
    return { id, ok: false, error: payload.fetch.error, keptItems: (prev && prev.items || []).length };
  }
}

export async function refreshAll(opts = {}) {
  const settings = opts.settings || (await store.getSettings());
  const ids = (opts.sources && opts.sources.length ? opts.sources : SOURCES.map(s => s.id))
    .filter(id => settings.enabled[id] !== false);
  const results = [];
  for (const id of ids) {
    if (opts.signal && opts.signal.aborted) break;
    const r = await refreshSource(id, { ...opts, settings });
    results.push(r);
    if (opts.onEvent) opts.onEvent(r);
  }
  if (!opts.signal?.aborted) await store.saveMeta({ lastRefreshAt: Date.now() });
  return results;
}

export async function loadMerged(opts = {}) {
  const settings = opts.settings || (await store.getSettings());
  const data = await store.getAllSourceData();
  const models = scoreAll(mergeAll(data), settings, opts.now || Date.now());
  return { models, data, settings };
}

export async function pickNewModels(models, opts = {}) {
  const meta = await store.getMeta();
  const known = new Set(meta.knownKeys || []);
  const settings = opts.settings || (await store.getSettings());
  const notify = settings.notify || {};
  const isNewToUs = (m) => !known.has(m.key);
  const all = models.filter(isNewToUs);
  const minHot = notify.minHotness === undefined ? 55 : notify.minHotness;
  const kw = String(notify.includeKeywords || '').split(/[,，\s]+/).filter(Boolean);
  const alertable = all.filter(m => {
    if (m.hotness && m.hotness.score < minHot) return false;
    if (notify.onlyOpenWeights && m.openWeights !== true) return false;
    if (Array.isArray(notify.vendors) && notify.vendors.length && !notify.vendors.includes(m.vendor)) return false;
    if (kw.length && !kw.some(k => (m.name || '').toLowerCase().includes(k.toLowerCase()))) return false;
    return true;
  });
  return { all, alertable, known, isFirstRun: known.size === 0 };
}

export async function commitSeen(models) {
  const meta = await store.getMeta();
  const known = new Set(meta.knownKeys || []);
  for (const m of models) known.add(m.key);
  const knownKeys = [...known].slice(-8000);
  await store.saveMeta({ knownKeys, lastRefreshAt: Date.now() });
  return knownKeys.length;
}

export async function autoRefresh(log) {
  return await refreshAll({ log });
}
