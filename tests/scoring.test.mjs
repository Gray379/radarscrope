import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHotness, qualityScore, scoreAll, recencyScore, HALF_LIFE_DAYS } from '../extension/lib/scoring.js';

const W = { recency: 25, hf: 20, usage: 40, arena: 15 };
const NOW = Date.UTC(2026, 8, 22);

test('新鲜度按半衰期衰减', () => {
  assert.ok(recencyScore(NOW, NOW) > 0.99);
  const half = recencyScore(NOW - HALF_LIFE_DAYS * 86400000, NOW);
  assert.ok(Math.abs(half - 0.5) < 0.01, '一个半衰期应约为 0.5');
  assert.ok(recencyScore(NOW - 30 * 86400000, NOW) < 0.2);
  assert.equal(recencyScore(null, NOW), null);
});

test('缺少数据源时得分下降而不是被抬到满分', () => {
  const poor = computeHotness({ releasedAt: NOW }, W, NOW);
  assert.ok(poor.score <= 25.5, '只有新鲜度时不应超过其权重上限，实际 ' + poor.score);
  assert.equal(poor.coverage, 25);

  const rich = computeHotness({
    releasedAt: NOW,
    popularity: { hfTrending: 900, hfLikes: 5000, orTokens: 2e11 },
    quality: { arenaVotes: 50000, arenaRank: 2 }
  }, W, NOW);
  assert.ok(rich.score > poor.score);
  assert.ok(rich.coverage >= 90);
});

test('热度越高得分越高（单调性）', () => {
  const base = { releasedAt: NOW, popularity: { orTokens: 1e10 } };
  const a = computeHotness({ ...base }, W, NOW).score;
  const b = computeHotness({ ...base, popularity: { orTokens: 5e11 } }, W, NOW).score;
  const c = computeHotness({ ...base, popularity: { orTokens: 5e11 }, quality: { arenaVotes: 100000, arenaRank: 1 } }, W, NOW).score;
  assert.ok(b > a && c > b, [a, b, c].join(' < '));
});

test('质量分优先 AA，其次 LiveBench，再 Arena', () => {
  assert.ok(Math.abs(qualityScore({ quality: { aaIndex: 70 } }) - 1) < 1e-9);
  assert.ok(qualityScore({ quality: { lbAvg: 50 } }) - 0.5 < 1e-9);
  assert.ok(qualityScore({ quality: { arenaElo: 1200 } }) > 0.5);
  assert.equal(qualityScore({ quality: {} }), null);
});

test('scoreAll 计算性价比并归一化', () => {
  const models = [
    { key: 'a', price: { blended: 0.1 }, quality: { aaIndex: 55 }, popularity: {} },
    { key: 'b', price: { blended: 10 }, quality: { aaIndex: 60 }, popularity: {} },
    { key: 'c', price: { blended: null }, quality: { aaIndex: 40 }, popularity: {} }
  ];
  scoreAll(models, { weights: W }, NOW);
  assert.ok(models[0].valuePct > models[1].valuePct, '便宜且质量高 → 性价比分更高');
  assert.equal(models[2].valuePct, null);
  assert.ok(models[0].hotness.score >= 0 && models[0].hotness.score <= 100);
});
