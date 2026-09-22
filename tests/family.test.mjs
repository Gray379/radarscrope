import test from 'node:test';
import assert from 'node:assert/strict';
import { familyKey, groupFamilies, familyLabel, foldStats } from '../extension/lib/family.js';

function mk(key, over) {
  return Object.assign({ key, name: key, vendor: 'alibaba', price: { blended: 1 }, quality: {}, qualityScore: 0.5, hotness: { score: 10 }, releasedAt: Date.UTC(2026, 8, 1) }, over || {});
}

test('familyKey：截到第一个含数字的 token', () => {
  assert.equal(familyKey({ key: 'qwen3-8-27b' }), 'qwen3');
  assert.equal(familyKey({ key: 'qwen3-8-flash-next' }), 'qwen3');
  assert.equal(familyKey({ key: 'claude-opus-4-6' }), 'claude-opus-4');
  assert.equal(familyKey({ key: 'claude-opus-5' }), 'claude-opus-5');
  assert.equal(familyKey({ key: 'gpt-5-2-pro' }), 'gpt-5');
  assert.equal(familyKey({ key: 'deepseek-v4-flash' }), 'deepseek-v4');
  assert.equal(familyKey({ key: 'gpt-oss' }), 'gpt-oss', '没有数字就自己一族');
  assert.equal(familyKey({}), '');
});

test('familyKey：不同代不混在一起', () => {
  assert.notEqual(familyKey({ key: 'claude-opus-4-8' }), familyKey({ key: 'claude-opus-5' }));
  assert.notEqual(familyKey({ key: 'qwen2-5-72b' }), familyKey({ key: 'qwen3-8-27b' }));
  assert.notEqual(familyKey({ key: 'glm-4-7' }), familyKey({ key: 'glm-5-3' }));
});

test('groupFamilies：单成员不成组，成员按热度排序，lead 是热度最高的', () => {
  const models = [
    mk('qwen3-8-27b', { hotness: { score: 40 } }),
    mk('qwen3-8-flash', { hotness: { score: 90 } }),
    mk('solo-model-x', { hotness: { score: 5 } }),
    mk('another-one-2b')
  ];
  const groups = groupFamilies(models);
  assert.equal(groups.length, 1, '只有 qwen3 有两代以上成员');
  assert.equal(groups[0].family, 'qwen3');
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].lead.key, 'qwen3-8-flash', 'lead 取热度最高');
  assert.deepEqual(groups[0].members.map(m => m.key), ['qwen3-8-flash', 'qwen3-8-27b']);
});

test('groupFamilies：价格区间、最佳质量、最佳编码、最新时间', () => {
  const models = [
    mk('glm-5-2', { price: { blended: 2 }, qualityScore: 0.6, quality: { arenaBoards: { text: { cats: { coding: 1400 } } } }, releasedAt: Date.UTC(2026, 1, 1) }),
    mk('glm-5-3', { price: { blended: 0.5 }, qualityScore: 0.75, quality: { arenaBoards: { text: { cats: { coding: 1520 } } } }, releasedAt: Date.UTC(2026, 8, 1) }),
    mk('glm-5-3-air', { price: { blended: null }, qualityScore: 0.7, quality: {}, releasedAt: Date.UTC(2026, 7, 1) })
  ];
  const g = groupFamilies(models)[0];
  assert.equal(g.priceMin, 0.5);
  assert.equal(g.priceMax, 2);
  assert.equal(g.bestQuality.key, 'glm-5-3');
  assert.equal(g.bestCoding.m.key, 'glm-5-3');
  assert.equal(g.bestCoding.c, 1520);
  assert.equal(g.newestAt, Date.UTC(2026, 8, 1));
  assert.equal(g.count, 3);
});

test('familyLabel 用成员名字公共前缀，退化时用家族 key', () => {
  const label = familyLabel([{ name: 'Qwen: Qwen3.8 27B' }, { name: 'Qwen: Qwen3.8 Flash' }], 'qwen3');
  assert.match(label, /Qwen3\.8/);
  assert.equal(familyLabel([], 'qwen3'), 'qwen3');
  assert.equal(familyLabel([{ name: 'X' }], 'fallback-key'), 'fallback-key');
});

test('foldStats 统计折叠收益', () => {
  const models = [mk('qwen3-8-27b'), mk('qwen3-8-flash'), mk('glm-5-2'), mk('glm-5-3'), mk('solo-abc')];
  const s = foldStats(models);
  assert.equal(s.total, 5);
  assert.equal(s.families, 2);
  assert.equal(s.folded, 4);
  assert.equal(s.saved, 2, '5 行折叠成 3 行 = 省 2 行');
});
