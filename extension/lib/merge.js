import { stem, normVendor } from './schema.js';
import { uniq } from './util.js';

export const PICK_ORDER = {
  name: ['openrouter', 'modelsdev', 'artificialanalysis', 'huggingface', 'livebench', 'epoch'],
  releasedAt: ['modelsdev', 'epoch', 'artificialanalysis', 'openrouter', 'huggingface'],
  context: ['openrouter', 'modelsdev', 'artificialanalysis'],
  maxOutput: ['openrouter', 'modelsdev', 'artificialanalysis'],
  vendor: ['openrouter', 'modelsdev', 'artificialanalysis', 'huggingface', 'epoch', 'livebench'],
  openWeights: ['huggingface', 'modelsdev', 'epoch', 'artificialanalysis'],
  price: ['modelsdev', 'openrouter', 'artificialanalysis']
};

const QUALITY_FIELDS = ['aaIndex', 'aaRank', 'aaCoding', 'aaMath', 'lbAvg', 'lbRank', 'lbCats', 'arenaElo', 'arenaRank', 'arenaVotes', 'arenaLower', 'arenaUpper', 'arenaBoards'];
const POP_FIELDS = ['hfTrending', 'hfLikes', 'hfDownloads', 'orTokens', 'orRequests', 'orRank', 'orShare', 'orVariants'];

function firstBy(items, order, get) {
  for (const s of order) {
    const it = items.find(x => x.source === s);
    if (!it) continue;
    const v = get(it);
    if (v !== undefined && v !== null) return { value: v, source: s, item: it };
  }
  for (const it of items) {
    const v = get(it);
    if (v !== undefined && v !== null) return { value: v, source: it.source, item: it };
  }
  return { value: null, source: null, item: null };
}

function mergeFields(items, fields, path) {
  const out = {};
  const prov = {};
  for (const f of fields) {
    const pick = firstBy(items, [], (it) => {
      const sec = it[path];
      if (!sec || typeof sec !== 'object') return null;
      const v = sec[f];
      return v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? null : v;
    });
    if (pick.value !== null) { out[f] = pick.value; prov[f] = pick.source; }
  }
  return { out, prov };
}

function mergeMeta(items) {
  const out = {};
  const prov = {};
  const keys = new Set();
  for (const it of items) for (const k of Object.keys(it.meta || {})) keys.add(k);
  for (const k of keys) {
    if (k === 'description') {
      const best = items.map(it => ({ s: it.source, d: String((it.meta && it.meta.description) || '') })).sort((a, b) => b.d.length - a.d.length)[0];
      if (best && best.d) { out.description = best.d; prov.description = best.s; }
      continue;
    }
    const pick = firstBy(items, [], it => {
      const v = it.meta ? it.meta[k] : null;
      if (v === undefined || v === null) return null;
      if (Array.isArray(v) && !v.length) return null;
      if (v === '' || v === false) return null;
      return v;
    });
    if (pick.value !== null) { out[k] = pick.value; prov[k] = pick.source; }
  }
  for (const it of items) {
    if (Array.isArray(it.meta && it.meta.alsoKnownAs)) out.alsoKnownAs = uniq([...(out.alsoKnownAs || []), ...it.meta.alsoKnownAs]);
  }
  return { out, prov };
}

function priceConflicts(priceItems) {
  const conflicts = {};
  const usable = priceItems.filter(p => p.item.price && (p.item.price.prompt !== null || p.item.price.completion !== null));
  for (const field of ['prompt', 'completion', 'cacheRead']) {
    const vals = usable.map(p => ({ source: p.item.source, v: p.item.price[field] })).filter(x => typeof x.v === 'number' && x.v > 0);
    if (vals.length < 2) continue;
    const max = Math.max(...vals.map(x => x.v));
    const min = Math.min(...vals.map(x => x.v));
    if ((max - min) / max > 0.3) {
      const obj = {};
      for (const x of vals.slice(0, 3)) obj[x.source] = x.v;
      conflicts[field] = obj;
    }
  }
  return conflicts;
}

export function splitByVendor(items) {
  const known = new Map();
  const unknown = [];
  for (const it of items) {
    const v = it.vendor ? normVendor(it.vendor) || String(it.vendor).toLowerCase() : null;
    if (!v) { unknown.push(it); continue; }
    if (!known.has(v)) known.set(v, []);
    known.get(v).push(it);
  }
  const clusters = [...known.entries()].map(([vendor, list]) => ({ vendor, items: list }));
  if (!clusters.length) clusters.push({ vendor: null, items: [] });
  clusters.sort((a, b) => b.items.length - a.items.length);
  for (const it of unknown) clusters[0].items.push(it);
  return clusters;
}

export function buildModel(key, items) {
  const sources = uniq(items.map(i => i.source));
  const vendorPick = firstBy(items, PICK_ORDER.vendor, i => (i.vendor ? normVendor(i.vendor) || String(i.vendor).toLowerCase() : null));
  const namePick = firstBy(items, PICK_ORDER.name, i => i.name || null);
  const relPick = firstBy(items, PICK_ORDER.releasedAt, i => i.releasedAt || null);
  const ctxPick = firstBy(items, PICK_ORDER.context, i => i.context || null);
  const maxPick = firstBy(items, PICK_ORDER.maxOutput, i => i.maxOutput || null);
  const owPick = firstBy(items, PICK_ORDER.openWeights, i => (typeof i.openWeights === 'boolean' ? i.openWeights : null));
  const reasoningPick = firstBy(items, [], i => (typeof i.reasoning === 'boolean' ? i.reasoning : null));

  const pricePicks = items.filter(i => i.source).map(it => ({ item: it, source: it.source }));
  const pricePick = firstBy(items, PICK_ORDER.price, i => (i.price && (i.price.prompt !== null || i.price.completion !== null) ? i.price : null));
  const price = { prompt: null, completion: null, cacheRead: null, cacheWrite: null, blended: null, free: false, source: pricePick.source };
  if (pricePick.value) {
    price.prompt = pricePick.value.prompt === undefined ? null : pricePick.value.prompt;
    price.completion = pricePick.value.completion === undefined ? null : pricePick.value.completion;
    price.cacheRead = pricePick.value.cacheRead === undefined ? null : pricePick.value.cacheRead;
    price.cacheWrite = pricePick.value.cacheWrite === undefined ? null : pricePick.value.cacheWrite;
    price.free = Boolean(pricePick.value.free) || (price.prompt === 0 && price.completion === 0);
  }
  if (price.prompt !== null && price.completion !== null) price.blended = Math.round(((3 * price.prompt + price.completion) / 4) * 1000) / 1000;
  else price.blended = price.prompt !== null ? price.prompt : price.completion;

  const quality = mergeFields(items, QUALITY_FIELDS, 'quality');
  const popularity = mergeFields(items, POP_FIELDS, 'popularity');
  const meta = mergeMeta(items);

  const modIn = uniq(items.flatMap(i => (i.modalities && i.modalities.input) || []));
  const modOut = uniq(items.flatMap(i => (i.modalities && i.modalities.output) || []));

  const seen = items.map(i => (i.releaseKind === 'first-seen' || i.releaseKind === 'repo-created') && i.releasedAt ? i.releasedAt : null).filter(Boolean);
  const firstSeen = seen.length ? Math.min(...seen) : null;

  const links = [];
  for (const it of items) {
    const url = it.meta && it.meta.pageUrl;
    if (url) links.push({ source: it.source, url });
  }
  const knownVendors = uniq(items.map(i => (i.vendor ? normVendor(i.vendor) || String(i.vendor).toLowerCase() : null)).filter(Boolean));

  let confidence = 'single';
  if (sources.length >= 2) confidence = knownVendors.length <= 1 ? 'verified' : 'probable';

  const model = {
    key,
    id: (items.find(i => i.source === 'openrouter') || items[0]).id || key,
    name: namePick.value || key,
    vendor: vendorPick.value || null,
    releasedAt: relPick.value,
    releaseSource: relPick.source,
    firstSeen,
    openWeights: owPick.value,
    reasoning: reasoningPick.value,
    context: ctxPick.value,
    maxOutput: maxPick.value,
    modalities: { input: modIn, output: modOut },
    price,
    priceConflicts: priceConflicts(pricePicks),
    quality: quality.out,
    qualitySource: quality.prov,
    popularity: popularity.out,
    meta: meta.out,
    metaSource: meta.prov,
    links,
    sources,
    ids: uniq(items.map(i => i.sid).filter(Boolean)),
    confidence,
    hotness: null,
    valueScore: null
  };
  return model;
}

export function mergeAll(sourceData) {
  const groups = new Map();
  for (const [sourceId, payload] of Object.entries(sourceData || {})) {
    if (!payload || !Array.isArray(payload.items)) continue;
    for (const item of payload.items) {
      if (!item) continue;
      const key = item.stem || stem(item.id || item.name || '');
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...item, source: item.source || sourceId });
    }
  }
  const models = [];
  for (const [key, items] of groups.entries()) {
    for (const cluster of splitByVendor(items)) {
      if (!cluster.items.length) continue;
      models.push(buildModel(key, cluster.items));
    }
  }
  return models;
}
