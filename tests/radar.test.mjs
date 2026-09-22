import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFilters, resolveRadarList, WIDEN_STEPS, autoWidenMin } from '../extension/ui/views.js';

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

test('24h 窗口的放宽阶梯是 7d → 30d → 90d → all', () => {
  assert.deepEqual(WIDEN_STEPS['1d'], ['7d', '30d', '90d', 'all']);
  const list = models([[0.2, 1], [3, 11], [400, 5]]);
  const r = resolveRadarList(list, state({ window: '1d' }));
  assert.equal(r.window, '7d');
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
