import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseSummary, applyFilters, resolveRadarList, WIDEN_STEPS, autoWidenMin } from '../extension/ui/views.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 0, 20);

function models(counts) {
  const out = [];
  let n = 0;
  for (const [days, count] of counts) {
    for (let i = 0; i < count; i++) {
      n += 1;
      out.push({
        key: 'm' + n,
        name: 'Model ' + n,
        vendor: 'openai',
        releasedAt: NOW - days * DAY,
        firstSeen: NOW - days * DAY,
        openWeights: false,
        modalities: { input: ['text'], output: ['text'] },
        price: { prompt: 1, completion: 2, blended: 1.25, free: false },
        quality: {},
        popularity: {},
        meta: {}
      });
    }
  }
  return out;
}

function state(over = {}) {
  return {
    now: NOW,
    window: '30d',
    query: '',
    settings: { autoWidenMin: 10 },
    filters: { openWeights: false, free: false, vision: false, scored: false, priced: false, minCoverage: 0, minHotness: 0, vendor: null },
    ...over
  };
}

test('不足 10 个时逐级放宽时间窗，并报告实际窗口', () => {
  // 30 天内 3 个，90 天内再加 4 个（共 7），更早 20 个 → 只能放宽到"全部"
  const list = models([[5, 3], [60, 4], [400, 20]]);
  const r = resolveRadarList(list, state());
  assert.equal(r.requestedWindow, '30d');
  assert.equal(r.window, 'all');
  assert.equal(r.widened, true);
  assert.equal(r.list.length, 27);
  assert.equal(r.min, 10);
  assert.equal(applyFilters(list, state(), '30d').length, 3, '原窗口仍是 3 个，未被篡改');
});

test('放宽到刚好够 10 个就停，不会一路放到"全部"', () => {
  const list = models([[5, 2], [60, 12], [400, 30]]);
  const r = resolveRadarList(list, state());
  assert.equal(r.window, '90d');
  assert.equal(r.widened, true);
  assert.equal(r.list.length, 14);
});

test('本来就够 10 个时不放宽', () => {
  const list = models([[5, 12], [400, 30]]);
  const r = resolveRadarList(list, state());
  assert.equal(r.window, '30d');
  assert.equal(r.widened, false);
  assert.equal(r.list.length, 12);
});

test('autoWidenMin = 0 时关闭自动放宽', () => {
  const list = models([[5, 3], [400, 20]]);
  const r = resolveRadarList(list, state({ settings: { autoWidenMin: 0 } }));
  assert.equal(autoWidenMin(state({ settings: { autoWidenMin: 0 } })), 0);
  assert.equal(r.window, '30d');
  assert.equal(r.widened, false);
  assert.equal(r.list.length, 3);
});

test('24h 窗口的放宽阶梯是 3d → 7d → 30d → 90d → all', () => {
  assert.deepEqual(WIDEN_STEPS['1d'], ['3d', '7d', '30d', '90d', 'all'], '24h 不够时先放宽到 3 天');
  assert.deepEqual(WIDEN_STEPS['3d'], ['7d', '30d', '90d', 'all']);
  assert.deepEqual(WIDEN_STEPS['7d'], ['30d', '90d', 'all']);
  const list = models([[0.2, 1], [3, 11], [400, 5]]);
  const r = resolveRadarList(list, state({ window: '1d' }));
  assert.equal(r.window, '3d', '24h 只有 1 个，先放宽到 3 天就凑够 10 个了');
  assert.equal(r.list.length, 12);
});

test('筛选条件（搜索 / 仅开源）与放宽叠加时，放宽后仍按同一套筛选', () => {
  const base = models([[5, 3], [60, 20]]);
  base[0].openWeights = true;
  base[0].name = 'Kimi K2';
  const st = state({ query: 'kimi', filters: { ...state().filters, openWeights: true } });
  const r = resolveRadarList(base, st);
  assert.ok(r.list.length >= 1);
  assert.ok(r.list.every(m => m.openWeights === true));
  assert.ok(r.list.every(m => m.name.toLowerCase().includes('kimi')));
});

test('applyFilters 第三参数可覆盖时间窗，不传时仍用 state.window', () => {
  const list = models([[5, 3], [60, 20]]);
  assert.equal(applyFilters(list, state(), '90d').length, 23);
  assert.equal(applyFilters(list, state({ window: '90d' })).length, 23);
  assert.equal(applyFilters(list, state()).length, 3);
});

test('完全没有日期的模型只在"全部"窗口出现，放宽能兜住', () => {
  const list = models([[5, 1]]);
  list.push({ key: 'nodate', name: 'NoDate', vendor: null, releasedAt: null, firstSeen: null, openWeights: null, modalities: { input: ['text'], output: ['text'] }, price: { prompt: null, completion: null, blended: null, free: false }, quality: {}, popularity: {}, meta: {} });
  const r = resolveRadarList(list, state());
  assert.equal(r.window, 'all');
  assert.equal(r.list.length, 2);
});

// ---- 手动选时间窗后不再被自动放宽（bug 回归）----
function stateFor(windowId, extra) {
  return Object.assign({
    window: windowId,
    now: NOW,
    query: '',
    filters: { openWeights: false, free: false, vision: false, scored: false, priced: false, minCoverage: 0, minHotness: 0, vendor: null },
    settings: { autoWidenMin: 10 }
  }, extra || {});
}

test('手动点时间窗后进入严格模式：不再自动放宽', () => {
  const list = models([[0, 2], [3, 20], [40, 50]]);
  const loose = resolveRadarList(list, stateFor('1d'));
  assert.equal(loose.strict, false);
  assert.equal(loose.widened, true, '默认（未手动选窗）会自动放宽');
  const strict = resolveRadarList(list, stateFor('1d', { windowStrict: true }));
  assert.equal(strict.strict, true);
  assert.equal(strict.widened, false, '严格模式下不再放宽');
  assert.equal(strict.window, '1d');
  assert.equal(strict.list.length, 2, '严格模式只给所选窗口里的模型');
});

test('严格模式下哪怕 0 个也不放宽（交给 UI 提示与放宽入口）', () => {
  const list = models([[3, 20], [40, 50]]);
  const strict = resolveRadarList(list, stateFor('1d', { windowStrict: true }));
  assert.equal(strict.list.length, 0);
  assert.equal(strict.window, '1d');
  assert.equal(strict.widened, false);
  assert.ok(resolveRadarList(list, stateFor('1d')).list.length >= 10, '同一批数据在默认模式下会被放宽');
});

test('autoWidenMin=0 与严格模式都是"不放宽"，但语义标记不同', () => {
  const list = models([[0, 1], [3, 20]]);
  const off = resolveRadarList(list, stateFor('1d', { settings: { autoWidenMin: 0 } }));
  assert.equal(off.widened, false);
  assert.equal(off.strict, false, '关阈值走的是"不放宽"，不是严格模式标记');
  assert.equal(off.list.length, 1);
});

test('严格模式下切换窗口只影响列表，不影响其它筛选', () => {
  const list = models([[0, 2], [3, 20], [40, 50]]);
  list[0].openWeights = true;
  const s = stateFor('1d', { windowStrict: true, filters: { openWeights: true, free: false, vision: false, scored: false, priced: false, minCoverage: 0, minHotness: 0, vendor: null } });
  const r = resolveRadarList(list, s);
  assert.equal(r.list.length, 1);
  assert.equal(r.list[0].key, list[0].key);
});


// ---- 新增 3 天窗口 ----
test('3 天窗口：只收 3 天内的模型，且比 24h 宽、比 7 天窄', () => {
  const DAY2 = 86400000;
  const list = models([[0.5, 4], [2, 6], [5, 9], [20, 12]]);
  const count = (win) => applyFilters(list, stateFor(win), win).length;
  const n1 = count('1d');
  const n3 = count('3d');
  const n7 = count('7d');
  assert.equal(n1, 4);
  assert.equal(n3, 10, '3 天 = 0.5 天内的 4 个 + 2 天前的 6 个');
  assert.equal(n7, 19);
  assert.ok(n1 <= n3 && n3 <= n7, '窗口越大模型越多');
});

test('3 天窗口也能自动放宽到 7 天', () => {
  const list = models([[2, 3], [5, 12]]);
  const loose = resolveRadarList(list, stateFor('3d'));
  assert.equal(loose.requestedWindow, '3d');
  assert.equal(loose.window, '7d', '3 个不足 10 个，放宽到 7 天');
  assert.ok(loose.list.length >= 10);
  const strict = resolveRadarList(list, stateFor('3d', { windowStrict: true }));
  assert.equal(strict.window, '3d');
  assert.equal(strict.list.length, 3);
});

test('发布统计使用北京时间自然日，不将首次抓取、未来日期或超过 30 天的记录计入', () => {
  const now = Date.parse('2026-12-30T16:05:00Z');
  const { bins, open } = releaseSummary([
    { releasedAt:now, openWeights:true },
    { releasedAt:now - 6 * 60000 },
    { releasedAt:now - 29 * DAY },
    { releasedAt:now - 30 * DAY },
    { firstSeen:now, openWeights:true },
    { releasedAt:now + DAY }
  ], now);
  assert.equal(open,2);
  assert.equal(bins.length,30);
  assert.equal(bins[0],1);
  assert.deepEqual(bins.slice(-2),[1,1]);
  assert.equal(bins.reduce((a,b) => a + b, 0),3);
});
