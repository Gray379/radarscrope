import { inferVendor, stem, stripVariant, variantOf, isFreeVariant } from '../schema.js';
import { fetchFirst, pickUrls } from '../http.js';
import { num, pos, toMs, truncate } from '../util.js';

const URLS = ['https://openrouter.ai/api/v1/models'];

export default {
  id: 'openrouter',
  label: 'OpenRouter 模型库',
  homepage: 'https://openrouter.ai/models',
  ttlMinutes: 360,
  enabledByDefault: true,
  async run({ urls }) {
    const res = await fetchFirst(pickUrls(urls, URLS), { timeoutMs: 30000 }, t => JSON.parse(t));
    const list = Array.isArray(res.data && res.data.data) ? res.data.data : [];
    const byStem = new Map();
    for (const m of list) {
      if (!m || !m.id) continue;
      const rawId = String(m.id);
      const parts = rawId.split('/');
      const vendor = inferVendor({ id: rawId, provider: parts[0] });
      const key = stem(rawId);
      const pricing = m.pricing || {};
      const arch = m.architecture || {};
      const top = m.top_provider || {};
      const prompt = pricing.prompt === undefined ? null : pos(Number(pricing.prompt) * 1e6);
      const completion = pricing.completion === undefined ? null : pos(Number(pricing.completion) * 1e6);
      const cacheRead = pricing.input_cache_read === undefined ? null : pos(Number(pricing.input_cache_read) * 1e6);
      const cacheWrite = pricing.input_cache_write === undefined ? null : pos(Number(pricing.input_cache_write) * 1e6);
      const free = isFreeVariant(rawId, prompt);
      const partial = {
        source: 'openrouter',
        sid: rawId,
        id: stripVariant(rawId),
        stem: key,
        name: m.name || rawId,
        vendor,
        releasedAt: toMs(m.created),
        releaseKind: 'first-seen',
        context: num(m.context_length) || num(top.context_length),
        maxOutput: num(top.max_completion_tokens),
        modalities: {
          input: Array.isArray(arch.input_modalities) ? arch.input_modalities.slice(0, 6) : [],
          output: Array.isArray(arch.output_modalities) ? arch.output_modalities.slice(0, 6) : []
        },
        reasoning: m.reasoning ? true : null,
        openWeights: null,
        price: { prompt: free ? 0 : prompt, completion: free ? 0 : completion, cacheRead, cacheWrite, free },
        meta: {
          description: truncate(m.description, 400),
          huggingFaceId: m.hugging_face_id || null,
          knowledge: m.knowledge_cutoff || null,
          tokenizer: arch.tokenizer || null,
          expiresAt: toMs(m.expiration_date),
          pageUrl: 'https://openrouter.ai/' + rawId,
          variant: variantOf(rawId)
        },
        priority: free ? 1 : 2
      };
      const cur = byStem.get(key);
      if (!cur) {
        byStem.set(key, partial);
      } else {
        if (partial.priority > cur.priority) {
          partial.meta.alsoKnownAs = [cur.sid];
          byStem.set(key, partial);
        } else {
          cur.meta.alsoKnownAs = (cur.meta.alsoKnownAs || []).concat([partial.sid]);
        }
      }
    }
    const partials = [...byStem.values()];
    for (const p of partials) delete p.priority;
    return {
      partials,
      notes: { detail: '共 ' + list.length + ' 个端点，合并为 ' + partials.length + ' 个模型', url: res.url },
      preview: res.text.slice(0, 1200)
    };
  }
};
