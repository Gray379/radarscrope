import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWatchSnapshot, diffWatch, watchMetrics, watchSummaryLines, DEFAULT_THRESHOLDS } from '../extension/lib/watch.js';

const NOW = Date.UTC(2026, 8, 22);

function mk(key, over) {
  return Object.assign({
    key,
    name: 'Model ' + key,
    vendor: 'openai',
    price: { prompt: 1, completion: 4, blended: 1.75, free: false },
    quality: { arenaElo: 1400, arenaRank: 10, arenaBoards: { text: { cats: { coding: 1410, math: 1390 } } } },
    qualityScore: 0.7,
    valuePct: 60,
    hotness: { score: 50, coverage: 100, parts: [] }
  }, over || {});
}

test('watchMetrics 抽取关键指标并保留分类分', () => {
  const m = watchMetrics(mk('a'));
  assert.equal(m.blended, 1.75);
  assert.equal(m.elo, 1400);
  assert.equal(m.rank, 10);
  assert.equal(m.quality, 0.7);
  assert.deepEqual(m.cats, { coding: 1410, math: 1390 });
  const empty = watchMetrics({ key: 'x', price: {}, quality: {} });
  assert.equal(empty.blended, null);
  assert.equal(empty.elo, null);
  assert.equal(empty.cats, null);
});

test('buildWatchSnapshot 只收关注列表里的模型', () => {
  const list = [mk('a'), mk('b'), mk('c')];
  const snap = buildWatchSnapshot(list, ['a', 'c'], NOW);
  assert.deepEqual(Object.keys(snap.items).sort(), ['a', 'c']);
  assert.equal(snap.at, NOW);
  const all = buildWatchSnapshot(list, [], NOW);
  assert.equal(Object.keys(all.items).length, 3, '空列表=全部');
});

test('diffWatch：价格跌幅超过阈值才报，方向正确', () => {
  const before = buildWatchSnapshot([mk('a')], ['a'], NOW);
  const after = [mk('a', { price: { prompt: 1, completion: 4, blended: 1.4, free: false } })];
  const d = diffWatch(before, after, ['a'], undefined, NOW + 86400000);
  assert.equal(d.changed.length, 1);
  const price = d.changed[0].changes.find(c => c.kind === 'price');
  assert.ok(price, '应有价格变动');
  assert.equal(price.dir, 'down');
  assert.ok(Math.abs(price.pct - (-20)) < 0.01);
  assert.match(price.text, /混合价 ↓20%/);
});

test('diffWatch：小于阈值不报（避免噪声）', () => {
  const before = buildWatchSnapshot([mk('a')], ['a'], NOW);
  const after = [mk('a', { price: { prompt: 1, completion: 4, blended: 1.7, free: false } })];
  const d = diffWatch(before, after, ['a'], undefined, NOW);
  assert.equal(d.changed.length, 0, '3% 的波动不该提醒');
  assert.equal(d.snapshot.items.a.blended, 1.7, '但基准仍会推进');
});

test('diffWatch：Elo / 名次 / 分类分变动', () => {
  const before = buildWatchSnapshot([mk('a')], ['a'], NOW);
  const after = [mk('a', {
    quality: { arenaElo: 1420, arenaRank: 6, arenaBoards: { text: { cats: { coding: 1425, math: 1390 } } } }
  })];
  const d = diffWatch(before, after, ['a'], undefined, NOW);
  const ids = d.changed[0].changes.map(c => c.id);
  assert.ok(ids.includes('elo'), 'Elo +20 应报');
  assert.ok(ids.includes('rank'), '名次 10→6 应报');
  assert.ok(ids.includes('cat.coding'), '编码 +15 应报');
  assert.ok(!ids.includes('cat.math'), '数学没变不该报');
  const elo = d.changed[0].changes.find(c => c.id === 'elo');
  assert.equal(elo.dir, 'up');
  const rank = d.changed[0].changes.find(c => c.id === 'rank');
  assert.equal(rank.dir, 'up', '名次变小=上升');
  assert.match(rank.text, /上升 4 位/);
});

test('diffWatch：首次拿到质量分、首次记录不报变动', () => {
  const bare = mk('a', { qualityScore: null, quality: { arenaElo: null, arenaRank: null } });
  const before = buildWatchSnapshot([bare], ['a'], NOW);
  assert.equal(before.items.a.quality, null);
  const after = [mk('a')];
  const d = diffWatch(before, after, ['a'], undefined, NOW);
  assert.ok(d.changed[0].changes.some(c => c.kind === 'quality'), '第一次有质量分要提示');
  const first = diffWatch(null, after, ['a'], undefined, NOW);
  assert.equal(first.changed.length, 0, '首次没有基准，不该报变动');
  assert.equal(first.prevAt, null);
});

test('diffWatch：新增/移除关注对象可被识别', () => {
  const before = buildWatchSnapshot([mk('a'), mk('b')], ['a', 'b'], NOW);
  const d = diffWatch(before, [mk('a'), mk('c')], ['a', 'b', 'c'], undefined, NOW);
  assert.deepEqual(d.added, ['c']);
  assert.deepEqual(d.removed, ['b']);
});

test('watchSummaryLines 最多给 N 行，便于通知正文', () => {
  const before = buildWatchSnapshot([mk('a'), mk('b'), mk('c'), mk('d')], [], NOW);
  const after = ['a', 'b', 'c', 'd'].map(k => mk(k, { price: { prompt: 1, completion: 4, blended: 1, free: false } }));
  const d = diffWatch(before, after, [], undefined, NOW);
  assert.equal(d.changed.length, 4);
  assert.equal(watchSummaryLines(d, 3).length, 3);
  assert.match(watchSummaryLines(d, 1)[0], /Model a：混合价 ↓/);
  assert.deepEqual(watchSummaryLines({ changed: [] }), []);
});

test('阈值可覆盖，默认值稳定', () => {
  assert.deepEqual(DEFAULT_THRESHOLDS, { pricePct: 5, eloPoints: 5, rankDelta: 3, catPoints: 10 });
  const before = buildWatchSnapshot([mk('a')], ['a'], NOW);
  const after = [mk('a', { price: { prompt: 1, completion: 4, blended: 1.72, free: false } })];
  assert.equal(diffWatch(before, after, ['a'], { pricePct: 1 }, NOW).changed.length, 1, '阈值调低后应报');
  assert.equal(diffWatch(before, after, ['a'], { pricePct: 50 }, NOW).changed.length, 0);
});
