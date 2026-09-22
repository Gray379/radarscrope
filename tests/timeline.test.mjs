import test from 'node:test';
import assert from 'node:assert/strict';
import { startOfWeek, startOfMonth, periodKey, periodLabel, groupByPeriod, isoWeek } from '../extension/lib/timeline.js';

const DAY = 86400000;

test('startOfWeek 默认周一起算', () => {
  const wed = Date.UTC(2026, 8, 16); // 2026-09-16 是周三
  const start = startOfWeek(wed);
  assert.equal(new Date(start).getUTCDay(), 1, '应回到周一');
  assert.equal(start, Date.UTC(2026, 8, 14));
  assert.equal(startOfWeek(Date.UTC(2026, 8, 14)), Date.UTC(2026, 8, 14), '周一自己不变');
  assert.equal(startOfWeek(Date.UTC(2026, 8, 20)), Date.UTC(2026, 8, 14), '周日仍属同一周（周一起算）');
});

test('startOfMonth 与 periodKey / periodLabel', () => {
  assert.equal(startOfMonth(Date.UTC(2026, 8, 16)), Date.UTC(2026, 8, 1));
  assert.match(periodKey(Date.UTC(2026, 8, 16), 'week'), /^2026-W3\d$/);
  assert.equal(periodKey(Date.UTC(2026, 8, 16), 'month'), '2026-09');
  assert.equal(periodLabel(Date.UTC(2026, 8, 1), 'month'), '2026年9月');
  assert.equal(periodLabel(Date.UTC(2026, 8, 14), 'week', Date.UTC(2026, 8, 20)), '9月14日 – 9月20日');
});

test('isoWeek 跨年边界不炸', () => {
  const w = isoWeek(Date.UTC(2026, 0, 1));
  assert.ok(w.week >= 1 && w.week <= 53);
  assert.equal(isoWeek(Date.UTC(2026, 0, 5)).week, 2, '2026-01-05 是第 2 周');
});

test('groupByPeriod：按周分桶、倒序、只取 span 个', () => {
  const now = Date.UTC(2026, 8, 22);
  const models = [];
  for (let i = 0; i < 30; i += 1) {
    models.push({ key: 'm' + i, name: 'M' + i, vendor: i % 2 ? 'openai' : 'qwen', releasedAt: now - i * 3 * DAY, hotness: { score: 100 - i } });
  }
  const r = groupByPeriod(models, { unit: 'week', span: 4, now });
  assert.equal(r.periods.length, 4);
  assert.equal(r.total, r.periods.reduce((n, p) => n + p.count, 0));
  for (let i = 1; i < r.periods.length; i += 1) {
    assert.ok(r.periods[i - 1].start > r.periods[i].start, '周期按新到旧');
  }
  const first = r.periods[0];
  assert.ok(first.count >= 1);
  assert.ok(first.models[0].hotness.score >= first.models[first.models.length - 1].hotness.score, '期内按热度排序');
  assert.equal(first.maxHotness, first.models[0].hotness.score);
  assert.ok(r.topVendors.length >= 1 && r.topVendors[0].count >= r.topVendors[r.topVendors.length - 1].count);
  assert.ok(r.maxCount >= first.count);
});

test('groupByPeriod：按月分桶、跳过没有日期的模型、空输入不炸', () => {
  const now = Date.UTC(2026, 8, 22);
  const models = [
    { key: 'a', vendor: 'openai', releasedAt: Date.UTC(2026, 8, 3), hotness: { score: 5 } },
    { key: 'b', vendor: 'openai', releasedAt: Date.UTC(2026, 7, 3), hotness: { score: 9 } },
    { key: 'c', vendor: 'qwen', releasedAt: null, firstSeen: null }
  ];
  const r = groupByPeriod(models, { unit: 'month', span: 12, now });
  assert.equal(r.periods.length, 2);
  assert.equal(r.total, 2, '没有日期的模型不参与');
  assert.equal(r.periods[0].label, '2026年9月');
  assert.equal(r.periods[1].label, '2026年8月');
  const empty = groupByPeriod([], { now });
  assert.deepEqual(empty.periods, []);
  assert.equal(empty.total, 0);
  assert.equal(empty.busiest, null);
});

test('groupByPeriod：开放权重计数与厂商统计', () => {
  const now = Date.UTC(2026, 8, 22);
  const models = [
    { key: 'a', vendor: 'meta', openWeights: true, releasedAt: now - DAY },
    { key: 'b', vendor: 'meta', openWeights: false, releasedAt: now - DAY },
    { key: 'c', vendor: 'openai', openWeights: false, releasedAt: now - 2 * DAY }
  ];
  const r = groupByPeriod(models, { unit: 'week', span: 4, now });
  assert.equal(r.periods[0].openCount, 1);
  assert.equal(r.topVendors[0].vendor, 'meta');
  assert.equal(r.topVendors[0].count, 2);
  assert.equal(r.busiest.count, 2);
});
