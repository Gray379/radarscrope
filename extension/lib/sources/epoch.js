import { inferVendor, stem } from '../schema.js';
import { fetchText, pickUrls } from '../http.js';
import { csvObjects, toMs, num } from '../util.js';

const FILES = {
  notable: 'https://epoch.ai/data/notable_ai_models.csv',
  large: 'https://epoch.ai/data/large_scale_ai_models.csv',
  all: 'https://epoch.ai/data/all_ai_models.csv'
};

function parseParams(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  const direct = Number(s.replace(/[,_\s]/g, ''));
  if (Number.isFinite(direct) && direct > 1e5) return direct;
  const m = s.match(/([\d.]+)\s*([TtBbMmKk])/);
  if (!m) return Number.isFinite(direct) && direct > 0 ? direct : null;
  const mult = { t: 1e12, b: 1e9, m: 1e6, k: 1e3 }[m[2].toLowerCase()] || 1;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n * mult : null;
}

function openWeightsFrom(acc) {
  const s = String(acc || '').toLowerCase();
  if (!s) return null;
  if (s.startsWith('open weights')) return true;
  return false;
}

export default {
  id: 'epoch',
  label: 'Epoch AI 模型库',
  homepage: 'https://epoch.ai/data/ai-models',
  ttlMinutes: 4320,
  enabledByDefault: true,
  async run({ settings, urls }) {
    const key = settings && settings.epochFile && FILES[settings.epochFile] ? settings.epochFile : 'notable';
    const target = pickUrls(urls, [FILES[key]])[0];
    const res = await fetchText(target, { timeoutMs: 45000, maxBytes: 30 * 1024 * 1024 });
    const rows = csvObjects(res.text);
    const byModel = new Map();
    for (const r of rows) {
      const name = String(r['Model'] || '').trim();
      if (!name) continue;
      const domain = String(r['Domain'] || '').trim();
      const isLanguage = /language|multimodal|text/i.test(domain);
      const k = stem(name);
      if (!k) continue;
      const cur = byModel.get(k) || {
        name,
        org: String(r['Organization'] || '').trim() || null,
        date: null,
        params: null,
        openWeights: null,
        domain: domain || null,
        country: String(r['Country (of organization)'] || '').trim() || null,
        link: String(r['Link'] || '').trim() || null,
        isLanguage: false
      };
      const d = toMs(r['Publication date']);
      if (d && (!cur.date || d < cur.date)) cur.date = d;
      const p = parseParams(r['Parameters']);
      if (p && (!cur.params || p > cur.params)) cur.params = p;
      const acc = openWeightsFrom(r['Model accessibility']);
      if (acc !== null) cur.openWeights = acc;
      if (String(cur.name).length < name.length) cur.name = name;
      if (isLanguage) cur.isLanguage = true;
      if (isLanguage && domain) cur.domain = domain;
      if (!cur.org) cur.org = String(r['Organization'] || '').trim() || null;
      byModel.set(k, cur);
    }
    const partials = [];
    for (const [k, v] of byModel.entries()) {
      partials.push({
        source: 'epoch',
        sid: v.name,
        id: v.name,
        stem: k,
        name: v.name,
        vendor: inferVendor({ id: v.name, provider: v.org }),
        releasedAt: v.date,
        releaseKind: 'publication',
        openWeights: v.openWeights,
        meta: {
          org: v.org,
          params: v.params,
          country: v.country,
          link: v.link,
          domain: v.domain,
          isLanguage: v.isLanguage
        }
      });
    }
    return {
      partials,
      notes: { detail: '文件 ' + key + '_ai_models.csv，' + rows.length + ' 行 → ' + partials.length + ' 个模型', url: target },
      preview: res.text.slice(0, 1000)
    };
  }
};
