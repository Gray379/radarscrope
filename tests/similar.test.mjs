import test from 'node:test';
import assert from 'node:assert/strict';
import { alternatives, altReason } from '../extension/lib/similar.js';

function mk(key, price, quality, vendor) {
  return { key, name: key, vendor: vendor || 'openai', price: { prompt: price, completion: price, blended: price, free: false }, qualityScore: quality };
}

test('alternatives：找出同能力更便宜与同价位更强', () => {
  const me = mk('me', 10, 0.7);
  const pool = [me, mk('cheap-same', 5, 0.68), mk('cheap-worse', 1, 0.3), mk('strong-same', 11, 0.8), mk('strong-expensive', 40, 0.95)];
  const r = alternatives(me, pool);
  assert.deepEqual(r.cheaper.map(x => x.model.key), ['cheap-same'], '只有质量不掉太多的便宜货才算替代');
  assert.deepEqual(r.stronger.map(x => x.model.key), ['strong-same'], '同价位区间内更强的才算');
  assert.ok(r.cheaper[0].savePct > 49 && r.cheaper[0].savePct < 51);
});

test('alternatives：跨厂商一起比，按收益排序取前 N', () => {
  const me = mk('me', 10, 0.6, 'openai');
  const pool = [me, mk('a', 8, 0.65, 'anthropic'), mk('b', 5, 0.62, 'google'), mk('c', 3, 0.61, 'meta')];
  const r = alternatives(me, pool, { limit: 2 });
  assert.equal(r.cheaper.length, 2);
  assert.equal(r.cheaper[0].model.key, 'c', '省得最多排最前');
  assert.equal(r.cheaper[1].model.key, 'b');
});

test('alternatives：缺少价格或质量时给出原因而不是乱推荐', () => {
  const noQuality = { key: 'q', name: 'q', vendor: 'x', price: { blended: 3 }, qualityScore: null };
  const r1 = alternatives(noQuality, [mk('a', 1, 0.9)]);
  assert.equal(r1.cheaper.length + r1.stronger.length, 0);
  assert.match(r1.reason, /质量分/);
  const noPrice = { key: 'p', name: 'p', vendor: 'x', price: { blended: null }, qualityScore: 0.5 };
  const r2 = alternatives(noPrice, [mk('a', 1, 0.9)]);
  assert.match(r2.reason, /价格/);
});

test('alternatives：从不把自己算成替代，也不重复', () => {
  const me = mk('me', 10, 0.7);
  const r = alternatives(me, [me, mk('me', 10, 0.7)]);
  const keys = [...r.cheaper, ...r.stronger].map(x => x.model.key);
  assert.ok(!keys.includes('me'));
});

test('altReason 文案：省多少 + 质量差 / 质量高多少 + 价格差', () => {
  const me = mk('me', 10, 0.7);
  const r = alternatives(me, [me, mk('cheap', 5, 0.7), mk('strong', 11, 0.8)]);
  const cheapText = altReason('cheaper', r.cheaper[0], r.self);
  assert.match(cheapText, /省 50%/);
  assert.match(cheapText, /质量持平/);
  const strongText = altReason('stronger', r.stronger[0], r.self);
  assert.match(strongText, /质量高 10 分/);
  assert.match(strongText, /贵 1\.00 美元\/1M/);
});
