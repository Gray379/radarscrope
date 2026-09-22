import { inferVendor, stem, HF_CHAT_TAGS, isKnownVendor } from '../schema.js';
import { fetchFirst, pickUrls } from '../http.js';
import { num, toMs } from '../util.js';

const HOSTS = ['https://hf-mirror.com', 'https://huggingface.co'];
const MIN_LIKES = 5;
const MIN_TRENDING = 25;
const MIN_DOWNLOADS = 3000;
const QUERIES = [
  { key: 'trending', path: '/api/models?sort=trendingScore&direction=-1&limit=100' },
  { key: 'new', path: '/api/models?sort=createdAt&direction=-1&limit=100' }
];

function isChatModel(m) {
  if (HF_CHAT_TAGS.has(String(m.pipeline_tag || ''))) return true;
  const tags = Array.isArray(m.tags) ? m.tags : [];
  return tags.some(t => HF_CHAT_TAGS.has(t));
}

function licenseOf(m) {
  const tags = Array.isArray(m.tags) ? m.tags : [];
  const lic = tags.find(t => typeof t === 'string' && t.startsWith('license:'));
  return lic ? lic.slice(8) : null;
}

export default {
  id: 'huggingface',
  label: 'HuggingFace 开源模型',
  homepage: 'https://huggingface.co/models',
  ttlMinutes: 360,
  enabledByDefault: true,
  async run({ urls }) {
    const hosts = pickUrls(urls, HOSTS);
    const collected = new Map();
    const errors = [];
    let url = '';
    let raw = '';
    for (const q of QUERIES) {
      const candidates = hosts.map(h => (h.includes('/api/models')
        ? h.replace(/sort=[a-zA-Z]+/, 'sort=' + (q.key === 'trending' ? 'trendingScore' : 'createdAt'))
        : h + q.path));
      try {
        const res = await fetchFirst(candidates, { timeoutMs: 25000 }, t => JSON.parse(t));
        if (!url) { url = res.url; raw = res.text; }
        const items = Array.isArray(res.data) ? res.data : [];
        for (const m of items) {
          if (!m || !m.id || m.private) continue;
          if (!isChatModel(m)) continue;
          const key = stem(m.id);
          if (!key) continue;
          const author = String(m.id).split('/')[0];
          const vendor = inferVendor({ id: m.id, author });
          const likes = num(m.likes) || 0;
          const trending = num(m.trendingScore) || 0;
          const downloads = num(m.downloads) || num(m.downloadsAllTime) || 0;
          const createdAt = toMs(m.createdAt) || toMs(m.lastModified);
          const official = isKnownVendor(author) || author.startsWith('Qwen') || author.startsWith('deepseek');
          if (!official && likes < MIN_LIKES && trending < MIN_TRENDING && downloads < MIN_DOWNLOADS) continue;
          const cur = collected.get(key);
          if (!cur) {
            collected.set(key, {
              source: 'huggingface',
              sid: m.id,
              id: m.id,
              stem: key,
              name: String(m.id).split('/').pop(),
              vendor,
              releasedAt: createdAt,
              releaseKind: 'repo-created',
              openWeights: true,
              modalities: { input: ['text'], output: ['text'] },
              popularity: { hfTrending: trending, hfLikes: likes, hfDownloads: downloads },
              meta: {
                hfRepo: m.id,
                license: licenseOf(m),
                pipeline: m.pipeline_tag || null,
                author,
                pageUrl: 'https://huggingface.co/' + m.id,
                seenIn: q.key
              },
              score: trending * 2 + likes
            });
          } else {
            const p = cur.popularity;
            p.hfTrending = Math.max(p.hfTrending || 0, trending);
            p.hfLikes = Math.max(p.hfLikes || 0, likes);
            p.hfDownloads = Math.max(p.hfDownloads || 0, downloads);
            if (cur.score < trending * 2 + likes) {
              cur.score = trending * 2 + likes;
              cur.sid = m.id;
              cur.id = m.id;
              cur.name = String(m.id).split('/').pop();
              cur.vendor = vendor;
              cur.meta.hfRepo = m.id;
              cur.meta.license = licenseOf(m) || cur.meta.license;
              cur.meta.pageUrl = 'https://huggingface.co/' + m.id;
            }
            if (!cur.releasedAt || (createdAt && createdAt < cur.releasedAt)) cur.releasedAt = createdAt;
          }
        }
      } catch (err) {
        errors.push(q.key + ': ' + err.message);
      }
    }
    const partials = [...collected.values()];
    for (const p of partials) delete p.score;
    if (!partials.length && errors.length) throw new Error(errors.join(' ; '));
    return {
      partials,
      notes: {
        detail: '开源对话模型 ' + partials.length + ' 个（已按仓库名去重，量化/微调副本自动归并）' + (errors.length ? '｜部分查询失败: ' + errors.join(' ; ') : ''),
        url
      },
      preview: raw.slice(0, 1200)
    };
  }
};
