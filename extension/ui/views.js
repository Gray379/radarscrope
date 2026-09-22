import { h, clear, chip, bar, btn, kvRow, section, link, txt } from './h.js';
import { fmtMoney, fmtTokens, fmtInt, fmtDate, fmtAgo, clamp, DAY } from '../lib/util.js';
import { vendorDisplay, VENDOR_NAMES, titleCase } from '../lib/schema.js';
import { qualityLabel, tagsOf } from '../lib/scoring.js';
import { BOARDS } from '../lib/sources/lmarena.js';

export const CAT_LABELS = {
  coding: '编码',
  math: '数学',
  instruction_following: '指令遵循',
  creative_writing: '创意写作',
  multi_turn: '多轮对话',
  hard_prompts: '难题',
  chinese: '中文',
  japanese: '日语',
  korean: '韩语',
  expert: '专家级',
  captioning: '图像描述',
  ocr: 'OCR',
  diagram: '图表理解'
};

export const BOARD_LABELS = Object.fromEntries(BOARDS.map(b => [b.id, b.label]));

export const LINK_LABELS = {
  openrouter: 'OpenRouter',
  modelsdev: 'models.dev',
  huggingface: 'HuggingFace',
  lmarena: 'LMArena 榜单',
  livebench: 'LiveBench',
  epoch: 'Epoch AI',
  orank: '用量榜',
  artificialanalysis: 'Artificial Analysis'
};

export const SORTS = [
  { id: 'hotness', label: '热度' },
  { id: 'new', label: '最新' },
  { id: 'value', label: '性价比' },
  { id: 'quality', label: '质量' },
  { id: 'price', label: '价格从低' },
  { id: 'context', label: '上下文' }
];

export const WINDOW_CHOICES = [
  { id: '1d', label: '24h', days: 1 },
  { id: '7d', label: '7天', days: 7 },
  { id: '30d', label: '30天', days: 30 },
  { id: '90d', label: '90天', days: 90 },
  { id: 'all', label: '全部', days: null }
];

export function windowDays(id) {
  const w = WINDOW_CHOICES.find(x => x.id === id);
  return w ? w.days : 30;
}

export function modelDate(m) {
  return m.releasedAt || m.firstSeen || null;
}

export function applyFilters(models, state) {
  const now = state.now;
  const days = windowDays(state.window);
  const q = String(state.query || '').trim().toLowerCase();
  const f = state.filters;
  const out = [];
  for (const m of models) {
    const d = modelDate(m);
    if (days !== null) {
      if (!d) continue;
      if (now - d > days * DAY) continue;
    }
    if (q) {
      const hay = (m.name + ' ' + (m.vendor || '') + ' ' + (m.ids || []).join(' ')).toLowerCase();
      if (!hay.includes(q)) continue;
    }
    if (f.openWeights && m.openWeights !== true) continue;
    if (f.free && !(m.price && m.price.free)) continue;
    if (f.vision && !(m.modalities && m.modalities.input || []).includes('image')) continue;
    if (f.scored && m.qualityScore === null) continue;
    if (f.priced && m.price.blended === null) continue;
    if (f.vendor && m.vendor !== f.vendor) continue;
    const cov = m.hotness ? m.hotness.coverage : 0;
    if (f.minCoverage && cov < f.minCoverage) continue;
    if (f.minHotness && (!m.hotness || m.hotness.score < f.minHotness)) continue;
    out.push(m);
  }
  return out;
}

export function sortModels(list, sort) {
  const arr = list.slice();
  const nullLast = (v, dir) => (v === null || v === undefined ? (dir > 0 ? Infinity : -Infinity) : v);
  if (sort === 'new') arr.sort((a, b) => nullLast(b.releasedAt || b.firstSeen, -1) - nullLast(a.releasedAt || a.firstSeen, -1));
  else if (sort === 'price') arr.sort((a, b) => nullLast(a.price.blended, 1) - nullLast(b.price.blended, 1));
  else if (sort === 'value') arr.sort((a, b) => nullLast(b.valuePct, -1) - nullLast(a.valuePct, -1));
  else if (sort === 'quality') arr.sort((a, b) => nullLast(b.qualityScore, -1) - nullLast(a.qualityScore, -1));
  else if (sort === 'context') arr.sort((a, b) => nullLast(b.context, -1) - nullLast(a.context, -1));
  else arr.sort((a, b) => nullLast(b.hotness && b.hotness.score, -1) - nullLast(a.hotness && a.hotness.score, -1));
  return arr;
}

export function priceText(m) {
  const p = m.price || {};
  if (p.prompt === null && p.completion === null) return '价格未知';
  if (p.free) return '免费';
  return fmtMoney(p.prompt) + ' / ' + fmtMoney(p.completion);
}

function sourceChips(m) {
  return (m.sources || []).map(s => chip(s, s === 'openrouter' ? 'acc' : null));
}

export function renderDetail(m, actions) {
  const box = h('div', { class: 'detail' });
  const rows = h('div', { class: 'grid2' });
  const push = (k, v) => rows.appendChild(kvRow(k, v));

  push('厂商', vendorDisplay(m.vendor));
  push('发布日期', m.releasedAt ? fmtDate(m.releasedAt) + ' · ' + fmtAgo(m.releasedAt) : '未知');
  push('数据源首次出现', m.firstSeen ? fmtDate(m.firstSeen) : '未知');
  push('开源权重', m.openWeights === true ? '是' : m.openWeights === false ? '否' : '未知');
  push('上下文', m.context ? fmtTokens(m.context) : '未知');
  push('最大输出', m.maxOutput ? fmtTokens(m.maxOutput) : '未知');
  push('输入模态', (m.modalities.input || []).join(', ') || '—');
  push('输出模态', (m.modalities.output || []).join(', ') || '—');
  push('支持推理', m.reasoning === true ? '是' : m.reasoning === false ? '否' : '未知');
  push('输入价', m.price.prompt === null ? '—' : fmtMoney(m.price.prompt) + ' /1M');
  push('输出价', m.price.completion === null ? '—' : fmtMoney(m.price.completion) + ' /1M');
  push('缓存读', m.price.cacheRead === null || m.price.cacheRead === undefined ? '—' : fmtMoney(m.price.cacheRead) + ' /1M');
  push('合并置信度', m.confidence === 'verified' ? '多源一致' : m.confidence === 'probable' ? '疑似同一模型' : '单源');
  box.appendChild(rows);

  if (m.meta && m.meta.description) {
    box.appendChild(h('p', { class: 'small muted', text: m.meta.description }));
  }

  const parts = (m.hotness && m.hotness.parts) || [];
  if (parts.length) {
    const hp = h('div', { class: 'hotparts' });
    hp.appendChild(h('div', { class: 'small muted', text: '热度构成（总分 ' + (m.hotness.score) + ' / 数据完整度 ' + m.hotness.coverage + '%）' }));
    for (const p of parts) {
      hp.appendChild(h('div', { class: 'row' }, [
        h('span', { class: 'lbl', text: p.label }),
        p.sub === null ? h('span', { class: 'small muted', text: '无数据' }) : bar(Math.round(p.sub * 100), 'hot'),
        h('span', { class: 'num', text: p.sub === null ? '—' : Math.round(p.sub * 100) + '%' }),
        h('span', { class: 'small muted', text: '权重 ' + p.weight + ' → 贡献 ' + (p.contrib === null ? 0 : p.contrib) })
      ]));
    }
    box.appendChild(hp);
  }

  const conf = Object.keys(m.priceConflicts || {});
  if (conf.length) {
    const c = h('div', { class: 'small' });
    c.appendChild(h('div', { class: 'muted', text: '价格源之间存在差异（可能是折扣/批量价）：' }));
    for (const f of conf) {
      const entries = Object.entries(m.priceConflicts[f]).map(([k, v]) => k + ' ' + fmtMoney(v)).join('  vs  ');
      c.appendChild(h('div', { text: f + ': ' + entries }));
    }
    box.appendChild(c);
  }

  const pops = [];
  if (m.popularity.hfTrending) pops.push('HF trending ' + fmtInt(m.popularity.hfTrending));
  if (m.popularity.hfLikes) pops.push('HF likes ' + fmtInt(m.popularity.hfLikes));
  if (m.popularity.hfDownloads) pops.push('HF 下载 ' + fmtInt(m.popularity.hfDownloads));
  if (m.popularity.orTokens) pops.push('OR 周 token ' + fmtInt(m.popularity.orTokens));
  if (m.popularity.orRank) pops.push('OR 排名 #' + m.popularity.orRank);
  if (pops.length) box.appendChild(h('div', { class: 'small muted', text: pops.join(' · ') }));

  const boardEntries = Object.entries(m.quality.arenaBoards || {});
  for (const [boardId, b] of boardEntries) {
    const catEntries = Object.entries(b.cats || {}).filter(([, v]) => typeof v === 'number');
    if (!catEntries.length) continue;
    catEntries.sort((a, b2) => b2[1] - a[1]);
    const lo = Math.min(...catEntries.map(x => x[1]));
    const hi = Math.max(...catEntries.map(x => x[1]));
    const catBox = h('div', { class: 'hotparts' });
    catBox.appendChild(h('div', { class: 'small muted', text: 'LMArena ' + (BOARD_LABELS[boardId] || boardId) + ' 分类 Elo（' + catEntries.length + ' 个维度 · 榜单日期 ' + (b.date || '?') + '）' }));
    for (const [c, v] of catEntries) {
      const pct = hi === lo ? 100 : Math.round(((v - lo) / (hi - lo)) * 60 + 40);
      catBox.appendChild(h('div', { class: 'row' }, [
        h('span', { class: 'lbl', text: CAT_LABELS[c] || c }),
        bar(pct, 'hot'),
        h('span', { class: 'num', text: String(Math.round(v)) })
      ]));
    }
    box.appendChild(catBox);
  }
  if (boardEntries.length) {
    const bb = h('div', { class: 'small muted' });
    bb.textContent = '上榜榜单: ' + boardEntries.map(([k, v]) => (BOARD_LABELS[k] || k) + ' ' + Math.round(v.elo) + ' (#' + v.rank + '/' + v.size + ')').join(' · ');
    box.appendChild(bb);
  }
  if (m.meta && Array.isArray(m.meta.staleBoards) && m.meta.staleBoards.length) {
    box.appendChild(h('div', { class: 'small', style: { color: 'var(--warn)' }, text: '⚠ 以下榜单本次抓取失败，显示的是上次成功的数据: ' + m.meta.staleBoards.join(', ') }));
  }

  const seen = new Set();
  const linkList = [];
  const pushLink = (label, url) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    linkList.push({ label, url });
  };
  for (const l of m.links || []) pushLink(LINK_LABELS[l.source] || l.source, l.url);
  if (m.meta && m.meta.pageUrl) pushLink('官方页面', m.meta.pageUrl);
  if (m.meta && m.meta.hfRepo) pushLink('HuggingFace', 'https://huggingface.co/' + m.meta.hfRepo);
  if (linkList.length) {
    const row = h('div', { class: 'small' });
    for (const l of linkList) row.appendChild(h('span', { style: { marginRight: '10px' } }, [link(l.label, l.url)]));
    box.appendChild(row);
  }
  box.appendChild(h('div', { class: 'small muted mono', text: 'ID: ' + (m.ids || []).join(' | ') }));
  if (m.meta && (m.meta.params || m.meta.domain || m.meta.license || m.meta.knowledge)) {
    box.appendChild(h('div', { class: 'small muted', text: [m.meta.params ? '参数 ' + fmtInt(m.meta.params) : '', m.meta.domain || '', m.meta.license || '', m.meta.knowledge ? '知识截止 ' + m.meta.knowledge : ''].filter(Boolean).join(' · ') }));
  }
  return box;
}

export function renderCard(m, index, state, actions) {
  const selected = state.selected.has(m.key);
  const expanded = state.expanded.has(m.key);
  const cov = m.hotness ? m.hotness.coverage : 0;
  const card = h('div', { class: 'card' + (selected ? ' selected' : '') + ' src', dataset: { key: m.key } }, []);
  const checkbox = h('input', {
    class: 'sel-check', type: 'checkbox', title: '加入对比',
    checked: selected || null,
    onchange: () => actions.toggleSelect(m.key)
  });
  const head = h('div', { class: 'card-head' }, [
    h('span', { class: 'rank', text: '#' + (index + 1) }),
    checkbox,
    h('div', { style: { flex: '1', minWidth: '0' } }, [
      h('div', { class: 'card-title', text: m.name }),
      h('div', { class: 'card-sub' }, [
        h('span', { class: 'chip chip-acc', style: { cursor: 'pointer' }, title: '只看该厂商', text: vendorDisplay(m.vendor), onclick: () => actions.setFilter({ vendor: m.vendor }) }),
        h('span', { text: modelDate(m) ? fmtDate(modelDate(m)) + ' · ' + fmtAgo(modelDate(m)) : '发布日期未知' }),
        ...tagsOf(m).map(t => chip(t)),
        ...sourceChips(m),
        m.confidence === 'probable' ? chip('疑似同一模型', 'warn') : null,
        cov < 50 ? chip('数据不足 ' + cov + '%', 'warn') : null,
        Object.keys(m.priceConflicts || {}).length ? chip('价格源有差异', 'warn') : null
      ].filter(Boolean))
    ])
  ]);
  card.appendChild(head);

  const body = h('div', { class: 'card-body' });
  const heat = h('div', { class: 'heat' }, [
    h('span', { class: 'score', text: m.hotness ? String(Math.round(m.hotness.score)) : '—' }),
    h('span', { class: 'small muted', text: '热度' }),
    bar(m.hotness ? m.hotness.score : 0, 'hot')
  ]);
  body.appendChild(heat);
  const metrics = h('div', { class: 'metrics' });
  const add = (label, value) => { if (value === null || value === undefined) return; metrics.appendChild(h('span', {}, [h('span', { class: 'muted', text: label + ' ' }), h('b', { text: String(value) })])); };
  add('价格', priceText(m));
  add('上下文', m.context ? fmtTokens(m.context) : null);
  add('质量', qualityLabel(m));
  add('性价比', m.valuePct === null ? null : m.valuePct + '分');
  add('开源', m.openWeights === true ? '是' : null);
  body.appendChild(metrics);
  const more = h('div', { class: 'metrics', style: { marginLeft: 'auto' } }, [
    btn(expanded ? '收起' : '详情', () => actions.toggleExpand(m.key), 'ghost'),
    m.meta && m.meta.pageUrl ? h('a', { class: 'link small', href: m.meta.pageUrl, target: '_blank', rel: 'noreferrer', text: '页面' }) : null,
    m.meta && m.meta.hfRepo ? h('a', { class: 'link small', href: 'https://huggingface.co/' + m.meta.hfRepo, target: '_blank', rel: 'noreferrer', text: 'HF' }) : null
  ].filter(Boolean));
  body.appendChild(more);
  card.appendChild(body);
  if (expanded) card.appendChild(renderDetail(m, actions));
  return card;
}

export function renderRadar(state, actions) {
  const wrap = h('div');
  wrap.appendChild(renderRadarToolbar(state, actions));
  wrap.appendChild(renderRadarList(state, actions));
  return wrap;
}

export function renderRadarToolbar(state, actions) {
  const wrap = h('div');
  const f = state.filters;
  const filters = h('div', { class: 'filters' });
  const seg = h('div', { class: 'seg' });
  for (const w of WINDOW_CHOICES) {
    seg.appendChild(h('button', { class: state.window === w.id ? 'on' : '', text: w.label, onclick: () => actions.setFilter({ window: w.id }) }));
  }
  filters.appendChild(seg);
  filters.appendChild(h('input', {
    type: 'search', placeholder: '搜索模型 / 厂商 / ID', value: state.query,
    oninput: (e) => actions.setFilter({ query: e.target.value })
  }));
  const sortSeg = h('div', { class: 'seg' });
  for (const s of SORTS) sortSeg.appendChild(h('button', { class: state.sort === s.id ? 'on' : '', text: s.label, onclick: () => actions.setFilter({ sort: s.id }) }));
  filters.appendChild(sortSeg);
  wrap.appendChild(filters);

  const quick = h('div', { class: 'filters' });
  const toggles = [
    ['openWeights', '仅开源权重'], ['free', '仅免费'], ['vision', '仅视觉'], ['scored', '有评测分'], ['priced', '有价格']
  ];
  for (const [key, label] of toggles) {
    quick.appendChild(h('label', { class: 'check' }, [
      h('input', { type: 'checkbox', checked: f[key] || null, onchange: (e) => actions.setFilter({ [key]: e.target.checked }) }),
      label
    ]));
  }
  quick.appendChild(h('span', { class: 'sep' }));
  quick.appendChild(h('span', { class: 'small muted', text: '最低完整度' }));
  quick.appendChild(h('input', {
    type: 'number', min: '0', max: '100', step: '10', style: { width: '58px' }, value: String(f.minCoverage || 0),
    onchange: (e) => actions.setFilter({ minCoverage: Number(e.target.value) || 0 })
  }));
  if (f.vendor) {
    quick.appendChild(chip('厂商: ' + vendorDisplay(f.vendor), 'acc'));
    quick.appendChild(btn('清除', () => actions.setFilter({ vendor: null }), 'ghost'));
  }
  wrap.appendChild(quick);
  return wrap;
}

export function renderRadarList(state, actions) {
  const wrap = h('div');
  const list = sortModels(applyFilters(state.models, state), state.sort);
  wrap.appendChild(h('div', { class: 'small muted', text: '共 ' + state.models.length + ' 个模型，筛选后 ' + list.length + ' 个' + (list.length > 300 ? '（仅显示前 300）' : '') }));

  const container = h('div', { class: 'card-grid' });
  list.slice(0, 300).forEach((m, i) => container.appendChild(renderCard(m, i, state, actions)));
  if (!list.length) container.appendChild(h('div', { class: 'empty', text: '没有符合条件的模型。试试扩大时间窗，或点右上角"刷新"抓取最新数据。' }));
  wrap.appendChild(container);
  return wrap;
}

const CMP_ROWS = [
  { label: '厂商', get: m => vendorDisplay(m.vendor) },
  { label: '发布日期', get: m => (modelDate(m) ? fmtDate(modelDate(m)) + ' · ' + fmtAgo(modelDate(m)) : '—') },
  { label: '开源权重', get: m => (m.openWeights === true ? '是' : m.openWeights === false ? '否' : '未知') },
  { label: '上下文', get: m => (m.context ? fmtTokens(m.context) : '—') },
  { label: '最大输出', get: m => (m.maxOutput ? fmtTokens(m.maxOutput) : '—') },
  { label: '模态', get: m => ((m.modalities.input || []).join('/') || '—') + ' → ' + ((m.modalities.output || []).join('/') || '—') },
  { label: '输入 $/1M', get: m => m.price.prompt, fmt: fmtMoney, better: 'lower' },
  { label: '输出 $/1M', get: m => m.price.completion, fmt: fmtMoney, better: 'lower' },
  { label: '混合 $/1M', get: m => m.price.blended, fmt: fmtMoney, better: 'lower' },
  { label: '缓存读 $/1M', get: m => m.price.cacheRead, fmt: fmtMoney, better: 'lower' },
  { label: '免费', get: m => (m.price.free ? '是' : '否') },
  { label: 'AA 智能指数', get: m => m.quality.aaIndex, better: 'higher' },
  { label: 'AA 排名', get: m => m.quality.aaRank, better: 'lower' },
  { label: 'LiveBench 均分', get: m => m.quality.lbAvg, better: 'higher' },
  { label: 'LiveBench 分类', get: m => (m.quality.lbCats ? Object.entries(m.quality.lbCats).map(([k, v]) => k + ' ' + v).join(' · ') : null) },
  { label: 'Arena 综合 Elo', get: m => (m.quality.arenaElo ? Math.round(m.quality.arenaElo) : null), better: 'higher' },
  { label: 'Arena 综合排名', get: m => (m.quality.arenaRank || null), better: 'lower' },
  { label: 'Arena 票数', get: m => (m.quality.arenaVotes || null), fmt: fmtInt, better: 'higher' },
  ...['coding', 'math', 'instruction_following', 'creative_writing', 'multi_turn', 'chinese', 'japanese', 'korean', 'expert'].map(cat => ({
    label: 'Arena ' + (CAT_LABELS[cat] || cat),
    get: m => {
      const board = (m.quality.arenaBoards || {}).text;
      const v = board && board.cats ? board.cats[cat] : undefined;
      return v === undefined ? null : Math.round(v);
    },
    better: 'higher'
  })),
  ...['captioning', 'ocr', 'diagram'].map(cat => ({
    label: 'Arena 视觉·' + (CAT_LABELS[cat] || cat),
    get: m => {
      const board = (m.quality.arenaBoards || {}).vision;
      const v = board && board.cats ? board.cats[cat] : undefined;
      return v === undefined ? null : Math.round(v);
    },
    better: 'higher'
  })),
  ...['vision', 'webdev', 'agent', 'search'].map(board => ({
    label: 'Arena ' + (BOARD_LABELS[board] || board),
    get: m => {
      const b = (m.quality.arenaBoards || {})[board];
      return b ? Math.round(b.elo) + ' (#' + b.rank + ')' : null;
    }
  })),
  { label: 'HF trending', get: m => m.popularity.hfTrending || null, fmt: fmtInt, better: 'higher' },
  { label: 'HF likes', get: m => m.popularity.hfLikes || null, fmt: fmtInt, better: 'higher' },
  { label: 'OR 周 token', get: m => m.popularity.orTokens || null, fmt: fmtInt, better: 'higher' },
  { label: '热度分', get: m => (m.hotness ? m.hotness.score : null), better: 'higher' },
  { label: '数据完整度', get: m => (m.hotness ? m.hotness.coverage + '%' : null) },
  { label: '性价比', get: m => (m.valuePct === null ? null : m.valuePct + '分'), better: 'higher' },
  { label: '数据源', get: m => (m.sources || []).join(' + ') },
  { label: '匹配', get: m => (m.confidence === 'verified' ? '多源一致' : m.confidence === 'probable' ? '疑似同一' : '单源') }
];

export function renderCompare(state, actions) {
  const wrap = h('div');
  const picked = [...state.selected].map(k => state.models.find(m => m.key === k)).filter(Boolean);
  const bar1 = h('div', { class: 'filters' }, [
    h('span', { class: 'small muted', text: '已选 ' + picked.length + ' / 6' }),
    btn('清空', () => actions.clearSelection(), 'ghost'),
    btn('导出 CSV', () => actions.exportAs('csv'), 'ghost'),
    btn('导出 Markdown', () => actions.exportAs('md'), 'ghost'),
    btn('导出 JSON', () => actions.exportAs('json'), 'ghost'),
    btn('复制表格', () => actions.copyTable(), 'ghost')
  ]);
  wrap.appendChild(bar1);
  if (!picked.length) {
    wrap.appendChild(h('div', { class: 'empty', text: '在"雷达"里勾选 2–6 个模型即可并排对比。也可以先在雷达里按性价比排序，选出便宜的好模型。' }));
    return wrap;
  }
  const table = h('table', { class: 'cmp' });
  const thead = h('thead');
  const headRow = h('tr', {}, [h('th', { class: 'rowhead', text: '属性' })]);
  picked.forEach((m, i) => {
    headRow.appendChild(h('th', {}, [
      h('div', { text: m.name }),
      h('div', { class: 'small' }, [
        h('a', { class: 'link', href: '#', text: '移除', onclick: (e) => { e.preventDefault(); actions.toggleSelect(m.key); } })
      ])
    ]));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);
  const tbody = h('tbody');
  for (const row of CMP_ROWS) {
    const tr = h('tr', {}, [h('td', { class: 'rowhead', text: row.label })]);
    const vals = picked.map(m => row.get(m));
    const nums = vals.map(v => (typeof v === 'number' && Number.isFinite(v) ? v : null));
    let bestIdx = -1;
    if (row.better && nums.filter(v => v !== null).length >= 2) {
      const cmp = row.better === 'lower' ? Math.min : Math.max;
      const target = cmp(...nums.filter(v => v !== null));
      bestIdx = nums.indexOf(target);
    }
    picked.forEach((m, i) => {
      const v = vals[i];
      const text = v === null || v === undefined ? '—' : row.fmt ? row.fmt(v) : String(v);
      tr.appendChild(h('td', { class: i === bestIdx ? 'best' : '', text }));
    });
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  wrap.appendChild(h('div', { class: 'small muted', style: { marginTop: '6px' }, text: '绿色为该行最优值。热度分受权重影响，可在"设置"里调整。' }));
  return wrap;
}

export const CHART_METRICS = [
  { id: 'quality', label: '质量分', kind: 'pct', get: m => m.qualityScore },
  { id: 'elo', label: 'Arena 综合', kind: 'elo', full: 'Arena 综合 Elo', get: m => (m.quality.arenaElo === undefined ? null : m.quality.arenaElo) },
  ...['coding', 'math', 'instruction_following', 'creative_writing', 'multi_turn', 'chinese', 'japanese', 'korean', 'expert'].map(cat => ({
    id: 'cat_' + cat, label: (CAT_LABELS[cat] || cat), full: 'Arena ' + (CAT_LABELS[cat] || cat), kind: 'elo',
    get: m => {
      const board = (m.quality.arenaBoards || {}).text;
      const v = board && board.cats ? board.cats[cat] : undefined;
      return v === undefined ? null : v;
    }
  })),
  ...['vision', 'webdev', 'agent'].map(board => ({
    id: board, label: (BOARD_LABELS[board] || board).replace('/多模态', '').replace('Agent/工具调用', 'Agent'), full: 'Arena ' + (BOARD_LABELS[board] || board), kind: 'elo',
    get: m => { const b = (m.quality.arenaBoards || {})[board]; return b ? b.elo : null; }
  })),
  ...['captioning', 'ocr'].map(cat => ({
    id: 'vision_' + cat, label: '视觉·' + (CAT_LABELS[cat] || cat), full: '视觉 ' + (CAT_LABELS[cat] || cat), kind: 'elo',
    get: m => {
      const board = (m.quality.arenaBoards || {}).vision;
      const v = board && board.cats ? board.cats[cat] : undefined;
      return v === undefined ? null : v;
    }
  }))
];

export function renderChart(state, actions) {
  const wrap = h('div');
  const list = sortModels(applyFilters(state.models, state), state.sort);
  const metric = CHART_METRICS.find(x => x.id === state.chartMetric) || CHART_METRICS[0];
  const pts = list.filter(m => metric.get(m) !== null && m.price.blended !== null && m.price.blended >= 0);
  const selector = h('div', { class: 'filters' }, [
    h('span', { class: 'small muted', text: 'Y 轴指标' }),
    h('div', { class: 'seg' }, CHART_METRICS.map(x => h('button', {
      class: x.id === metric.id ? 'on' : '',
      text: x.label,
      onclick: () => actions.setFilter({ chartMetric: x.id })
    })))
  ]);
  wrap.appendChild(selector);
  wrap.appendChild(h('div', { class: 'small muted', text: (metric.full || metric.label) + ' vs 混合价格（对数轴）· 共 ' + pts.length + ' 个模型同时有这两项数据' + (pts.length < 3 ? '（切换指标或放宽筛选试试）' : '') }));
  const canvas = h('canvas', { id: 'scatter', width: '900', height: '380' });
  wrap.appendChild(canvas);
  const legend = h('div', { class: 'chart-legend' }, [
    h('span', {}, [h('i', { style: { background: '#4f8cff' } }), '开放权重']),
    h('span', {}, [h('i', { style: { background: '#ff7a45' } }), '闭源 / 仅 API']),
    h('span', { text: '点大小 = 热度；点击点可加入对比；免费模型贴左边缘' })
  ]);
  wrap.appendChild(legend);
  const tip = h('div', { class: 'toast hidden' });
  wrap.appendChild(tip);
  setTimeout(() => drawScatter(canvas, pts, state, actions, tip, metric), 0);
  return wrap;
}

function drawScatter(canvas, pts, state, actions, tip, metric) {
  const acc = metric || CHART_METRICS[0];
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width));
  const hgt = Math.max(260, Math.round(rect.height || 380));
  canvas.width = w * dpr;
  canvas.height = hgt * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const pad = { l: 42, r: 12, t: 12, b: 30 };
  const style = getComputedStyle(document.body);
  const fg2 = style.getPropertyValue('--fg2') || '#9aa4b8';
  const line = style.getPropertyValue('--line') || '#232a38';
  ctx.clearRect(0, 0, w, hgt);

  const xs = pts.map(p => Math.max(0.01, p.price.blended));
  const xMin = Math.max(0.01, Math.min(...xs) * 0.6);
  const xMax = Math.max(...xs) * 1.6;
  const lx = (v) => pad.l + (Math.log10(Math.max(0.01, v)) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin)) * (w - pad.l - pad.r);
  const ys = pts.map(p => acc.get(p)).filter(v => typeof v === 'number' && Number.isFinite(v));
  const yMin = acc.kind === 'pct' ? 0 : Math.min(...ys) - 8;
  const yMax = acc.kind === 'pct' ? 1 : Math.max(...ys) + 8;
  const ly = (v) => hgt - pad.b - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * (hgt - pad.t - pad.b);

  ctx.strokeStyle = line;
  ctx.fillStyle = fg2;
  ctx.font = '10px sans-serif';
  ctx.beginPath();
  for (const tick of [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 3, 5, 10, 30, 100]) {
    if (tick < xMin || tick > xMax) continue;
    const x = lx(tick);
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, hgt - pad.b);
    ctx.fillText(tick < 1 ? '$' + tick : '$' + tick, x + 2, hgt - pad.b + 12);
  }
  const ticks = acc.kind === 'pct' ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.25, 0.5, 0.75, 1].map(t => yMin + t * (yMax - yMin));
  for (const q of ticks) {
    const y = ly(q);
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.fillText(acc.kind === 'pct' ? String(Math.round(q * 100)) : String(Math.round(q)), 6, y + 3);
  }
  ctx.stroke();
  ctx.fillText('混合价 $/1M（对数）', w / 2 - 40, hgt - 4);
  ctx.save();
  ctx.translate(12, hgt / 2 + 30);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(acc.kind === 'pct' ? '相对质量分(0-100)' : acc.label + ' (Elo)', 0, 0);
  ctx.restore();

  const drawn = [];
  const maxHot = Math.max(1, ...pts.map(p => (p.hotness && p.hotness.score) || 0));
  for (const p of pts) {
    const x = lx(p.price.blended);
    const y = ly(acc.get(p));
    const hot = (p.hotness && p.hotness.score) || 0;
    const r = 2.5 + 4 * Math.sqrt(hot / maxHot);
    const open = p.openWeights === true;
    ctx.beginPath();
    ctx.fillStyle = open ? 'rgba(79,140,255,.75)' : 'rgba(255,122,69,.75)';
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (state.selected.has(p.key)) {
      ctx.strokeStyle = '#2ecc71';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    drawn.push({ x, y, p });
  }
  canvas.onmousemove = (e) => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    let best = null;
    let bestD = 400;
    for (const d of drawn) {
      const dd = (d.x - mx) * (d.x - mx) + (d.y - my) * (d.y - my);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    if (best) {
      const m = best.p;
      const mv = acc.get(m);
      tip.textContent = m.name + ' · ' + vendorDisplay(m.vendor) + ' · ' + fmtMoney(m.price.blended) + '/1M · ' + (acc.full || acc.label) + ' ' + (acc.kind === 'pct' ? Math.round(mv * 100) : Math.round(mv)) + ' · 热度 ' + (m.hotness ? Math.round(m.hotness.score) : '—') + '（点击加入对比）';
      tip.classList.remove('hidden');
    } else {
      tip.classList.add('hidden');
    }
  };
  canvas.onmouseleave = () => tip.classList.add('hidden');
  canvas.onclick = (e) => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    let best = null;
    let bestD = 400;
    for (const d of drawn) {
      const dd = (d.x - mx) * (d.x - mx) + (d.y - my) * (d.y - my);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    if (best) actions.toggleSelect(best.p.key);
  };
}

export function renderDiag(state, actions) {
  const wrap = h('div');
  wrap.appendChild(h('div', { class: 'filters' }, [
    btn('全部刷新', () => actions.refresh(null, true), 'primary'),
    btn('导出诊断报告', () => actions.exportDiag(), 'ghost')
  ]));
  for (const s of state.sources) {
    const st = state.data[s.id] || {};
    const fetch = st.fetch || {};
    const items = Array.isArray(st.items) ? st.items : [];
    const ok = Boolean(fetch.ok);
    const card = h('div', { class: 'card src ' + (fetch.failedAt && !ok ? 'bad' : ok ? 'ok' : '') });
    card.appendChild(h('div', { class: 'card-head' }, [
      h('div', { style: { flex: '1' } }, [
        h('div', { class: 'card-title', text: s.label }),
        h('div', { class: 'card-sub' }, [
          chip(s.id),
          ok ? chip('正常', 'ok') : chip(fetch.error ? '失败' : '未抓取', 'err'),
          fetch.at ? h('span', { text: '更新于 ' + fmtAgo(fetch.at) }) : null,
          h('span', { text: '条目 ' + items.length }),
          h('span', { text: 'TTL ' + s.ttlMinutes + ' 分钟' })
        ].filter(Boolean))
      ]),
      btn('刷新', () => actions.refresh([s.id], true), 'ghost')
    ]));
    if (fetch.detail) card.appendChild(h('div', { class: 'small muted', text: fetch.detail }));
    if (fetch.error) card.appendChild(h('div', { class: 'small', style: { color: 'var(--err)' }, text: '错误: ' + fetch.error }));
    if (fetch.url) card.appendChild(h('div', { class: 'small muted mono', text: fetch.url }));
    const details = h('details');
    details.appendChild(h('summary', { text: '原始响应片段' }));
    details.appendChild(h('pre', { text: (st.preview || '（无）').slice(0, 1200) }));
    card.appendChild(details);
    wrap.appendChild(card);
  }
  return wrap;
}

export function renderSettings(state, actions) {
  const wrap = h('div');
  const st = state.settings;

  const srcRows = state.sources.map(s => {
    const row = h('label', { class: 'check', style: { display: 'flex', gap: '6px', alignItems: 'center', padding: '3px 0' } }, [
      h('input', { type: 'checkbox', checked: st.enabled[s.id] !== false, onchange: (e) => actions.saveSettings({ enabled: { ...st.enabled, [s.id]: e.target.checked } }) }),
      h('span', { style: { minWidth: '128px' }, text: s.label }),
      h('span', { class: 'small muted', text: s.enabledByDefault ? '' : '（默认关闭）' })
    ]);
    return row;
  });
  wrap.appendChild(section('数据源', [
    ...srcRows,
    h('div', { class: 'small muted', text: '国内网络直连 huggingface.co / lmarena 可能失败，已内置 hf-mirror.com 镜像与备用地址。' })
  ]));

  wrap.appendChild(section('抓取与更新', [
    h('div', { class: 'slider' }, [
      h('span', { text: '自动刷新间隔' }),
      h('select', {
        onchange: (e) => actions.saveSettings({ refreshMinutes: Number(e.target.value) }, true)
      }, [30, 60, 120, 180, 360, 720, 1440].map(v => h('option', { value: String(v), selected: Number(st.refreshMinutes) === v || null, text: v < 60 ? v + ' 分钟' : v / 60 + ' 小时' }))),
      h('span', { class: 'small muted', text: '（浏览器后台闹钟，最小 15 分钟）' })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: 'Epoch AI 数据集' }),
      h('select', { onchange: (e) => actions.saveSettings({ epochFile: e.target.value }, true) }, [
        ['notable', 'notable（约 2MB，推荐）'], ['large', 'large（大模型）'], ['all', 'all（约 7MB，最全）']
      ].map(([v, label]) => h('option', { value: v, selected: st.epochFile === v || null, text: label }))),
      h('span', { class: 'small muted', text: '文件越大抓取越慢' })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: 'Artificial Analysis API Key' }),
      h('input', {
        type: 'password', placeholder: '可选，填入后自动启用该数据源', value: st.aaApiKey || '',
        onchange: (e) => actions.saveSettings({ aaApiKey: e.target.value.trim() })
      })
    ]),
    h('div', { class: 'small muted', text: '自定义端点（留空用内置候选）：' }),
    ...state.sources.map(s => {
      const used = state.data[s.id] && state.data[s.id].fetch && state.data[s.id].fetch.url;
      return h('div', { class: 'slider' }, [
        h('span', { class: 'small', style: { minWidth: '128px' }, text: s.id }),
        h('input', {
          type: 'text',
          placeholder: used && /^https?:/i.test(String(used)) ? '当前使用 ' + String(used).slice(0, 70) : '例如 https://...（多个用空格分隔，留空用内置候选）',
          value: (st.sourceUrls && st.sourceUrls[s.id]) || '',
          onchange: (e) => actions.saveSettings({ sourceUrls: { ...(st.sourceUrls || {}), [s.id]: e.target.value.trim() } })
        })
      ]);
    })
  ]));

  const wsum = Object.values(st.weights).reduce((a, b) => a + Number(b || 0), 0) || 1;
  const sliders = [['recency', '新鲜度'], ['hf', '开源热度'], ['usage', '调用量'], ['arena', '投票热度']].map(([k, label]) =>
    h('div', { class: 'slider' }, [
      h('span', { style: { minWidth: '70px' }, text: label }),
      h('input', {
        type: 'range', min: '0', max: '60', step: '1', value: String(st.weights[k] || 0),
        oninput: (e) => {
          const weights = { ...st.weights, [k]: Number(e.target.value) };
          actions.saveSettings({ weights }, false, true);
          const wEl = e.target.parentElement.querySelector('.w');
          if (wEl) wEl.textContent = Math.round(Number(e.target.value) / wsum * 100) + '%';
        }
      }),
      h('span', { class: 'w', text: Math.round((st.weights[k] || 0) / wsum * 100) + '%' })
    ]));
  wrap.appendChild(section('热度权重', sliders));

  const n = st.notify;
  wrap.appendChild(section('新模型提醒', [
    h('label', { class: 'check' }, [
      h('input', { type: 'checkbox', checked: n.enabled || null, onchange: (e) => actions.saveSettings({ notify: { ...n, enabled: e.target.checked } }, true) }),
      '发现高热度新模型时弹桌面通知 + 图标角标'
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: '热度阈值' }),
      h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(n.minHotness), oninput: (e) => actions.saveSettings({ notify: { ...n, minHotness: Number(e.target.value) } }, false, true) }),
      h('span', { class: 'w', text: String(n.minHotness) })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: '只看开源' }),
      h('input', { type: 'checkbox', checked: n.onlyOpenWeights || null, onchange: (e) => actions.saveSettings({ notify: { ...n, onlyOpenWeights: e.target.checked } }, true) })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: '厂商白名单' }),
      h('input', { type: 'text', placeholder: 'openai,qwen,deepseek（逗号分隔，空=全部）', value: (n.vendors || []).join(','), onchange: (e) => actions.saveSettings({ notify: { ...n, vendors: e.target.value.split(/[,，\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean) } }, true) })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: '关键词命中' }),
      h('input', { type: 'text', placeholder: '例如 kimi,glm（逗号分隔，空=不限）', value: n.includeKeywords || '', onchange: (e) => actions.saveSettings({ notify: { ...n, includeKeywords: e.target.value } }, true) })
    ])
  ]));

  const boardList = Array.isArray(st.arenaBoards) && st.arenaBoards.length ? st.arenaBoards : BOARDS.filter(b => b.default).map(b => b.id);
  wrap.appendChild(section('LMArena 榜单（每个榜单一次请求，可单独开关）', BOARDS.map(b => h('label', { class: 'check' }, [
    h('input', {
      type: 'checkbox',
      checked: boardList.includes(b.id) || null,
      onchange: (e) => {
        const next = e.target.checked ? [...new Set([...boardList, b.id])] : boardList.filter(x => x !== b.id);
        actions.saveSettings({ arenaBoards: next.length ? next : ['text'] });
      }
    }),
    h('span', { style: { minWidth: '128px' }, text: b.label }),
    h('span', { class: 'small muted', text: b.cats && b.cats.length ? '分类维度 ' + b.cats.length + ' 个' : '仅综合分' })
  ]))));

  wrap.appendChild(section('数据', [
    h('div', { class: 'filters' }, [
      btn('导出设置', () => actions.exportSettings(), 'ghost'),
      btn('导出全部模型 JSON', () => actions.exportAll(), 'ghost'),
      btn('清空本地缓存', () => actions.clearAll(), 'ghost')
    ]),
    h('div', { class: 'small muted', text: '存储占用: ' + (state.usage ? (state.usage.bytes / 1024 / 1024).toFixed(2) + ' MB' : '计算中…') + '（本地保存归一化后的数据，不含原始响应）' })
  ]));
  return wrap;
}
