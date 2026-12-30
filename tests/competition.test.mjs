import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seeds, basePrefs, feeds } from '../extension/competition/catalog.js';
import {
  tags,
  csv,
  fromCSV,
  parsePage,
  detail,
  day,
  delta,
  validDate,
  phase,
  reminders,
  key,
  time,
  url,
  classifyChange,
  noticeDates
} from '../extension/competition/logic.js';
const fixture =
  'contest_no,title,summary,organizer,format,status,registration_deadline_utc,submission_deadline_utc,who_can_enter,official_url,tags\r\nX1,"Object detection, real time","Compare accuracy, speed",Uni,Leaderboard,open,,2027-01-15T10:00:00Z,Open,https://example.com/test,Agent';
const user = () => ({ prefs: basePrefs, saved: {}, hide: {}, done: {}, follows: { sw: true } });
test('UTC times and calendar day borders', () => {
  assert.equal(day(Date.parse('2026-12-31T16:01Z')), '2027-01-01');
  assert.equal(delta('2027-01-02', Date.parse('2026-12-31T16:01Z')), 1);
  assert(validDate('2028-02-29'));
  assert(!validDate('2027-02-29'));
  assert(!validDate('2027-02-22T25:10'));
});
test('CSV commas, UTF-8 BOM, UTC dates and labels', () => {
  assert.equal(csv('\uFEFF' + fixture)[0].title, 'Object detection, real time');
  const r = fromCSV(fixture, Date.parse('2026-12-31'))[0];
  assert.deepEqual(r.events, [['提交', '2027-01-15T18:00']]);
  assert.deepEqual(r.tags, ['通用视觉', 'Agent']);
  assert.equal(fromCSV(fixture, time('2027-01-16')).length, 0);
  assert.throws(() => csv('error'));
});
test('summaries never override curated sources', () => {
  assert.deepEqual(fromCSV(fixture.replace('example.com', 'www.swcontest.com.cn'), time('2026-12-31')), []);
});
test('one reminder per group, stage and day, independent completion', () => {
  const u = user(),
    now = time('2027-01-08T09:30');
  const list = reminders(seeds, u, now);
  assert.equal(list.length, 2);
  assert.equal(new Set(list.map((n) => n.id)).size, 2);
  u.done[key(seeds[0], seeds[0].events[0])] = true;
  assert.equal(reminders(seeds, u, now).length, 1);
  assert.equal(reminders(seeds, u, time('2027-01-15T18:01')).length, 0);
  assert.equal(reminders(seeds, u, time('2027-01-02')).length, 1);
});
test('deadline changes regenerate reminder keys', () => {
  const r = seeds[0],
    r2 = { ...r, events: [['报名', '2027-01-14T12:00']] };
  assert.equal(classifyChange(r2, r), '有更新');
  assert.notEqual(key(r, r.events[0]), key(r2, r2.events[0]));
  assert.equal(classifyChange(r, { ...r, heat: 2345 }), '');
});
test('registration, submission and unannounced stages', () => {
  const r = seeds.find((r) => r.series === 'bme');
  assert.equal(phase(r, user(), time('2027-01-01')), '即将开放');
  assert.equal(phase(r, user(), time('2027-03-09')), '报名已止');
  assert.equal(phase(r, user(), time('2027-04-10')), '已结束');
  assert.equal(phase(seeds[1], user()), '命题已发');
});
test('parse CPIPC bulletin with relative link, mixed edition date', () => {
  const a =
    '<a href="cw/contestNews/detail/6/demo?page=1" title="第二十二届图像复原命题发布"><div class="day foo">2</div><div class="date foo">2027-03</div></a>';
  const r = parsePage('ed', a + a, feeds.ed[1]);
  assert.equal(r.length, 1);
  assert.equal(r[0].date, '2027-03-02');
  assert.equal(r[0].url, 'https://cpipc.acge.org.cn/cw/contestNews/detail/6/demo?page=0');
  assert.throws(() => parsePage('ed', '<html>login</html>', feeds.ed[1]));
  assert.equal(
    detail(
      '<span>阅读次数：5,123</span><div class="articleContent">这是关于报名日期的通知和正式的比赛规则。</div>'
    ).views,
    5123
  );
});
test('avoid confusing launch meetings, partial years or invalid dates for registration', () => {
  const text =
    '会议报名截止时间为2027年1月16日18:00。报名截止时间：2027年2月5日18:00。作品提交截止时间为2027年3月6日。';
  assert.deepEqual(noticeDates(text), [
    ['报名', '2027-02-05T18:00'],
    ['作品提交', '2027-03-06']
  ]);
  assert.deepEqual(noticeDates('报名截止时间7月8日。报名截止时间为2027年2月29日。'), []);
});
test('avoid unwanted protocols and unrelated keywords', () => {
  assert.equal(url('javascript:alert(1)'), '');
  assert.equal(url('data:text/html,hi'), '');
  assert.deepEqual(tags('Division II'), []);
  assert(tags('视觉智能体 RAG').includes('Agent'));
});
test('school sources extract same-origin public notices only', () => {
  const r = parsePage(
    'school',
    '<a href="/p">视觉算法大赛</a><a href="https://outside.example/">校赛</a>',
    'https://test.edu.cn/list/'
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].url, 'https://test.edu.cn/p');
});

import { domestic, extraTopics, graduateFeeds } from '../extension/competition/domestic.js';
import { preferences, series, topics } from '../extension/competition/catalog.js';
import { records, domesticEntry, points, ended, rules } from '../extension/competition/logic.js';

test('domestic series have evidence and no inferred dates or reminders', () => {
  const u = user();
  u.follows = Object.fromEntries(domestic.map((r) => [r.series, true]));
  assert.equal(new Set(domestic.map((r) => r.id)).size, 10);
  const guides = records({}, u).filter((r) => r.guide);
  assert.equal(guides.length, 10);
  for (const r of guides) {
    assert.equal(series[r.series], r.name);
    assert(r.proof && r.team && r.cost && r.tags.every((t) => topics.includes(t)));
    assert.equal(new URL(r.url).protocol, 'https:');
    assert.deepEqual(r.events, []);
    assert(domesticEntry(r));
  }
  assert.deepEqual(reminders(guides, u, time('2027-01-01')), []);
});
test('a school deadline triggers reminders without expiring an evergreen guide', () => {
  const u = user(),
    r = domestic.find((r) => r.series === 'math');
  u.extra = { [r.id]: [['校内选拔', '2027-01-15']] };
  assert.equal(reminders([r], u, time('2027-01-11')).length, 0);
  u.follows.math = true;
  assert.equal(reminders([r], u, time('2027-01-11')).length, 1);
  assert.equal(ended(r, u, time('2027-01-16')), false);
  assert.equal(reminders([r], u, time('2027-01-16')).length, 0);
});
test('only legacy preferences gain new areas and deselection survives reload', () => {
  const old = { topics: ['Agent'], muted: ['feed'] };
  const migrated = preferences(old);
  assert.deepEqual(migrated.topics, ['Agent', ...extraTopics]);
  assert.deepEqual(migrated.muted, old.muted);
  assert.deepEqual(preferences({ ...migrated, topics: ['Agent'] }).topics, ['Agent']);
  assert.deepEqual(old.topics, ['Agent']);
});
test('graduate announcements stay with their own contest and inherit tags', () => {
  assert.equal(Object.keys(graduateFeeds).length, 5);
  const link = (id, title) =>
    '<a href="cw/contestNews/detail/' +
    id +
    '/demo?page=1" title="' +
    title +
    '"><div class="day foo">2</div><div class="date foo">2027-03</div></a>';
  for (const r of domestic.filter((x) => x.cpId)) {
    const rows = parsePage(
      r.series,
      link('6', '其他竞赛通知') + link(r.cpId, '获奖名单通知') + link(r.cpId, '2027年参赛邀请函'),
      feeds[r.series][1]
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].series, r.series);
    assert.equal(rows[0].date, '2027-03-02');
    assert.deepEqual(rows[0].tags, r.tags);
    assert(rows[0].pending && rows[0].priority);
    assert.equal(rows[0].events, undefined);
  }
});
test('expanded topic rules and domestic priority work with non-algorithm entries', () => {
  assert.equal(rules.length, topics.length);
  for (const [title, topic] of [
    ['研数赛', '数学建模'],
    ['市调大赛', '商业调研'],
    ['统计建模', '统计分析'],
    ['工程实践', '工程设计'],
    ['挑战杯', '创新创业'],
    ['操作系统', '开源系统']
  ])
    assert(tags(title).includes(topic));
  const open = { series: 'feed', tags: ['通用视觉'], aud: '公开赛' };
  assert(!domesticEntry(open));
  assert(!domesticEntry({ series: 'yolo' }));
  assert(points(domestic[0], user()) > points(open, user()));
});

test('campus calls for early projects include common abbreviations and exclude results', () => {
  const rows = parsePage(
    'school',
    '<a href="/p">挑战杯项目征集</a><a href="/m">研数赛报名通知</a><a href="/x">挑战杯获奖公示</a>',
    'https://test.edu.cn/list/'
  );
  assert.deepEqual(rows.map((r) => r.tags), [['创新创业'], ['数学建模']]);
});
