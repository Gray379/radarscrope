import test from 'node:test';
import assert from 'node:assert/strict';
import { niceTicks, median, priceLabel, chartScale, shortModelName } from '../extension/ui/views.js';

test('niceTicks：包含首尾、等分、异常输入不炸', () => {
  assert.deepEqual(niceTicks(0, 100, 4), [0, 25, 50, 75, 100]);
  assert.deepEqual(niceTicks(1460, 1510, 2), [1460, 1485, 1510]);
  assert.deepEqual(niceTicks(5, 5, 4), [5], '上下界相同只给一个刻度');
  assert.deepEqual(niceTicks(NaN, 10, 4), [0]);
  assert.equal(niceTicks(0, 1, 4).length, 5);
});

test('chartScale：百分比指标固定 0-100，Elo 按数据留边并取整十', () => {
  const pct = chartScale([0.12, 0.5, 0.93], 'pct');
  assert.equal(pct.min, 0);
  assert.equal(pct.max, 1);
  assert.deepEqual(pct.fmt(0.5), '50');
  assert.deepEqual(pct.ticks, [0, 0.25, 0.5, 0.75, 1]);

  const elo = chartScale([1477, 1490, 1502.4], 'elo');
  assert.equal(elo.min % 10, 0, '下界对齐到整十');
  assert.equal(elo.max % 10, 0, '上界对齐到整十');
  assert.ok(elo.min < 1477 && elo.max > 1502.4, '两端留出余量');
  assert.equal(elo.fmt(1490.4), '1490');
  assert.equal(elo.ticks.length, 5);
});

test('chartScale：空数据与非数字回退到 0-100', () => {
  for (const input of [[], [null, undefined], ['x', NaN]]) {
    const s = chartScale(input, 'elo');
    assert.equal(s.min, 0);
    assert.equal(s.max, 1);
    assert.equal(s.fmt(0.5), '50');
  }
});

test('priceLabel：小价格保留有效位、大价格取整', () => {
  assert.equal(priceLabel(0.007), '$0.007');
  assert.equal(priceLabel(0.075), '$0.08');
  assert.equal(priceLabel(0.3), '$0.3');
  assert.equal(priceLabel(3.44), '$3.4');
  assert.equal(priceLabel(42.4), '$42');
  assert.equal(priceLabel(null), '');
});

test('median：奇偶长度与空输入', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
  assert.equal(median([1, null, undefined, 3]), 2, '忽略非数字');
});

test('shortModelName：去掉厂商前缀、超长截断', () => {
  assert.equal(shortModelName('Xiaomi: MiMo-V2.6-Pro'), 'MiMo-V2.6-Pro');
  assert.equal(shortModelName('MoonshotAI: Kimi K3'), 'Kimi K3');
  assert.equal(shortModelName('abcdefghijklmnopqrstuvwxyz', 8), 'abcdefg…');
  assert.equal(shortModelName(''), '');
});
