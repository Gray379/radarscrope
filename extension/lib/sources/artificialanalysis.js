import { inferVendor, stem } from '../schema.js';
import { fetchJson, pickUrls } from '../http.js';
import { num, pos, toMs } from '../util.js';

const URL = 'https://artificialanalysis.ai/api/v2/data/llms/models';

function pickIndex(evals) {
  if (!evals || typeof evals !== 'object') return null;
  const keys = Object.keys(evals);
  const exact = keys.find(k => /artificial_analysis_intelligence_index/i.test(k));
  if (exact && num(evals[exact]) !== null) return num(evals[exact]);
  const any = keys.find(k => /intelligence.*index/i.test(k));
  if (any) return num(evals[any]);
  return null;
}

export default {
  id: 'artificialanalysis',
  label: 'Artificial Analysis（需 API Key）',
  homepage: 'https://artificialanalysis.ai',
  ttlMinutes: 1440,
  enabledByDefault: false,
  async run({ settings, urls }) {
    const key = String((settings && settings.aaApiKey) || '').trim();
    if (!key) throw new Error('未填写 API Key（在设置里填入后即可启用）');
    const res = await fetchJson(pickUrls(urls, [URL])[0], { timeoutMs: 25000, headers: { 'x-api-key': key, accept: 'application/json' } });
    const body = res.data || {};
    const list = Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
    const partials = [];
    for (const m of list) {
      if (!m) continue;
      const name = m.name || m.slug || m.id;
      if (!name) continue;
      const creator = m.model_creator || {};
      const pricing = m.pricing || {};
      const evals = m.evaluations || {};
      const prompt = pos(pricing.price_1m_input_tokens);
      const completion = pos(pricing.price_1m_output_tokens);
      const partial = {
        source: 'artificialanalysis',
        sid: String(m.id || m.slug || name),
        id: String(m.slug || m.id || name),
        stem: stem(m.slug || m.id || name),
        name: String(name),
        vendor: inferVendor({ id: String(m.slug || m.id || name), provider: creator.id, author: creator.name }),
        releasedAt: toMs(m.release_date),
        releaseKind: 'published',
        price: { prompt, completion, cacheRead: pos(pricing.price_1m_input_tokens_cache_hit), free: prompt === 0 },
        quality: {
          aaIndex: pickIndex(evals),
          aaCoding: num(evals.artificial_analysis_coding_index),
          aaMath: num(evals.artificial_analysis_math_index)
        },
        meta: {
          creator: creator.name || creator.id || null,
          outputSpeed: num(m.median_output_tokens_per_second),
          latency: num(m.median_time_to_first_token_seconds),
          pageUrl: 'https://artificialanalysis.ai/models/' + (m.slug || m.id || ''),
          blended3to1: pos(pricing.price_1m_blended_3_to_1)
        }
      };
      partials.push(partial);
    }
    const scored = partials.filter(p => p.quality.aaIndex !== null).sort((a, b) => b.quality.aaIndex - a.quality.aaIndex);
    scored.forEach((p, i) => { p.quality.aaRank = i + 1; });
    return {
      partials,
      notes: { detail: '共 ' + partials.length + ' 个模型，其中 ' + scored.length + ' 个含综合智能指数' },
      preview: res.text.slice(0, 1000)
    };
  }
};
