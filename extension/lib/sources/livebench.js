import { inferVendor, stem } from '../schema.js';
import { fetchText, fetchJson, HttpError, pickUrls } from '../http.js';
import { csvObjects, mean } from '../util.js';

const ORIGIN = 'https://livebench.ai/';
const SEED_DATES = ['2025-05-30', '2025-11-25', '2026-06-25'];
const MAX_PROBES = 6;
const BUNDLE_RE = /src="[./]*static\/js\/(main\.[a-z0-9]+\.js)"/i;
const DATE_RE = /"?(20\d{2}-\d{2}-\d{2})"?/g;

function dateList(text) {
  const iso = [...new Set((text.match(/20\d{2}-\d{2}-\d{2}/g) || []))];
  const arrays = text.match(/\[(?:\s*"20\d{2}-\d{2}-\d{2}"\s*,?)+\]/g) || [];
  const tails = arrays.map(a => (a.match(/20\d{2}-\d{2}-\d{2}/g) || []).slice(-1)[0]).filter(Boolean);
  const ordered = [...new Set([...tails, ...iso.sort().reverse(), ...SEED_DATES])];
  return ordered.slice(0, MAX_PROBES * 3);
}

export default {
  id: 'livebench',
  label: 'LiveBench 客观评测',
  homepage: 'https://livebench.ai',
  ttlMinutes: 4320,
  enabledByDefault: true,
  async run({ prev, log, urls }) {
    const ORIGIN_ = pickUrls(urls, [ORIGIN])[0];
    const cachedDate = prev && prev.meta && prev.meta.tableDate;
    const cachedAt = (prev && prev.fetch ? prev.fetch.at : 0) || 0;
    const fresh = cachedDate && Date.now() - cachedAt < 6 * 86400000;
    let candidates = fresh ? [cachedDate] : [];
    const notes = [];
    let raw = '';
    let table = null;
    let usedDate = null;

    if (!fresh) {
      try {
        const index = await fetchText(ORIGIN_, { timeoutMs: 15000, maxBytes: 300000 });
        const m = index.text.match(BUNDLE_RE);
        raw = index.text.slice(0, 600);
        if (m) {
          const bundle = await fetchText(ORIGIN_ + 'static/js/' + m[1], { timeoutMs: 20000, maxBytes: 3000000 });
          candidates = [...new Set([...candidates, ...dateList(bundle.text)])];
          notes.push('bundle ' + m[1]);
        } else {
          notes.push('未找到 bundle，仅用种子日期');
        }
      } catch (err) {
        notes.push('索引页失败: ' + err.message);
      }
      candidates = [...new Set([...candidates, ...SEED_DATES])].slice(0, MAX_PROBES + SEED_DATES.length);
    }

    const tried = [];
    for (const d of candidates) {
      const und = d.replace(/-/g, '_');
      const url = ORIGIN_ + 'table_' + und + '.csv?v=' + Math.floor(Date.now() / 3600000);
      try {
        const res = await fetchText(url, { timeoutMs: 15000, maxBytes: 500000 });
        if (!/\n/.test(res.text) || /^</.test(res.text.trim())) throw new HttpError('非 CSV 内容', 200, url);
        table = res.text;
        usedDate = d;
        raw = res.text.slice(0, 1000);
        break;
      } catch (err) {
        tried.push(d + '(' + err.message + ')');
      }
    }
    if (!table) throw new Error('未找到可用的评测表，已尝试: ' + tried.join(', '));

    let categories = null;
    try {
      const cj = await fetchJson(ORIGIN_ + 'categories_' + usedDate.replace(/-/g, '_') + '.json', { timeoutMs: 12000, maxBytes: 200000 });
      categories = cj.data;
    } catch (err) {
      notes.push('分类表缺失，使用等权平均');
    }

    const objs = csvObjects(table);
    if (!objs.length) throw new Error('评测表为空');
    const taskCols = Object.keys(objs[0]).filter(k => k !== 'model');
    const catOf = {};
    if (categories) {
      for (const [cat, tasks] of Object.entries(categories)) {
        for (const t of tasks) catOf[t] = cat;
      }
    }
    const partials = [];
    for (const o of objs) {
      const name = String(o.model || '').trim();
      if (!name || name === 'model') continue;
      const scores = {};
      for (const col of taskCols) {
        const v = Number(o[col]);
        if (Number.isFinite(v) && o[col] !== '') scores[col] = v;
      }
      if (!Object.keys(scores).length) continue;
      const catGroups = {};
      for (const [k, v] of Object.entries(scores)) {
        const cat = catOf[k] || 'Other';
        (catGroups[cat] = catGroups[cat] || []).push(v);
      }
      const lbCats = {};
      for (const [cat, xs] of Object.entries(catGroups)) lbCats[cat] = Number(mean(xs).toFixed(1));
      const lbAvg = Number(mean(Object.values(lbCats)).toFixed(1));
      partials.push({
        source: 'livebench',
        sid: name,
        id: name,
        stem: stem(name),
        name,
        vendor: inferVendor({ id: name }),
        quality: { lbAvg, lbCats },
        meta: { tasks: Object.keys(scores).length, tableDate: usedDate }
      });
    }
    partials.sort((a, b) => b.quality.lbAvg - a.quality.lbAvg);
    partials.forEach((p, i) => { p.quality.lbRank = i + 1; });
    return {
      partials,
      notes: { detail: '评测表 ' + usedDate + '，共 ' + partials.length + ' 个模型' + (notes.length ? '｜' + notes.join('｜') : ''), tableDate: usedDate },
      preview: raw,
      meta: { tableDate: usedDate }
    };
  }
};
