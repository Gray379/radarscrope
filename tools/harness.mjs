const mem = new Map();
globalThis.chrome = {
  storage: {
    local: {
      async get(keys) {
        const out = {};
        if (keys === null || keys === undefined) { for (const [k, v] of mem) out[k] = v; return out; }
        for (const k of Array.isArray(keys) ? keys : [keys]) if (mem.has(k)) out[k] = mem.get(k);
        return out;
      },
      async set(obj) { for (const [k, v] of Object.entries(obj)) mem.set(k, v); },
      async remove(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) mem.delete(k); }
    }
  }
};

const { refreshAll, loadMerged, pickNewModels } = await import('../extension/lib/pipeline.js');
const store = await import('../extension/lib/store.js');
const { scoreAll } = await import('../extension/lib/scoring.js');
const { vendorDisplay } = await import('../extension/lib/schema.js');

const only = process.argv[2];
const settings = await store.getSettings();
if (only) for (const k of Object.keys(settings.enabled)) settings.enabled[k] = k === only;
console.log('启用数据源:', Object.entries(settings.enabled).filter(([, v]) => v).map(([k]) => k).join(', '));

const t0 = Date.now();
let lastT = t0;
const results = await refreshAll({
  force: true,
  settings,
  onEvent: (r) => {
    const now = Date.now();
    console.log('  ·', r.id.padEnd(14), (r.ok ? 'OK ' + (r.count ?? '') + ' ' + (r.detail || '') : 'FAIL ' + r.error), '[' + ((now - lastT) / 1000).toFixed(1) + 's]');
    lastT = now;
  }
});
console.log('总耗时', ((Date.now() - t0) / 1000).toFixed(1) + 's');

const { models } = await loadMerged({ settings });
const raw = await store.getAllSourceData();
const bytes = Buffer.byteLength(JSON.stringify(raw));
console.log('本地存储估算:', (bytes / 1024 / 1024).toFixed(2) + 'MB（chrome.storage.local 默认上限 10MB，扩展已申请 unlimitedStorage）');
console.log('合并后模型总数:', models.length);
const multi = models.filter(m => m.sources.length >= 2);
console.log('多源合并:', multi.length, '| 厂商数:', new Set(models.map(m => m.vendor).filter(Boolean)).size);
console.log('有价格:', models.filter(m => m.price.blended !== null).length, '| 有质量分:', models.filter(m => m.qualityScore !== null).length, '| 有热度数据:', models.filter(m => m.hotness.coverage >= 50).length);

const top = [...models].sort((a, b) => b.hotness.score - a.hotness.score).slice(0, 15);
console.log('\n=== 热度 Top15 ===');
for (const m of top) {
  console.log([m.hotness.score, 'cov' + m.hotness.coverage, m.name.slice(0, 28), vendorDisplay(m.vendor), m.price.blended === null ? '-' : '$' + m.price.blended, m.sources.join('+')].join(' | '));
}

const recent = models.filter(m => m.releasedAt && Date.now() - m.releasedAt < 30 * 86400000).sort((a, b) => b.hotness.score - a.hotness.score).slice(0, 12);
console.log('\n=== 30 天内发布 ===');
for (const m of recent) {
  console.log([m.name.slice(0, 30), vendorDisplay(m.vendor), new Date(m.releasedAt).toISOString().slice(0, 10), m.hotness.score, m.sources.join('+')].join(' | '));
}

console.log('\n=== 合并样本 ===');
for (const m of multi.slice(0, 8)) {
  console.log(m.confidence, '|', m.name, '|', m.ids.slice(0, 3).join(' , '), '|', m.sources.join('+'), '| ctx', m.context, '| $' + m.price.prompt + '/' + m.price.completion, '| ow', m.openWeights);
}
const conflicts = models.filter(m => Object.keys(m.priceConflicts).length);
console.log('\n价格冲突样本:', conflicts.length);
conflicts.slice(0, 5).forEach(m => console.log('  ', m.name, JSON.stringify(m.priceConflicts)));
