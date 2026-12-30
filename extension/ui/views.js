import { h, clear, chip, bar, btn, kvRow, section, link, txt } from './h.js';
import { fmtMoney, fmtTokens, fmtInt, fmtDate, fmtAgo, clamp, DAY } from '../lib/util.js';
import { vendorDisplay, VENDOR_NAMES, titleCase } from '../lib/schema.js';
import { qualityLabel, tagsOf } from '../lib/scoring.js';
import { fmtWatchMetrics } from '../lib/watch.js';
import { alternatives, altReason } from '../lib/similar.js';
import { familyKey, groupFamilies } from '../lib/family.js';
import { groupByPeriod } from '../lib/timeline.js';
import { BOARDS } from '../lib/sources/lmarena.js';
import { CAT_LABELS, BOARD_LABELS, LINK_LABELS } from '../lib/labels.js';
import { descriptionFor, shortOf } from '../lib/describe.js';
import { transportRisk, aiReady, aiSummary, AI_BASE_HINTS } from '../lib/ai.js';

export { CAT_LABELS, BOARD_LABELS, LINK_LABELS };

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
  { id: '3d', label: '3天', days: 3 },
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

// 默认"至少显示 10 个"：列表不足时按这个顺序逐级放宽时间窗
export const WIDEN_STEPS = { '1d': ['3d', '7d', '30d', '90d', 'all'], '3d': ['7d', '30d', '90d', 'all'], '7d': ['30d', '90d', 'all'], '30d': ['90d', 'all'], '90d': ['all'], all: [] };

export function autoWidenMin(state) {
  const v = state && state.settings ? state.settings.autoWidenMin : undefined;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// 先按用户选的时间窗筛；不足 min 个就逐级放宽，并记录实际用了哪个窗口。
// 如果连"全部"都凑不够 min，就用最宽的那个窗口（尽可能多显示），由 UI 提示。
export function resolveRadarList(models, state) {
  const requested = state.window;
  const min = autoWidenMin(state);
  if (state.windowStrict) {
    const list = applyFilters(models, state, requested);
    return { list, window: requested, requestedWindow: requested, widened: false, strict: true, min };
  }
  const chain = [requested, ...(WIDEN_STEPS[requested] || [])];
  let widest = null;
  for (const w of chain) {
    const list = applyFilters(models, state, w);
    widest = { list, window: w };
    if (!min || list.length >= min) break;
  }
  return { ...widest, requestedWindow: requested, widened: widest.window !== requested, strict: false, min };
}

export function applyFilters(models, state, windowId) {
  const now = state.now;
  const days = windowDays(windowId === undefined ? state.window : windowId);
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
    if (f.watched) {
      const list = (state.settings && state.settings.watchlist) || [];
      if (list.indexOf(m.key) < 0) continue;
    }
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

export function renderDescription(m, state, actions) {
  const d = descriptionFor(m, { aiDescs: state && state.aiDescs, now: state && state.now });
  const box = h('div', { class: 'desc-box' });
  const head = h('div', { class: 'small muted' }, [
    h('span', { text: '模型说明 ' }),
    d.kind === 'ai' ? chip('AI 生成', 'acc') : chip('内置规则', null),
    d.kind === 'ai' && d.model ? h('span', { text: ' · ' + d.model }) : null,
    d.kind === 'ai' && d.at ? h('span', { text: ' · ' + fmtAgo(d.at) }) : null
  ].filter(Boolean));
  box.appendChild(head);
  box.appendChild(h('p', { class: 'desc-text', text: d.text }));

  const ai = state && state.settings && state.settings.ai;
  const row = h('div', { class: 'metrics', style: { marginTop: '4px' } });
  if (aiReady(ai)) {
    const busy = state.aiJob && state.aiJob.busy;
    row.appendChild(btn(d.kind === 'ai' ? 'AI 重新生成' : 'AI 生成简介', () => actions.aiDescribe(m.key), 'ghost'));
    if (busy) row.appendChild(h('span', { class: 'small muted', text: '（批量生成进行中，稍后再试）' }));
  } else {
    row.appendChild(h('span', { class: 'small muted', text: '想让 AI 写更贴合这条模型的说明？去"设置 → AI 接入"填自己的 API。' }));
  }
  box.appendChild(row);

  if (d.source && d.source !== d.text) {
    const details = h('details', { class: 'desc-src' });
    details.appendChild(h('summary', { text: '上游英文原文' }));
    details.appendChild(h('p', { class: 'small muted', text: d.source }));
    box.appendChild(details);
  }
  return box;
}

export function renderDetail(m, actions, state) {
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

  box.appendChild(renderDescription(m, state, actions));
  box.appendChild(renderAlternatives(m, state, actions));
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
  const desc = descriptionFor(m, { aiDescs: state.aiDescs, now: state.now });
  const head = h('div', { class: 'card-head' }, [
    h('span', { class: 'rank', text: String(index + 1).padStart(2, '0') }),
    h('label', { class: 'compare-check' }, [checkbox, '对比']),
    (() => {
      const watched = ((state.settings && state.settings.watchlist) || []).includes(m.key);
      return h('button', {
        class: 'star' + (watched ? ' on' : ''),
        title: watched ? '取消关注' : '关注：价格 / Arena 名次 / 分类分变动会提醒',
        text: watched ? '★' : '☆',
        onclick: () => actions.toggleWatch(m.key)
      });
    })(),
    h('div', { class: 'identity' }, [
      h('div', { class: 'card-title', text: m.name }),
      h('div', { class: 'card-sub' }, [
        h('span', { class: 'chip chip-acc', style: { cursor: 'pointer' }, title: '只看该厂商', text: vendorDisplay(m.vendor), onclick: () => actions.setFilter({ vendor: m.vendor }) }),
        h('span', { text: modelDate(m) ? fmtDate(modelDate(m)) : '发布日期未知', title: modelDate(m) ? fmtAgo(modelDate(m)) : null }),
        ...tagsOf(m).map(t => chip(t)),

        m.confidence === 'probable' ? chip('疑似同一模型', 'warn') : null,
        cov < 50 ? chip('数据不足 ' + cov + '%', 'warn') : null,
        Object.keys(m.priceConflicts || {}).length ? chip('价格源有差异', 'warn') : null
      ].filter(Boolean)),
      h('p', { class: 'card-desc', title: desc.text }, [
        desc.kind === 'ai' ? chip('AI', 'acc') : null,
        h('span', { text: shortOf(desc.text) })
      ])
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
  add('价格', priceText(m) || '—');
  add('上下文', m.context ? fmtTokens(m.context) : '—');
  add('质量', qualityLabel(m) || '—');
  add('性价比', m.valuePct == null ? '—' : m.valuePct + '分');

  body.appendChild(metrics);
  const more = h('div', { class: 'metrics', style: { marginLeft: 'auto' } }, [
    btn(expanded ? '收起' : '详情', () => actions.toggleExpand(m.key), 'ghost'),
    m.meta && m.meta.pageUrl ? h('a', { class: 'link small', href: m.meta.pageUrl, target: '_blank', rel: 'noreferrer', text: '页面' }) : null,
    m.meta && m.meta.hfRepo ? h('a', { class: 'link small', href: 'https://huggingface.co/' + m.meta.hfRepo, target: '_blank', rel: 'noreferrer', text: 'HF' }) : null
  ].filter(Boolean));
  card.appendChild(body);
  const sources = (m.sources || []).join(' · ');
  card.appendChild(h('div', { class:'model-footer' }, [
    h('span', { class:'model-sources', text:sources, title:sources }), more
  ]));
  if (expanded) card.appendChild(renderDetail(m, actions, state));
  return card;
}

export function renderAlternatives(m, state, actions) {
  const box = h('div', { class: 'hotparts' });
  const alt = alternatives(m, state.models || [], {});
  box.appendChild(h('div', { class: 'small muted', text: '同类替代推荐（跨厂商一起比，按质量分与混合价推导）' }));
  const add = (label, item, kind) => {
    const o = item.model;
    box.appendChild(h('div', { class: 'row alt-row' }, [
      h('span', { class: 'lbl', text: label }),
      h('span', { class: 'alt-name', text: o.name }),
      h('span', { class: 'small muted', text: altReason(kind, item, alt.self) }),
      btn('加入对比', () => actions.toggleSelect(o.key), 'ghost'),
      btn('☆ 关注', () => actions.toggleWatch(o.key), 'ghost')
    ]));
  };
  for (const x of alt.cheaper) add('更便宜', x, 'cheaper');
  for (const x of alt.stronger) add('更强', x, 'stronger');
  if (!alt.cheaper.length && !alt.stronger.length) {
    box.appendChild(h('div', { class: 'small muted', text: alt.reason || '同价位、同能力里没有明显更优的替代（也可能是有价格的模型太少）' }));
  }
  return box;
}

export function renderWatch(state, actions) {
  const wrap = h('div');
  const keys = (state.settings && state.settings.watchlist) || [];
  const models = keys.map(k => state.models.find(m => m.key === k)).filter(Boolean);
  const diff = state.watchDiff || { changed: [], added: [], removed: [], prevAt: null, snapshot: null };
  wrap.appendChild(h('div', { class: 'filters' }, [
    h('span', { class: 'small muted', text: '关注 ' + keys.length + ' 个模型' + (diff.prevAt ? ' · 基准快照 ' + fmtAgo(diff.prevAt) : ' · 还没有基准快照') }),
    btn('记录当前为基准', () => actions.snapshotWatch(), 'primary', '把当前指标存为基准，之后刷新即可对比出变动'),
    keys.length ? btn('清空关注', () => actions.clearWatch(), 'ghost') : null
  ].filter(Boolean)));

  if (!keys.length) {
    wrap.appendChild(h('div', { class: 'empty', text: '还没有关注任何模型。回到「雷达」列表，点卡片上的 ☆ 即可关注；之后它的价格、Arena 名次、分类分变化会列在这里，并弹桌面通知。' }));
    return wrap;
  }

  if (diff.changed.length) {
    const sec = h('section', { class: 'section' });
    sec.appendChild(h('div', { class: 'section-head' }, [h('h3', { text: '最近一次对比的变动（' + diff.changed.length + ' 个模型）' })]));
    const body = h('div', { class: 'section-body' });
    for (const item of diff.changed) {
      const row = h('div', { class: 'watch-row' });
      row.appendChild(h('span', { class: 'watch-name', text: item.name }));
      for (const c of item.changes) {
        const good = c.kind === 'price' ? c.dir === 'down' : c.dir === 'up';
        row.appendChild(chip(c.text, good ? 'ok' : 'warn'));
      }
      body.appendChild(row);
    }
    sec.appendChild(body);
    wrap.appendChild(sec);
  } else if (diff.prevAt) {
    wrap.appendChild(h('div', { class: 'notice' }, [h('span', { text: '自基准快照（' + fmtAgo(diff.prevAt) + '）以来，关注的模型没有超过阈值的变动。' })]));
  }
  if (diff.removed && diff.removed.length) {
    wrap.appendChild(h('div', { class: 'notice' }, [h('span', { text: '⚠ 有 ' + diff.removed.length + ' 个关注模型这次数据里找不到了（可能改名，或从榜单/仓库消失）。' })]));
  }

  const table = h('table', { class: 'cmp' });
  const head = h('tr', {}, ['模型', '当前指标', '混合价 $/1M', 'Arena 综合', '热度', '操作'].map(t => h('th', { text: t })));
  table.appendChild(h('thead', {}, [head]));
  const tbody = h('tbody');
  for (const m of models) {
    const met = diff.snapshot && diff.snapshot.items ? diff.snapshot.items[m.key] : null;
    tbody.appendChild(h('tr', {}, [
      h('td', {}, [h('div', { text: m.name }), h('div', { class: 'small muted', text: vendorDisplay(m.vendor) })]),
      h('td', { class: 'small', text: fmtWatchMetrics(met) || '—' }),
      h('td', { text: m.price && m.price.blended !== null ? fmtMoney(m.price.blended) : '—' }),
      h('td', { text: m.quality && m.quality.arenaElo ? String(Math.round(m.quality.arenaElo)) + (m.quality.arenaRank ? ' (#' + m.quality.arenaRank + ')' : '') : '—' }),
      h('td', { text: m.hotness ? String(Math.round(m.hotness.score)) : '—' }),
      h('td', {}, [btn('对比', () => actions.toggleSelect(m.key), 'ghost'), btn('取消关注', () => actions.toggleWatch(m.key), 'ghost')])
    ]));
  }
  table.appendChild(tbody);
  wrap.appendChild(h('div',{class:'table-wrap'},[table]));
  return wrap;
}

export function renderCompactRow(m, state, actions, extra) {
  const watched = ((state.settings && state.settings.watchlist) || []).indexOf(m.key) >= 0;
  const selected = state.selected.has(m.key);
  return h('div', { class: 'fam-row' + (selected ? ' selected' : ''), dataset: { key: m.key } }, [
    h('input', { type: 'checkbox', checked: selected || null, onchange: () => actions.toggleSelect(m.key) }),
    h('button', { class: 'star' + (watched ? ' on' : ''), text: watched ? '★' : '☆', title: watched ? '取消关注' : '关注', onclick: () => actions.toggleWatch(m.key) }),
    h('span', { class: 'fam-name', text: m.name }),
    h('span', { class: 'small muted', text: vendorDisplay(m.vendor) }),
    h('span', { class: 'small', text: m.price && m.price.blended !== null ? fmtMoney(m.price.blended) + '/1M' : '价格未知' }),
    h('span', { class: 'small', text: qualityLabel(m) || '无评测' }),
    h('span', { class: 'small muted', text: m.context ? fmtTokens(m.context) : '' }),
    h('span', { class: 'small', text: m.hotness ? '热度 ' + Math.round(m.hotness.score) : '' }),
    m.openWeights === true ? chip('开源', 'ok') : null,
    m.firstSeen && !m.releasedAt ? h('span', { class: 'small muted', text: '首次出现 ' + fmtDate(m.firstSeen) }) : (extra || null)
  ].filter(Boolean));
}

export function renderFamilyCard(g, index, state, actions) {
  const expanded = state.expandedFamilies && state.expandedFamilies.has(g.family);
  const card = h('div', { class: 'card fam-card', dataset: { family: g.family, count: String(g.count) } });
  const bits = [g.count + ' 个版本'];
  if (g.priceMin !== null && g.priceMax !== null) {
    bits.push(g.priceMin === g.priceMax ? fmtMoney(g.priceMin) + '/1M' : fmtMoney(g.priceMin) + ' – ' + fmtMoney(g.priceMax) + '/1M');
  }
  if (g.bestQuality) bits.push('最佳质量 ' + (qualityLabel(g.bestQuality) || '—'));
  if (g.bestCoding) bits.push('最佳编码 ' + Math.round(g.bestCoding.c));
  if (g.newestAt) bits.push('最新 ' + fmtAgo(g.newestAt, state.now));
  card.appendChild(h('div', { class: 'card-head' }, [
    h('span', { class: 'rank', text: '#' + (index + 1) }),
    h('div', { style: { flex: '1', minWidth: '0' } }, [
      h('div', { class: 'card-title', text: g.label }),
      h('div', { class: 'card-sub' }, [chip(g.family, 'acc')].concat(bits.map(t => h('span', { text: t }))))
    ]),
    btn(expanded ? '收起' : '展开', () => actions.toggleFamily(g.family), 'ghost', '展开后用完整卡片看每个版本')
  ]));
  const body = h('div', { class: 'fam-members' });
  const shown = expanded ? g.members : g.members.slice(0, 3);
  for (const m of shown) body.appendChild(renderCompactRow(m, state, actions));
  card.appendChild(body);
  if (!expanded && g.count > 3) {
    card.appendChild(h('div', { class: 'small muted', text: '还有 ' + (g.count - 3) + ' 个版本，点"展开"看全部' }));
  }
  return card;
}

export function renderTimeline(state, actions) {
  const wrap = h('div');
  const unit = state.timelineUnit || 'week';
  const span = Number(state.timelineSpan) || 12;
  const t = groupByPeriod(state.models, { unit, span, now: state.now });
  wrap.appendChild(h('div', { class: 'filters' }, [
    h('span', { class: 'small muted', text: '粒度' }),
    h('div', { class: 'seg' }, [['week', '按周'], ['month', '按月']].map(([id, label]) => h('button', {
      class: unit === id ? 'on' : '', text: label, onclick: () => actions.setFilter({ timelineUnit: id })
    }))),
    h('span', { class: 'small muted', text: '范围' }),
    h('div', { class: 'seg' }, [[8, '最近 8 期'], [12, '12 期'], [26, '26 期'], [52, '52 期']].map(([n, label]) => h('button', {
      class: span === n ? 'on' : '', text: label, onclick: () => actions.setFilter({ timelineSpan: n })
    })))
  ]));
  if (!t.periods.length) {
    wrap.appendChild(h('div', { class: 'empty', text: '所选范围内没有带发布日期的模型。' }));
    return wrap;
  }
  const bars = h('div', { class: 'tl-bars' }, t.periods.slice().reverse().map(p => h('i', {
    style: { height: Math.max(4, Math.round((p.count / Math.max(1, t.maxCount)) * 42)) + 'px' },
    title: p.label + '：' + p.count + ' 个'
  })));
  wrap.appendChild(h('section', { class: 'section' }, [
    h('div', { class: 'small muted', text: '最近 ' + t.periods.length + (unit === 'week' ? ' 周' : ' 个月') + '共 ' + t.total + ' 个新模型' +
      (t.busiest ? ' · 最热闹：' + t.busiest.label + '（' + t.busiest.count + ' 个）' : '') +
      (t.topVendors.length ? ' · 最活跃：' + t.topVendors.slice(0, 3).map(v => vendorDisplay(v.vendor) + ' ' + v.count).join('、') : '') }),
    bars
  ]));
  for (const p of t.periods) {
    const sec = h('section', { class: 'section tl-period' });
    sec.appendChild(h('div', { class: 'section-head' }, [
      h('h3', { text: p.label + '（' + p.count + ' 个）' }),
      h('span', { class: 'small muted', text: p.vendors.slice(0, 4).map(v => vendorDisplay(v.vendor) + ' ' + v.count).join(' · ') + (p.openCount ? ' · 开源 ' + p.openCount : '') })
    ]));
    const body = h('div', { class: 'section-body' });
    for (const m of p.models.slice(0, 40)) body.appendChild(renderCompactRow(m, state, actions));
    if (p.count > 40) body.appendChild(h('div', { class: 'small muted', text: '还有 ' + (p.count - 40) + ' 个未显示' }));
    sec.appendChild(body);
    wrap.appendChild(sec);
  }
  return wrap;
}

export function renderRadar(state, actions) {
  const wrap = h('div');
  wrap.appendChild(renderRadarToolbar(state, actions));
  wrap.appendChild(renderRadarList(state, actions));
  return wrap;
}

// Calendar days in Beijing. The trend excludes entries without a release date.
export function releaseSummary(models, now = Date.now()) {
  const bins = Array(30).fill(0);
  const dayNumber = ms => Math.floor((ms + 8 * 3600000) / DAY);
  const today = dayNumber(now);
  let open = 0;
  for (const m of models) {
    if (m.openWeights === true) open++;
    const age = today - dayNumber(m.releasedAt);
    if (m.releasedAt && age >= 0 && age < bins.length) bins[29 - age]++;
  }
  return { bins, open, today };
}

function modelOverview({ models, now }) {
  const { bins, open, today } = releaseSummary(models, now);
  const sum = counts => counts.reduce((a,b) => a + b, 0);
  const peak = Math.max(1,...bins);
  const stat = (name,count) => h('div', {class:'stat'}, [
    h('span',{text:name}), h('b',{text:count.toLocaleString('en-US')})
  ]);
  return h('section',{class:'overview', 'aria-label':'全部收录模型概览'},[
    stat('收录模型',models.length),stat('近 7 日发布',sum(bins.slice(-7))),stat('开放权重',open),
    h('div',{class:'release-trend'},[
      h('span',{text:'近 30 日发布 · '+sum(bins)}),
      h('div',{class:'histogram'},bins.map((n,i) => h('i',{
        title:new Date((today-29+i)*DAY).toISOString().slice(5,10)+' 发布 '+n+' 个',
        style:{height:Math.max(4, n / peak * 100)+'%',opacity:n ? 1 : .25}
      })))
    ])
  ]);
}
export function renderRadarToolbar(state, actions) {
  const wrap = h('div', {class:'radar-toolbar'});
  wrap.appendChild(modelOverview(state));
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
  const sortSeg = h('div', { class: 'seg sorting' });
  for (const s of SORTS) sortSeg.appendChild(h('button', { class: state.sort === s.id ? 'on' : '', text: s.label, onclick: () => actions.setFilter({ sort: s.id }) }));
  filters.appendChild(sortSeg);
  const count = Object.values(f).filter(Boolean).length;
  const sortMenu = h('select', {
    class:'mobile-sort', 'aria-label':'排序方式', onchange:e=>actions.setFilter({sort:e.target.value})
  }, SORTS.map(s=>h('option',{value:s.id,selected:state.sort===s.id,text:s.label+'排序'})));
  const advanced = h('button',{
    class:'btn mobile-filter', 'aria-expanded':String(!!state.filtersOpen), 'aria-controls':'advanced-filters',
    text: (state.filtersOpen ? '收起' : '筛选') + (count ? ' ' + count : ''),
    onclick:()=>{
      state.filtersOpen = !state.filtersOpen;
      advanced.setAttribute('aria-expanded',String(state.filtersOpen));
      advanced.textContent = (state.filtersOpen ? '收起' : '筛选') + (count ? ' ' + count : '');
      quick.classList.toggle('shown',state.filtersOpen);
    }
  });
  filters.append(sortMenu,advanced);
  wrap.appendChild(filters);

  const quick = h('div', { id:'advanced-filters', class: 'filters quick' + (state.filtersOpen ? ' shown' : '') });
  const toggles = [
    ['openWeights', '仅开源权重'], ['free', '仅免费'], ['vision', '仅视觉'], ['scored', '有评测分'], ['priced', '有价格']
  ];
  for (const [key, label] of toggles) {
    quick.appendChild(h('label', { class: 'check' }, [
      h('input', { type: 'checkbox', checked: f[key] || null, onchange: (e) => actions.setFilter({ [key]: e.target.checked }) }),
      label
    ]));
  }
  const watchCount = ((state.settings && state.settings.watchlist) || []).length;
  quick.appendChild(h('label', { class: 'check' }, [
    h('input', { type: 'checkbox', checked: f.watched || null, onchange: (e) => actions.setFilter({ watched: e.target.checked }) }),
    '只看关注' + (watchCount ? '（' + watchCount + '）' : '')
  ]));
  quick.appendChild(h('label', { class: 'check' }, [
    h('input', { type: 'checkbox', checked: f.groupFamily || null, onchange: (e) => actions.setFilter({ groupFamily: e.target.checked }) }),
    '折叠同系列'
  ]));
  quick.appendChild(h('span', { class: 'sep' }));
  quick.appendChild(h('label', { class: 'check' }, ['最低完整度', h('input', {
    type: 'number', min: '0', max: '100', step: '10', style: { width: '58px' }, value: String(f.minCoverage || 0),
    onchange: (e) => actions.setFilter({ minCoverage: Number(e.target.value) || 0 })
  })]));
  if (f.vendor) {
    quick.appendChild(chip('厂商: ' + vendorDisplay(f.vendor), 'acc'));
    quick.appendChild(btn('清除', () => actions.setFilter({ vendor: null }), 'ghost'));
  }
  wrap.appendChild(quick);
  wrap.appendChild(renderAiBar(state, actions));
  return wrap;
}

// 雷达页的 AI 简介批量生成入口（只有配好 AI 接入才出现）
export function renderAiBar(state, actions) {
  const ai = state.settings && state.settings.ai;
  const bar = h('div', { class: 'filters' });
  const descs = state.aiDescs || {};
  const have = state.models.filter(m => descs[m.key] && descs[m.key].text).length;
  if (!aiReady(ai)) {
    bar.hidden = true;
    return bar;
  }
  const job = state.aiJob || {};
  if (job.busy) {
    bar.appendChild(h('span', { class: 'small', text: 'AI 正在生成简介… ' + (job.done || 0) + ' / ' + (job.todo || 0) }));
    bar.appendChild(btn('停止', () => actions.aiCancel(), 'ghost'));
  } else {
    const limit = Math.max(1, Number(ai.batchLimit) || 20);
    bar.appendChild(btn('AI 生成中文简介（最多 ' + limit + ' 个）', () => actions.aiDescribeList(), 'ghost', '只处理当前筛选结果里还没有 AI 简介的模型'));
    if (have) bar.appendChild(h('span', { class: 'small muted', text: '已有 AI 简介 ' + have + ' 个' }));
  }
  if (state.aiStatus) {
    bar.appendChild(h('span', { class: 'small ' + (state.aiStatus.ok ? 'ok-text' : 'err-text'), text: state.aiStatus.text }));
  }
  return bar;
}

export function renderRadarList(state, actions) {
  const wrap = h('div');
  const resolved = resolveRadarList(state.models, state);
  const list = sortModels(resolved.list, state.sort);
  const windowLabel = (WINDOW_CHOICES.find(w => w.id === resolved.window) || {}).label || resolved.window;
  wrap.appendChild(h('div', { class: 'result-line', text: '匹配模型　' + list.length + (resolved.widened ? '（已把时间窗放宽到 ' + windowLabel + '）' : '') + (list.length > 300 ? '（仅显示前 300）' : '') }));

  const labelOf = (id) => (WINDOW_CHOICES.find(w => w.id === id) || {}).label || id;
  if (resolved.strict) {
    if (list.length < resolved.min) {
      const nextWide = (WIDEN_STEPS[resolved.requestedWindow] || [])[0];
      wrap.appendChild(h('div', { class: 'notice' }, [
        h('span', { text: '⏸ 自动放宽已暂停：严格显示「' + labelOf(resolved.requestedWindow) + '」的 ' + list.length + ' 个模型' + (list.length === 0 ? '（这个窗口内确实还没有新模型）' : '') + '。' }),
        nextWide ? btn('放宽到 ' + labelOf(nextWide), () => actions.setFilter({ window: nextWide }), 'ghost', '仍然保持严格模式，只是把手动窗口换到更宽的一档') : null,
        btn('恢复自动放宽', () => actions.setFilter({ windowStrict: false }), 'ghost', '恢复"不足 ' + resolved.min + ' 个就逐级放宽"的默认行为')
      ].filter(Boolean)));
    }
  } else if (resolved.widened) {
    const reqCount = applyFilters(state.models, state, resolved.requestedWindow).length;
    const stillFew = list.length < resolved.min;
    wrap.appendChild(h('div', { class: 'notice' }, [
      h('span', { text: '⚠ ' + labelOf(resolved.requestedWindow) + ' 内只有 ' + reqCount + ' 个模型' + (stillFew ? '，不足 ' + resolved.min + ' 个' : '') + '，已自动放宽到 ' + windowLabel + (stillFew ? '（已是最宽的时间窗，符合条件的就这么多）' : '') + '。' }),
      btn('只看 ' + labelOf(resolved.requestedWindow), () => actions.setFilter({ window: resolved.requestedWindow }), 'primary', '严格只看这一档，不再自动放宽'),
      btn('关闭自动放宽', () => actions.saveSettings({ autoWidenMin: 0 }), 'ghost', '之后严格按所选时间窗显示，可在设置里重新开启')
    ]));
  }

  const container = h('div', { class: 'card-grid' });
  if (state.filters.groupFamily && list.length) {
    const groups = groupFamilies(list, { minSize: 2 });
    const byFamily = new Map(groups.map(g => [g.family, g]));
    const emitted = new Set();
    let rowIndex = 0;
    for (const m of list) {
      const g = byFamily.get(familyKey(m));
      if (g) {
        if (emitted.has(g.family)) continue;
        emitted.add(g.family);
        container.appendChild(renderFamilyCard(g, rowIndex, state, actions));
      } else {
        container.appendChild(renderCard(m, rowIndex, state, actions));
      }
      rowIndex += 1;
      if (rowIndex >= 300) break;
    }
    const folded = groups.reduce((n, g) => n + g.count, 0);
    if (groups.length) {
      wrap.appendChild(h('div', { class: 'small muted', text: '族视图已把 ' + folded + ' 个版本折叠成 ' + groups.length + ' 组（组内按热度排序，点"展开"看完整卡片）' }));
    }
  } else {
    list.slice(0, 300).forEach((m, i) => container.appendChild(renderCard(m, i, state, actions)));
  }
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
    wrap.appendChild(h('div', { class: 'empty', text: '在模型动态中勾选 2–6 个模型，即可并排比较价格、上下文和评测分。' }));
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
  wrap.appendChild(h('div',{class:'table-wrap'},[table]));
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

// ---- 图表数学：纯函数，便于单测（不依赖 DOM）----
export function niceTicks(min, max, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [Number.isFinite(min) ? min : 0];
  const out = [];
  for (let i = 0; i <= count; i++) out.push(min + (i / count) * (max - min));
  return out;
}

export function median(values) {
  const a = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v)).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function priceLabel(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const round = (x, digits) => Number(Math.round(x * Math.pow(10, digits)) / Math.pow(10, digits));
  if (v < 0.02) return '$' + round(v, 3);
  if (v < 1) return '$' + round(v, 2);
  if (v < 10) return '$' + round(v, 1);
  return '$' + Math.round(v);
}

export function chartScale(values, kind) {
  const vals = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!vals.length) return { min: 0, max: 1, ticks: [0, 0.5, 1], fmt: (v) => String(Math.round(v * 100)) };
  if (kind === 'pct') return { min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1], fmt: (v) => String(Math.round(v * 100)) };
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const margin = Math.max(6, (hi - lo) * 0.18);
  const min = Math.floor((lo - margin) / 10) * 10;
  const max = Math.ceil((hi + margin) / 10) * 10;
  return { min, max, ticks: niceTicks(min, max, 4), fmt: (v) => String(Math.round(v)) };
}

export function shortModelName(name, max = 18) {
  const s = String(name || '').replace(/^[^:：]{1,14}[:：]\s*/, '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function rectsOverlap(a, b) {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}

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
    h('span', {}, [h('i', { style: { background: 'rgba(46,204,113,.5)' } }), '左上区 = 更便宜且更强']),
    h('span', { text: '点大小 = 热度 · 虚线 = 中位价/中位分 · 点旁标签 = 该指标前几名 · 点击点加入对比' })
  ]);
  wrap.appendChild(legend);
  const tip = h('div', { class: 'toast hidden' });
  wrap.appendChild(tip);
  setTimeout(() => drawScatter(canvas, pts, state, actions, tip, metric), 0);
  return wrap;
}

function drawScatter(canvas, pts, state, actions, tip, metric) {
  const acc = metric || CHART_METRICS[0];
  const style = getComputedStyle(document.body);
  const readVar = (name, fallback) => String(style.getPropertyValue(name) || '').trim() || fallback;
  const C = {
    fg: readVar('--fg', '#e6e9ef'),
    fg3: readVar('--fg3', '#6b7590'),
    bg2: readVar('--bg2', '#12161f'),
    line: readVar('--line', '#232a38')
  };
  let drawn = [];
  let hovered = null;

  const paint = () => {
    const dpr = window.devicePixelRatio || 1;
    const box = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(box.width));
    const hgt = Math.max(260, Math.round(box.height || 380));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hgt * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hgt * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    ctx.font = '10px -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    // 有些环境（测试桩 / 老浏览器）没有 measureText，退化成按字符数估算
    const textWidth = (s) => {
      try {
        const m = ctx.measureText ? ctx.measureText(String(s)) : null;
        if (m && typeof m.width === 'number' && Number.isFinite(m.width)) return m.width;
      } catch {
        /* 忽略，走估算 */
      }
      return String(s).length * 5.5;
    };

    const scale = chartScale(pts.map(p => acc.get(p)), acc.kind);
    const labelW = Math.max(0, ...scale.ticks.map(t => textWidth(scale.fmt(t))));
    const pad = { l: Math.ceil(labelW) + 14, r: 18, t: 18, b: 30 };

    const xs = pts.map(p => Math.max(0.01, p.price.blended));
    const xMin = Math.max(0.01, Math.min(...xs) * 0.6);
    const xMax = Math.max(0.02, Math.max(...xs) * 1.8);
    const logMin = Math.log10(xMin);
    const logSpan = Math.max(1e-6, Math.log10(xMax) - logMin);
    const lx = (v) => pad.l + ((Math.log10(Math.max(0.01, v)) - logMin) / logSpan) * (w - pad.l - pad.r);
    const ly = (v) => hgt - pad.b - ((v - scale.min) / Math.max(1e-6, scale.max - scale.min)) * (hgt - pad.t - pad.b);

    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = C.line;
    const xTicks = [0.01, 0.03, 0.1, 0.3, 0.5, 1, 2, 3, 5, 10, 30, 100].filter(t => t >= xMin && t <= xMax);
    ctx.beginPath();
    for (const t of xTicks) {
      const x = Math.round(lx(t)) + 0.5;
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, hgt - pad.b);
    }
    for (const t of scale.ticks) {
      const y = Math.round(ly(t)) + 0.5;
      ctx.moveTo(pad.l, y);
      ctx.lineTo(w - pad.r, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = C.fg3;
    ctx.textAlign = 'right';
    for (const t of scale.ticks) ctx.fillText(scale.fmt(t), pad.l - 7, ly(t));
    ctx.textAlign = 'center';
    for (const t of xTicks) ctx.fillText(priceLabel(t), lx(t), hgt - pad.b + 13);
    ctx.textAlign = 'left';

    const medPrice = median(xs);
    const medY = median(pts.map(p => acc.get(p)));
    if (pts.length >= 4 && medPrice !== null && medY !== null) {
      const mx = lx(medPrice);
      const my = ly(medY);
      ctx.fillStyle = 'rgba(46,204,113,.09)';
      ctx.fillRect(pad.l, pad.t, Math.max(0, mx - pad.l), Math.max(0, my - pad.t));
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(46,204,113,.55)';
      ctx.beginPath();
      ctx.moveTo(mx, pad.t);
      ctx.lineTo(mx, hgt - pad.b);
      ctx.moveTo(pad.l, my);
      ctx.lineTo(w - pad.r, my);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(46,204,113,.9)';
      ctx.fillText('← 更便宜且更强', pad.l + 6, pad.t + 9);
    }

    ctx.fillStyle = C.fg3;
    ctx.fillText('↕ ' + (acc.full || acc.label), pad.l + 6, hgt - pad.b - 10);
    const xTitle = '价格 $/1M（对数轴）→';
    ctx.fillText(xTitle, w - pad.r - textWidth(xTitle), hgt - 10);

    const maxHot = Math.max(1, ...pts.map(p => (p.hotness && p.hotness.score) || 0));
    drawn = pts.map(p => {
      const hot = (p.hotness && p.hotness.score) || 0;
      return { x: lx(p.price.blended), y: ly(acc.get(p)), p, r: 2.5 + 4.5 * Math.sqrt(hot / maxHot) };
    });
    for (const d of drawn) {
      const open = d.p.openWeights === true;
      const isSel = state.selected.has(d.p.key);
      const isHover = hovered && hovered.p.key === d.p.key;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r + (isHover ? 1.5 : 0), 0, Math.PI * 2);
      ctx.fillStyle = open ? 'rgba(79,140,255,.78)' : 'rgba(255,122,69,.78)';
      ctx.fill();
      if (isSel || isHover) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = isSel ? '#2ecc71' : C.fg;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }

    const labelCount = pts.length <= 60 ? 8 : pts.length <= 160 ? 5 : 3;
    const picked = pts.slice().sort((a, b) => acc.get(b) - acc.get(a)).slice(0, labelCount);
    for (const p of pts) if (state.selected.has(p.key) && picked.indexOf(p) < 0) picked.push(p);
    const placed = [];
    for (const p of picked) {
      const d = drawn.find(x => x.p === p);
      if (!d) continue;
      const text = shortModelName(p.name);
      const tw = textWidth(text);
      let tx = d.x + d.r + 4;
      if (tx + tw > w - pad.r) tx = d.x - d.r - 4 - tw;
      const rect = { x: tx - 3, y: d.y - 7, w: tw + 6, h: 14 };
      if (rect.x < pad.l - 2 || placed.some(b => rectsOverlap(b, rect))) continue;
      placed.push(rect);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = C.bg2;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.fg;
      ctx.fillText(text, tx, d.y);
    }
  };

  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    let best = null;
    let bestD = 400;
    for (const d of drawn) {
      const dd = (d.x - mx) * (d.x - mx) + (d.y - my) * (d.y - my);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    return best;
  };

  paint();
  canvas.onmousemove = (e) => {
    const best = pick(e);
    const changed = (best && best.p.key) !== (hovered && hovered.p.key);
    hovered = best;
    if (changed) paint();
    if (best) {
      const m = best.p;
      const mv = acc.get(m);
      tip.textContent = m.name + ' · ' + vendorDisplay(m.vendor) + ' · ' + fmtMoney(m.price.blended) + '/1M · ' + (acc.full || acc.label) + ' ' + (acc.kind === 'pct' ? Math.round(mv * 100) : Math.round(mv)) + ' · 热度 ' + (m.hotness ? Math.round(m.hotness.score) : '—') + '（点击加入对比）';
      tip.classList.remove('hidden');
    } else {
      tip.classList.add('hidden');
    }
  };
  canvas.onmouseleave = () => {
    if (hovered) { hovered = null; paint(); }
    tip.classList.add('hidden');
  };
  canvas.onclick = (e) => {
    const best = pick(e);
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
  const wrap = h('div',{class:'model-settings'});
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

  wrap.appendChild(section('雷达列表', [
    h('div', { class: 'slider' }, [
      h('span', { text: '列表不足' }),
      h('input', {
        type: 'number', min: '0', max: '100', step: '1', style: { width: '64px' },
        value: String(Number(st.autoWidenMin) || 0),
        onchange: (e) => actions.saveSettings({ autoWidenMin: Math.max(0, Number(e.target.value) || 0) })
      }),
      h('span', { text: '个时自动放宽时间窗' }),
      h('span', { class: 'small muted', text: '（0 = 关闭，严格按所选时间窗显示）' })
    ]),
    h('div', { class: 'small muted', text: '默认 10：例如选"24h"只筛出 3 个模型时，会自动放宽到 7 天 / 30 天 / 90 天 / 全部，直到凑够 10 个，并在列表顶部提示实际用的是哪个窗口。' })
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

  const ai = st.ai || {};
  const aiCount = Object.keys(state.aiDescs || {}).length;
  wrap.appendChild(section('AI 接入（可选，用你自己的 Key 生成中文简介）', [
    (() => {
      const risk = transportRisk(ai);
      if (risk.level === 'ok') return null;
      return h('div', { class: 'small', style: { color: risk.level === 'block' ? 'var(--err)' : 'var(--warn)' }, text: (risk.level === 'block' ? '✘ ' : '⚠ ') + risk.message });
    })(),
    h('div', { class: 'small muted', text: '安全策略：Key 只存本机、只发给你填的地址；明文 http 仅对 localhost / 127.0.0.1 / *.local 放行，公网 http 地址一旦填了 Key 会被直接拒绝发送（改用 https 即可）。' }),
    h('div', { class: 'small muted', text: '只要求一个 OpenAI 兼容的 /chat/completions 端点：base URL 填 /v1 结尾的地址（或不带 /v1，会自动补）。Key 只存在本机，除了这个地址之外不会发给任何第三方；不填也能用——模型说明会退回内置规则生成的中文简介。' }),
    h('div', { class: 'slider' }, [
      h('span', { text: 'API 地址' }),
      h('input', {
        type: 'text', list: 'ai-base-hints', placeholder: '例如 https://api.deepseek.com/v1',
        value: ai.baseUrl || '',
        onchange: (e) => actions.saveSettings({ ai: { baseUrl: e.target.value.trim() } })
      }),
      h('datalist', { id: 'ai-base-hints' }, AI_BASE_HINTS.map(x => h('option', { value: x.url, label: x.label + '（如 ' + x.model + '）' })))
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: 'API Key' }),
      h('input', {
        type: 'password', placeholder: '本地 Ollama 之类的可留空', value: ai.apiKey || '',
        onchange: (e) => actions.saveSettings({ ai: { apiKey: e.target.value.trim() } })
      })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: '模型名' }),
      h('input', {
        type: 'text', placeholder: '例如 deepseek-chat / gpt-4o-mini / qwen2.5:7b', value: ai.model || '',
        onchange: (e) => actions.saveSettings({ ai: { model: e.target.value.trim() } })
      })
    ]),
    h('div', { class: 'slider' }, [
      h('span', { text: '单次批量上限' }),
      h('input', {
        type: 'number', min: '1', max: '200', step: '1', style: { width: '64px' },
        value: String(Number(ai.batchLimit) || 20),
        onchange: (e) => actions.saveSettings({ ai: { batchLimit: Math.max(1, Number(e.target.value) || 20) } })
      }),
      h('span', { class: 'small muted', text: '个模型/次，避免一次烧太多 token' })
    ]),
    h('div', { class: 'filters' }, [
      btn('测试连接', () => actions.aiTest(), 'primary', '发一条最小请求，验证地址 / Key / 模型名是否可用'),
      aiCount ? btn('清空 AI 简介缓存（' + aiCount + '）', () => actions.aiClear(), 'ghost') : null,
      h('span', { class: 'small muted', text: aiReady(ai) ? '当前：' + aiSummary(ai) : '未配置（仍可用内置中文简介）' })
    ].filter(Boolean)),
    state.aiStatus ? h('div', { class: 'small ' + (state.aiStatus.ok ? 'ok-text' : 'err-text'), text: state.aiStatus.text }) : null,
    h('div', { class: 'small muted', text: '常见地址：' + AI_BASE_HINTS.map(x => x.label + ' ' + x.url).join(' ｜ ') })
  ].filter(Boolean)));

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
