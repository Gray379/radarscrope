import { inferVendor, isKnownVendor, stem, isFreeVariant } from '../schema.js';
import { fetchFirst, pickUrls } from '../http.js';
import { num, pos, toMs, uniq, truncate } from '../util.js';
import { KEEP_PROVIDERS, HOST_PROVIDERS } from '../provider_lists.js';

const URLS = ['https://models.dev/api.json'];

export default {
  id: 'modelsdev',
  label: 'models.dev',
  homepage: 'https://models.dev',
  ttlMinutes: 1440,
  enabledByDefault: true,
  async run({ urls }) {
    const res = await fetchFirst(pickUrls(urls, URLS), { timeoutMs: 45000 }, t => JSON.parse(t));
    const data = res.data || {};
    const providers = Object.values(data);
    const candidates = [];
    let scanned = 0;
    let skipped = 0;
    for (const provider of providers) {
      if (!provider || typeof provider !== 'object' || !provider.models) continue;
      const pid = String(provider.id || '');
      for (const m of Object.values(provider.models)) {
        if (!m || typeof m !== 'object' || !m.id) continue;
        scanned++;
        const rawId = String(m.id);
        const ns = rawId.includes('/');
        const prefix = ns ? rawId.split('/')[0].toLowerCase() : null;
        const keep = KEEP_PROVIDERS.has(pid) || (prefix && (KEEP_PROVIDERS.has(prefix) || HOST_PROVIDERS.has(prefix)));
        if (!keep) { skipped++; continue; }
        const vendor = inferVendor({ id: rawId, provider: pid, author: prefix || pid });
        const cost = m.cost || {};
        const limit = m.limit || {};
        const prompt = pos(cost.input);
        const completion = pos(cost.output);
        candidates.push({
          source: 'modelsdev',
          sid: pid + '/' + rawId,
          id: rawId,
          stem: stem(rawId),
          name: m.name || rawId,
          vendor,
          releasedAt: toMs(m.release_date),
          releaseKind: 'published',
          context: num(limit.context),
          maxOutput: num(limit.output),
          modalities: {
            input: Array.isArray(m.modalities && m.modalities.input) ? m.modalities.input.slice(0, 6) : [],
            output: Array.isArray(m.modalities && m.modalities.output) ? m.modalities.output.slice(0, 6) : []
          },
          reasoning: typeof m.reasoning === 'boolean' ? m.reasoning : null,
          openWeights: typeof m.open_weights === 'boolean' ? m.open_weights : null,
          price: {
            prompt,
            completion,
            cacheRead: pos(cost.cache_read),
            cacheWrite: pos(cost.cache_write),
            free: isFreeVariant(rawId, prompt)
          },
          meta: {
            provider: provider.name || pid,
            providerId: pid,
            family: m.family || null,
            knowledge: m.knowledge || null,
            attachment: m.attachment === true,
            toolCall: m.tool_call === true,
            description: truncate(m.description, 400)
          },
          priority: pid === vendor ? 3 : HOST_PROVIDERS.has(pid) ? 1 : 2
        });
      }
    }
    const byStem = new Map();
    for (const c of candidates) {
      const list = byStem.get(c.stem) || [];
      list.push(c);
      byStem.set(c.stem, list);
    }
    const partials = [];
    for (const list of byStem.values()) {
      list.sort((a, b) => b.priority - a.priority || (a.price.prompt === null ? 1 : 0) - (b.price.prompt === null ? 1 : 0));
      const best = list[0];
      const others = uniq(list.slice(1).map(x => x.meta.provider));
      if (others.length) best.meta.alsoOn = others.slice(0, 8);
      delete best.priority;
      partials.push(best);
    }
    return {
      partials,
      notes: {
        detail: '扫描 ' + scanned + ' 条，保留 ' + partials.length + ' 条（过滤 ' + skipped + ' 条第三方转售）',
        url: res.url
      },
      preview: res.text.slice(0, 1200)
    };
  }
};
