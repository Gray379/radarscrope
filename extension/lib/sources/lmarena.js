import { parquetReadObjects } from '../../vendor/hyparquet/index.js';
import { fetchFirst, fetchFirstBytes, pickUrls } from '../http.js';
import { inferVendor, stem } from '../schema.js';
import { num } from '../util.js';

const HOSTS = ['https://hf-mirror.com', 'https://huggingface.co'];
const REPO = 'lmarena-ai/leaderboard-dataset';
const FALLBACK_FILE = 'latest-00000-of-00001.parquet';
const EMPHASIS = /-(max|high|medium|low|minimal|thinking|reasoning|hh|exp|preview)$/;
const BOARD_TIMEOUT = 15000;
const RETRY_DELAY = 1500;

export const BOARDS = [
  { id: 'text', dir: 'text', label: '文本综合', default: true, cats: ['coding', 'math', 'instruction_following', 'creative_writing', 'multi_turn', 'hard_prompts', 'chinese', 'japanese', 'korean', 'expert'] },
  { id: 'vision', dir: 'vision', label: '视觉/多模态', default: true, cats: ['captioning', 'ocr', 'diagram', 'chinese'] },
  { id: 'webdev', dir: 'webdev', label: 'Web/前端', default: true, cats: [] },
  { id: 'agent', dir: 'agent', label: 'Agent/工具调用', default: true, cats: [] },
  { id: 'search', dir: 'search', label: '搜索增强', default: false, cats: [] },
  { id: 'text_to_image', dir: 'text_to_image', label: '文生图', default: false, cats: [] }
];

function resolveUrl(host, dir, file) {
  return host + '/datasets/' + REPO + '/resolve/main/' + dir + '/' + file;
}

function memFile(bytes) {
  return {
    byteLength: bytes.byteLength,
    slice: async (s, e) => bytes.slice(s, e === undefined ? bytes.byteLength : e).buffer
  };
}

async function discoverFile(host, dir) {
  const res = await fetchFirst([host + '/api/datasets/' + REPO + '/tree/main/' + dir], { timeoutMs: 12000 }, t => JSON.parse(t));
  const list = Array.isArray(res.data) ? res.data : [];
  const files = list.filter(x => x && typeof x.path === 'string' && x.path.endsWith('.parquet'));
  if (!files.length) return null;
  files.sort((a, b) => String(b.path).localeCompare(String(a.path)));
  const main = files.find(f => /latest/i.test(f.path)) || files[0];
  return host + '/datasets/' + REPO + '/resolve/main/' + main.path;
}

async function loadOnce(url) {
  const res = await fetchFirstBytes([url], { timeoutMs: BOARD_TIMEOUT, maxBytes: 16 * 1024 * 1024 });
  return { bytes: res.bytes, url: res.url, byteLength: res.byteLength };
}

async function loadBoard(board, customUrl) {
  const errors = [];
  if (customUrl) {
    return { ...(await loadOnce(customUrl)), discovered: false };
  }
  for (let h = 0; h < HOSTS.length; h++) {
    const host = HOSTS[h];
    const attempts = h === 0 ? 2 : 1;
    for (let i = 0; i < attempts; i++) {
      const base = resolveUrl(host, board.dir, FALLBACK_FILE);
      const url = i === 0 ? base : base + (base.includes('?') ? '&' : '?') + 'r=' + Math.random().toString(36).slice(2, 8);
      try {
        return { ...(await loadOnce(url)), discovered: false };
      } catch (err) {
        errors.push(host.replace('https://', '') + ': ' + String(err.message).slice(0, 40));
        if (i + 1 < attempts) await new Promise(r => setTimeout(r, RETRY_DELAY));
      }
    }
    try {
      const alt = await discoverFile(host, board.dir);
      if (alt) return { ...(await loadOnce(alt)), discovered: true };
    } catch (err) {
      errors.push(host.replace('https://', '') + ' 目录发现失败');
    }
  }
  throw new Error(errors.join(' ; '));
}

function foldName(rawName, names) {
  let base = rawName;
  for (let i = 0; i < 3; i++) {
    const next = base.replace(EMPHASIS, '');
    if (next === base || !names.has(next)) break;
    base = next;
  }
  return base;
}

function eloOf(row) {
  const r = num(row.rating);
  return r !== null ? r : num(row.score);
}

function pickByCategory(list) {
  const byCat = new Map();
  for (const r of list) {
    const cat = String(r.category || '').toLowerCase();
    const date = String(r.leaderboard_publish_date || '');
    let e = byCat.get(cat);
    if (!e) {
      e = { date, rows: [] };
      byCat.set(cat, e);
    }
    if (date > e.date) {
      e.date = date;
      e.rows = [r];
    } else if (date === e.date) {
      e.rows.push(r);
    }
  }
  return byCat;
}

function aggregate(list, whitelist) {
  const byCat = pickByCategory(list);
  const overallEntry = byCat.get('overall') || (byCat.size === 1 ? [...byCat.values()][0] : null);
  if (!overallEntry) return [];
  const selected = [];
  for (const r of overallEntry.rows) selected.push({ row: r, cat: 'overall' });
  for (const [cat, e] of byCat) {
    if (cat === 'overall') continue;
    if (whitelist.length && !whitelist.includes(cat)) continue;
    for (const r of e.rows) selected.push({ row: r, cat });
  }
  const overallDate = overallEntry.date;
  const names = new Set(selected.map(x => String(x.row.model_name)));
  const byStem = new Map();
  for (const item of selected) {
    const r = item.row;
    const rawName = String(r.model_name || '');
    if (!rawName) continue;
    const elo = eloOf(r);
    if (elo === null) continue;
    const base = foldName(rawName, names);
    const key = stem(base);
    if (!key) continue;
    const cat = item.cat;
    const isOverall = cat === 'overall';
    let entry = byStem.get(key);
    if (!entry) {
      entry = { key, rawName, base, elo: null, votes: null, lower: null, upper: null, org: r.organization ? String(r.organization) : null, cats: {}, date: overallDate, categories: 0 };
      byStem.set(key, entry);
    }
    if (isOverall) {
      if (entry.elo === null || elo > entry.elo) {
        entry.elo = elo;
        entry.votes = num(r.vote_count);
        entry.lower = num(r.rating_lower) !== null ? num(r.rating_lower) : num(r.score_ci_lower);
        entry.upper = num(r.rating_upper) !== null ? num(r.rating_upper) : num(r.score_ci_upper);
        entry.rawName = rawName;
        entry.base = base;
      }
    } else {
      entry.categories++;
      if (entry.cats[cat] === undefined || elo > entry.cats[cat]) entry.cats[cat] = elo;
    }
    if (r.leaderboard_publish_date && String(r.leaderboard_publish_date) > entry.date) entry.date = String(r.leaderboard_publish_date);
    if (!entry.org) entry.org = r.organization ? String(r.organization) : null;
  }
  const sorted = [...byStem.values()].filter(x => x.elo !== null).sort((a, b) => b.elo - a.elo);
  sorted.forEach((x, i) => { x.rank = i + 1; });
  return sorted;
}

export default {
  id: 'lmarena',
  label: 'LMArena 人类投票（多榜单）',
  homepage: 'https://lmarena.ai',
  ttlMinutes: 1440,
  enabledByDefault: true,
  async run({ urls, settings, prev }) {
    void 0;
  const wanted = Array.isArray(settings && settings.arenaBoards) && settings.arenaBoards.length
      ? BOARDS.filter(b => settings.arenaBoards.includes(b.id))
      : BOARDS.filter(b => b.default);
    const boards = wanted.length ? wanted : BOARDS.filter(b => b.id === 'text');
    const custom = pickUrls(urls, []);

    const settled = await Promise.all(boards.map(async (board) => {
      const customUrl = custom.length ? (custom.find(u => u.includes('/' + board.dir + '/')) || (board.id === 'text' ? custom[0] : null)) : null;
      if (custom.length && !customUrl) return { board, skipped: true, reason: '未配置自定义端点' };
      try {
        const loaded = await loadBoard(board, customUrl);
        return { board, loaded };
      } catch (err) {
        return { board, error: String(err.message || err) };
      }
    }));

    const used = [];
    const failed = [];
    const byStem = new Map();
    const okBoards = new Set();
    let firstUrl = '';
    let totalBytes = 0;

    for (const item of settled) {
      if (!item.loaded) {
        failed.push(item.board.id + ':' + (item.reason || item.error || '失败').slice(0, 70));
        continue;
      }
      let agg;
      try {
        const rows = await parquetReadObjects({ file: memFile(item.loaded.bytes) });
        agg = aggregate(rows, item.board.cats || []);
      } catch (err) {
        failed.push(item.board.id + ':解析失败 ' + String(err.message).slice(0, 50));
        continue;
      }
      if (!agg.length) {
        failed.push(item.board.id + ':解析为 0 行');
        continue;
      }
      used.push(item.board.id + '(' + agg.length + ')');
      okBoards.add(item.board.id);
      totalBytes += item.loaded.byteLength || 0;
      if (!firstUrl) firstUrl = item.loaded.url;

      for (const x of agg) {
        let p = byStem.get(x.key);
        if (!p) {
          p = {
            source: 'lmarena',
            sid: REPO + '#' + x.rawName,
            id: x.base,
            stem: x.key,
            name: x.base,
            vendor: inferVendor({ id: x.base, provider: x.org }),
            quality: { arenaBoards: {} },
            meta: {}
          };
          byStem.set(x.key, p);
        }
        const cats = {};
        for (const [c, v] of Object.entries(x.cats)) cats[c] = Math.round(v * 10) / 10;
        const boardData = {
          elo: Math.round(x.elo * 10) / 10,
          rank: x.rank,
          votes: x.votes,
          size: agg.length,
          date: x.date
        };
        if (Object.keys(cats).length) boardData.cats = cats;
        p.quality.arenaBoards[item.board.id] = boardData;
        if (item.board.id === 'text') {
          p.quality.arenaElo = boardData.elo;
          p.quality.arenaVotes = x.votes;
          p.quality.arenaRank = x.rank;
          p.quality.arenaLower = x.lower === null ? null : Math.round(x.lower * 10) / 10;
          p.quality.arenaUpper = x.upper === null ? null : Math.round(x.upper * 10) / 10;
          p.meta.boardDate = x.date;
          p.meta.boardSize = agg.length;
          p.meta.arenaVariant = x.base === x.rawName ? null : x.rawName.slice(x.base.length + 1);
        }
        if (x.org && !p.meta.org) p.meta.org = x.org;
      }
    }

    if (!used.length) throw new Error('所有榜单均抓取失败: ' + failed.join(' | '));

    const staleBoards = new Set();
    void okBoards;
    const prevItems = Array.isArray(prev && prev.items) ? prev.items : [];
    if (prevItems.length && failed.length) {
      const prevByStem = new Map(prevItems.filter(it => it && it.stem).map(it => [it.stem, it]));
      for (const [stemKey, old] of prevByStem) {
        const oldBoards = (old.quality && old.quality.arenaBoards) || {};
        const missing = Object.keys(oldBoards).filter(b => !okBoards.has(b));
        const keepsText = !okBoards.has('text') && Boolean(oldBoards.text);
        if (!missing.length && !keepsText) continue;
        let cur = byStem.get(stemKey);
        if (!cur) {
          if (!Object.keys(oldBoards).length) continue;
          cur = { ...old, quality: { ...old.quality, arenaBoards: {} }, meta: { ...(old.meta || {}) } };
          byStem.set(stemKey, cur);
        }
        for (const b of missing) {
          cur.quality.arenaBoards[b] = oldBoards[b];
          staleBoards.add(b);
        }
        if (keepsText) {
          cur.quality.arenaBoards.text = oldBoards.text;
          cur.quality.arenaElo = old.quality.arenaElo;
          cur.quality.arenaRank = old.quality.arenaRank;
          cur.quality.arenaVotes = old.quality.arenaVotes;
          cur.quality.arenaLower = old.quality.arenaLower;
          cur.quality.arenaUpper = old.quality.arenaUpper;
          if (!cur.meta.boardDate) cur.meta.boardDate = (old.meta || {}).boardDate;
          if (!cur.meta.boardSize) cur.meta.boardSize = (old.meta || {}).boardSize;
          staleBoards.add('text');
        }
        cur.meta.staleBoards = [...new Set([...(cur.meta.staleBoards || []), ...missing, ...(keepsText ? ['text'] : [])])];
      }
    }

    const partials = [...byStem.values()];

    return {
      partials,
      notes: {
        detail: '成功榜单 ' + used.join(' ') +
          (failed.length ? '｜失败 ' + failed.join(' ') : '') +
          (staleBoards.size ? '｜沿用上次数据: ' + [...staleBoards].join(',') : '') +
          '｜合计 ' + (totalBytes / 1024).toFixed(0) + 'KB',
        url: firstUrl
      },
      preview: 'boards=' + used.join(',') + ' failed=' + failed.join(',') + ' parquetBytes=' + totalBytes + ' stale=' + [...staleBoards].join(',')
    };
  }
};
