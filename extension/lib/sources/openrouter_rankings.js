import { inferVendor, stem, stripVariant } from '../schema.js';
import { fetchFirst, pickUrls } from '../http.js';
import { num } from '../util.js';

const URLS = [
  'https://openrouter.ai/api/frontend/v1/rankings/models?view=week',
  'https://openrouter.ai/api/frontend/v1/rankings/models?view=day'
];

function rowsOf(data) {
  if (!data) return [];
  const d = data.data !== undefined ? data.data : data;
  if (Array.isArray(d)) return d;
  if (d && typeof d === 'object') {
    if (Array.isArray(d.week)) return d.week;
    if (Array.isArray(d.day)) return d.day;
    return Object.values(d).filter(x => x && typeof x === 'object');
  }
  return [];
}

export default {
  id: 'orank',
  label: 'OpenRouter 用量榜',
  homepage: 'https://openrouter.ai/rankings',
  ttlMinutes: 720,
  enabledByDefault: true,
  async run({ urls }) {
    const res = await fetchFirst(pickUrls(urls, URLS), { timeoutMs: 25000 }, t => JSON.parse(t));
    const rows = rowsOf(res.data);
    const agg = new Map();
    let maxDate = null;
    for (const r of rows) {
      if (!r) continue;
      const slug = r.model_permaslug || r.model || r.permaslug;
      if (!slug) continue;
      const tokens = num(r.total_prompt_tokens) !== null || num(r.total_completion_tokens) !== null
        ? (num(r.total_prompt_tokens) || 0) + (num(r.total_completion_tokens) || 0)
        : (num(r.total_tokens) || 0);
      const requests = num(r.count) || num(r.total_requests) || 0;
      const key = stem(slug);
      if (!key) continue;
      const cur = agg.get(key) || { id: stripVariant(String(slug)), stem: key, tokens: 0, requests: 0, variants: new Set(), dates: [] };
      cur.tokens += tokens;
      cur.requests += requests;
      if (r.variant) cur.variants.add(String(r.variant));
      if (r.date) cur.dates.push(String(r.date));
      if (r.date && (!maxDate || String(r.date) > maxDate)) maxDate = String(r.date);
      agg.set(key, cur);
    }
    const list = [...agg.values()].sort((a, b) => b.tokens - a.tokens);
    const total = list.reduce((s, x) => s + x.tokens, 0) || 1;
    const partials = list.map((x, i) => ({
      source: 'orank',
      sid: x.id,
      id: x.id,
      stem: x.stem,
      name: x.id.split('/').pop(),
      vendor: inferVendor({ id: x.id, provider: x.id.split('/')[0] }),
      popularity: {
        orTokens: x.tokens,
        orRequests: x.requests,
        orRank: i + 1,
        orShare: x.tokens / total,
        orVariants: [...x.variants].slice(0, 4)
      },
      meta: { rankDate: maxDate }
    }));
    return {
      partials,
      notes: { detail: '周榜 ' + rows.length + ' 条记录 → ' + partials.length + ' 个模型，最新日期 ' + (maxDate || '未知'), url: res.url },
      preview: res.text.slice(0, 1200)
    };
  }
};
