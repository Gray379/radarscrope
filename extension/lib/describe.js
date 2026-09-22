import { vendorDisplay } from './schema.js';
import { fmtMoney, fmtTokens, fmtInt, fmtDate, fmtAgo } from './util.js';
import { catLabel } from './labels.js';

// 中文简介生成：不联网的内置规则版本（打底），以及给 AI 用的结构化事实。
// 只有 lib/ai.js 会联网；这个文件是纯函数，方便离线单测。

const MODALITY_NAMES = { text: '文本', image: '图像', audio: '音频', video: '视频', file: '文件', pdf: 'PDF' };

export function modalitySummary(m) {
  const input = (m.modalities && m.modalities.input) || [];
  const has = (x) => input.includes(x);
  if (has('audio') || has('video')) return '多模态';
  if (has('image')) return '视觉';
  return '';
}

export function ioText(m) {
  const input = (m.modalities && m.modalities.input) || [];
  const output = (m.modalities && m.modalities.output) || [];
  const name = (x) => MODALITY_NAMES[x] || x;
  const i = input.length ? input.map(name).join('/') : '未知';
  const o = output.length ? output.map(name).join('/') : '未知';
  return i + ' → ' + o;
}

export function priceText(m) {
  const p = m.price || {};
  if (p.free) return '免费';
  const hasPrompt = p.prompt !== null && p.prompt !== undefined;
  const hasCompletion = p.completion !== null && p.completion !== undefined;
  if (!hasPrompt && !hasCompletion) return null;
  const parts = [];
  if (hasPrompt) parts.push('输入 ' + fmtMoney(p.prompt));
  if (hasCompletion) parts.push('输出 ' + fmtMoney(p.completion));
  return parts.join(' / ') + ' 每百万 token';
}

// 取归一化后相对最强的 Arena 分类维度（只在该维度明显高于自身中位数时才提）
export function strongestCat(m, opts = {}) {
  const boardId = opts.board || 'text';
  const board = (m.quality && m.quality.arenaBoards && m.quality.arenaBoards[boardId]) || null;
  const cats = (board && board.cats) || {};
  const entries = Object.entries(cats).filter(([, v]) => typeof v === 'number' && Number.isFinite(v));
  if (entries.length < 4) return null;
  entries.sort((a, b) => b[1] - a[1]);
  const values = entries.map(x => x[1]);
  const median = values[Math.floor(values.length / 2)];
  const [id, value] = entries[0];
  if (value - median < 20) return null;
  return { id, label: catLabel(id), value, gap: Math.round(value - median) };
}

function positioning(m) {
  const vendor = m.vendor ? vendorDisplay(m.vendor) + ' 的' : '';
  const open = m.openWeights === true ? '开源权重' : m.openWeights === false ? '闭源' : '';
  const modality = modalitySummary(m);
  const reasoning = m.reasoning ? '推理' : '';
  const noun = [modality, reasoning].filter(Boolean).join('') || '文本';
  return vendor + open + noun + '模型';
}

function releaseText(m, now) {
  if (m.releasedAt) return fmtDate(m.releasedAt) + ' 发布（' + fmtAgo(m.releasedAt, now) + '）';
  if (m.firstSeen) return '发布日期未知，数据集' + fmtDate(m.firstSeen) + ' 首次收录';
  return '发布日期未知';
}

function specText(m) {
  const bits = [];
  if (m.context) bits.push('上下文 ' + fmtTokens(m.context));
  if (m.maxOutput) bits.push('最大输出 ' + fmtTokens(m.maxOutput));
  const price = priceText(m);
  const head = bits.join('，');
  if (price === '免费') return (head ? head + '；' : '') + '目前免费开放';
  if (price) return (head ? head + '；' : '') + price;
  return head || null;
}

function qualityText(m) {
  const q = m.quality || {};
  const hasAa = q.aaIndex !== null && q.aaIndex !== undefined;
  const hasElo = q.arenaElo !== null && q.arenaElo !== undefined;
  const bits = [];
  if (hasAa) bits.push('AA 智能指数 ' + q.aaIndex + (q.aaRank ? '（第 ' + q.aaRank + '）' : ''));
  if (hasElo) {
    const b = (q.arenaBoards && q.arenaBoards.text) || null;
    const rank = b && b.rank ? '（第 ' + b.rank + (b.size ? '/' + b.size : '') + ' 名）' : q.arenaRank ? '（第 ' + q.arenaRank + ' 名）' : '';
    bits.push('Arena Elo ' + Math.round(q.arenaElo) + rank);
  }
  // 已经有指数/Elo 时，LiveBench 只在没别的信息可提时才占位置
  if (q.lbAvg !== null && q.lbAvg !== undefined && (!hasAa || !hasElo)) bits.push('LiveBench 均分 ' + q.lbAvg);
  const strong = strongestCat(m);
  if (strong) bits.push((hasAa || hasElo ? '' : 'LMArena 分类中') + strong.label + '维度最强');
  if (!bits.length) return '暂无第三方评测分';
  return bits.join('，');
}

function hotText(m) {
  const p = m.popularity || {};
  const bits = [];
  if (p.orTokens) bits.push('OpenRouter 上周调用 ' + fmtInt(p.orTokens) + ' tokens' + (p.orRank ? '（第 ' + p.orRank + ' 名）' : ''));
  else if (p.hfTrending) bits.push('HuggingFace trending ' + fmtInt(p.hfTrending));
  if (bits.length < 2 && p.hfLikes && p.hfLikes > 500) bits.push('HF likes ' + fmtInt(p.hfLikes));
  if (!bits.length) return '缺少热度信号（未出现在 OpenRouter 用量榜与 HuggingFace 榜单）';
  return bits.join('，');
}

const MAX_LEN = 240;

// 超长时按标点截断，避免把数字/单词切一半
export function clipText(text, max = MAX_LEN) {
  const s = String(text || '');
  if (s.length <= max) return s;
  const head = s.slice(0, max - 1);
  const cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('；'), head.lastIndexOf('，'));
  if (cut >= max * 0.6) return head.slice(0, cut + 1);
  return head + '…';
}

export function builtinDescription(m, opts = {}) {
  const now = opts.now || Date.now();
  const sentences = [
    positioning(m) + '，' + releaseText(m, now),
    specText(m),
    qualityText(m),
    hotText(m)
  ].filter(Boolean);
  return clipText(sentences.join('。') + '。');
}

// 卡片上只显示第一句（必要时按标点截断），完整版在详情里
export function shortOf(text, n = 88) {
  const s = String(text || '');
  if (s.length <= n) return s;
  const head = s.slice(0, n);
  const cut = Math.max(head.lastIndexOf('；'), head.lastIndexOf('，'), head.lastIndexOf('。'));
  if (cut >= n * 0.5) return head.slice(0, cut) + '…';
  return head.slice(0, n - 1) + '…';
}

export function descriptionFor(m, opts = {}) {
  const builtin = builtinDescription(m, opts);
  const aiEntry = (opts.aiDescs && opts.aiDescs[m.key]) || null;
  const source = m.meta && m.meta.description ? String(m.meta.description) : null;
  if (aiEntry && aiEntry.text) {
    return { text: String(aiEntry.text), kind: 'ai', at: aiEntry.at || 0, model: aiEntry.model || '', builtin, source };
  }
  return { text: builtin, kind: 'builtin', at: 0, model: '', builtin, source };
}

// 给 AI 的结构化事实（也让用户能看出 AI 拿到了什么）
export function modelFacts(m, opts = {}) {
  const now = opts.now || Date.now();
  const q = m.quality || {};
  const p = m.popularity || {};
  const facts = [
    ['模型', m.name || m.key],
    ['厂商', m.vendor ? vendorDisplay(m.vendor) : '未知'],
    ['开源权重', m.openWeights === true ? '是' : m.openWeights === false ? '否' : '未知'],
    ['模态', ioText(m)],
    ['发布', m.releasedAt ? fmtDate(m.releasedAt) + '（' + fmtAgo(m.releasedAt, now) + '）' : '未知']
  ];
  if (m.context) facts.push(['上下文', fmtTokens(m.context) + ' tokens']);
  if (m.maxOutput) facts.push(['最大输出', fmtTokens(m.maxOutput) + ' tokens']);
  if (m.reasoning) facts.push(['推理模式', '支持']);
  const price = priceText(m);
  if (price) facts.push(['价格', price]);
  if (q.aaIndex !== null && q.aaIndex !== undefined) facts.push(['AA 智能指数', String(q.aaIndex) + (q.aaRank ? '（第 ' + q.aaRank + '）' : '')]);
  if (q.lbAvg !== null && q.lbAvg !== undefined) facts.push(['LiveBench 均分', String(q.lbAvg)]);
  if (q.arenaElo !== null && q.arenaElo !== undefined) facts.push(['LMArena 文本 Elo', String(Math.round(q.arenaElo)) + (q.arenaRank ? '（第 ' + q.arenaRank + '）' : '')]);
  const strong = strongestCat(m);
  if (strong) facts.push(['相对强项维度', strong.label + '（比自身其它维度高约 ' + strong.gap + ' 分）']);
  if (p.orTokens) facts.push(['OpenRouter 上周调用', fmtInt(p.orTokens) + ' tokens' + (p.orRank ? '（第 ' + p.orRank + ' 名）' : '')]);
  if (p.hfTrending) facts.push(['HuggingFace trending', fmtInt(p.hfTrending)]);
  if (p.hfLikes) facts.push(['HuggingFace likes', fmtInt(p.hfLikes)]);
  if (m.sources && m.sources.length) facts.push(['数据来源', m.sources.join(' + ')]);
  const src = m.meta && m.meta.description;
  if (src) facts.push(['上游英文原文', String(src).replace(/\s+/g, ' ').slice(0, 400)]);
  return facts;
}

export function factsToText(m, opts = {}) {
  return modelFacts(m, opts).map(([k, v]) => k + '：' + v).join('\n');
}
