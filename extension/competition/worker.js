import { isGraduateSource, sourceTags } from './domestic.js';
import { preferences, feeds, seeds } from './catalog.js';
import {
  day,
  delta,
  todo,
  records,
  reminders,
  hash,
  detail,
  parsePage,
  fromCSV,
  csv,
  classifyChange,
  followed,
  tags,
  noticeDates,
  HOUR,
  DAY
} from './logic.js';
import { paintBadge as badge } from '../background/radars.js';
const store = chrome.storage.local;
const sources = (p) => ({ ...feeds, ...(p.schoolUrl ? { school: ['校内通知', p.schoolUrl] } : {}) });
async function prefs() {
  const { user = {} } = await store.get('user');
  return { saved: {}, hide: {}, done: {}, follows: {}, ...user, prefs: preferences(user.prefs) };
}
let session = new AbortController();
async function getText(link) {
  const r = await fetch(link, {
    credentials: 'omit',
    cache: 'no-cache',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([session.signal, AbortSignal.timeout(21000)])
  });
  if (!r.ok) throw Error('HTTP ' + r.status);
  if (Number(r.headers.get('content-length')) > 5000000) throw Error('文件过大');
  const bytes = await r.arrayBuffer();
  if (bytes.byteLength > 5000000) throw Error('文件过大');
  return new TextDecoder(/gbk|gb2312/i.test(r.headers.get('content-type')) ? 'gb18030' : 'utf-8').decode(bytes);
}
function fail(e) {
  return /timeout|aborted/i.test(e.message)
    ? '请求超时'
    : /fetch/i.test(e.message)
      ? '网络或权限异常'
      : e.message.slice(0, 55);
}
function fresh(r) {
  if (r.kind !== '公告') return true;
  if (r.date && delta(r.date) < -60) return false;
  if (/拟授予|晋级|成绩|评阅|总决赛|获奖|参赛TIPS|用AI和创意|Award List|赛事回顾|闭幕|已结束/i.test(r.title))
    return false;
  if (
    /第八届|8th Global Campus|第九届（2026）|第二十一届|2026AIC/.test(r.title) &&
    ['ai', 'ed', 'c4', 'aic'].includes(r.series)
  )
    return false;
  return true;
}
function saveHeat(db, r, views) {
  if (!views) return;
  const k = r.series === 'ed' && r.id.startsWith('ed-') && r.id !== 'ed-mw' && r.group === 'ed22' ? 'ed22' : r.id;
  const history = (db.heat[k] || []).filter((x) => x.day !== day()).slice(-28);
  db.heat[k] = [...history, { day: day(), n: views }];
}
async function fetchSource(k, link, db, u) {
  const html = await getText(link);
  const list = k === 'feed' ? fromCSV(html) : parsePage(k, html, link);
  const rows = list.filter(fresh);
  if (k === 'feed' && !rows.length) throw Error('未读到可用清单');
  const pending = [];
  if (isGraduateSource(k)) {
    for (const row of rows.slice(0, 6)) {
      if (row.id === 'ed-mw' && db.body[row.id] && day(db.body[row.id].at) === day()) continue;
      if (db.body[row.id] && Date.now() - db.body[row.id].at < 6 * HOUR && !followed(row, u)) continue;
      pending.push(row);
    }
  }
  const notes = [];
  if (k === 'feed') {
    // An aggregate can flag a discrepancy. Never let it silently move an official deadline.
    const sw = csv(html).find((x) => x.contest_no === 'AIC-264' && x.official_url?.includes('swcontest.com.cn'));
    const cutoff = Date.parse(sw?.submission_deadline_utc);
    const expected = Date.parse(seeds[0].events[0][1] + '+08:00');
    if (cutoff && cutoff !== expected && db.swSignal !== cutoff) {
      db.swSignal = cutoff;
      for (const item of seeds.filter((s) => s.series === 'sw')) db.changes[item.id] = { review: true };
      notes.push({ card: 'sw-video', text: '软件创新大赛 · 第三方日期与原通知不一致，请查官网' });
    }
  }
  for (const r of rows) {
    if (r.kind !== '公告') continue;
    const prev = db.live[r.id];
    if (prev?.suffix) {
      r.events = prev.events;
      r.tags = prev.tags;
      r.suffix = prev.suffix;
      r.desc = prev.desc;
    } else r.events = noticeDates(r.desc);
  }
  // Detail failures never erase an existing result or block the list.
  for (const row of pending.slice(0, 3)) {
    try {
      const d = detail(await getText(row.url)),
        sig = hash(d.body),
        prev = db.body[row.id];
      saveHeat(db, row, d.views);
      db.body[row.id] = { at: Date.now(), sig };
      if (row.kind === '公告') {
        row.tags = sourceTags(k, tags(row.title + ' ' + d.body.slice(0, 5500)));
        row.events = noticeDates(d.body);
        row.desc = d.body.slice(0, 150);
        row.suffix = sig;
      } else if (prev && sig !== prev.sig) {
        for (const item of seeds.filter((s) => s.url === row.url)) db.changes[item.id] = { review: true };
        notes.push({ card: row.id, text: row.title + ' · 官方正文变化，请重新核对要求' });
      }
    } catch (e) {
      notes.push({ warning: '部分详情未读到 · ' + fail(e) });
    }
  }
  return { rows, notes };
}
async function deliver(notes = []) {
  const u = await prefs(),
    { db = {}, sent = [], messages = [] } = await store.get(['db', 'sent', 'messages']);
  if (session.signal.aborted) return;
  const alarms = reminders(records(db, u), u).filter((n) => !sent.includes(n.id));
  const items = [...alarms, ...notes].map((n) => ({ ...n, at: Date.now() }));
  if (!items.length) return badge();
  await store.set({
    sent: [...sent, ...alarms.map((n) => n.id)].slice(-2000),
    messages: [...items, ...messages].slice(0, 120)
  });
  await badge();
  if (!session.signal.aborted && u.prefs.notify) {
    const show = items.filter((m) => !m.quiet);
    if (show.length)
      await chrome.notifications
        .create('competition-' + Date.now(), {
          type: 'basic',
          iconUrl: 'competition/icon128.png',
          title: show.length === 1 ? '竞赛雷达' : '竞赛雷达 · ' + show.length + ' 条新动态',
          message: show
            .slice(0, 3)
            .map((n) => n.text)
            .join(' / ')
            .slice(0, 180)
        })
        .catch(() => {});
  }
}
function merge(db, k, batch, u, notes) {
  const old = db.health[k],
    now = Date.now(),
    freshIds = new Set();
  for (const n of batch.notes) if (!n.warning) notes.push(n);
  for (const row of batch.rows) {
    if (seeds.some((r) => r.id === row.id)) continue;
    freshIds.add(row.id);
    const prev = db.live[row.id];
    if (prev?.suffix && !row.suffix) {
      row.suffix = prev.suffix;
      row.desc = prev.desc;
      row.tags = prev.tags;
    }
    const change = classifyChange(row, prev);
    const isNew = !prev;
    const track = followed(row, u);
    const relevant = row.tags.some((t) => u.prefs.topics.includes(t));
    const trusted = row.native && (row.priority || relevant);
    db.live[row.id] = {
      ...row,
      source: k,
      last: now,
      first: prev?.first || now,
      changed: change ? now : prev.changed,
      ...(prev && change
        ? { before: prev.events || [], was: prev.desc, review: true }
        : prev?.review
          ? { review: true, before: prev.before, was: prev.was }
          : {})
    };
    if (!change || !old?.ok || u.hide[row.id]) continue;
    if (track || trusted || relevant) {
      const quiet = !(track || trusted || (relevant && u.prefs.open));
      const dates = (a) => (a || []).map((x) => x[1].replace('T', ' ')).join(' / ');
      const moved = prev && dates(prev.events) !== dates(row.events);
      notes.push({
        text:
          change +
          ' · ' +
          row.title +
          (moved ? ' · ' + (dates(prev.events) || '未知') + ' → ' + (dates(row.events) || '待核实') : ''),
        card: row.id,
        quiet
      });
    }
  }
  for (const [id, r] of Object.entries(db.live)) {
    if (r.source !== k || freshIds.has(id)) continue;
    if (k === 'feed' || k === 'aic') {
      if (followed(r, u)) {
        if (!r.missing) notes.push({ text: '来源不再列出 · ' + r.title + '，请核验赛程', card: id });
        db.live[id] = { ...r, missing: true, review: true };
      } else delete db.live[id];
    } else if (now - r.last > 60 * DAY && !followed(r, u)) delete db.live[id];
  }
  const warning = batch.notes.find((n) => n.warning)?.warning;
  db.health[k] = { ok: now, at: now, count: batch.rows.length, warning, failures: 0 };
}
let inflight;
async function update(force = '', alertsOnly = false) {
  const u = await prefs();
  const { db = { live: {}, health: {}, heat: {}, changes: {}, body: {} } } = await store.get('db');
  if (alertsOnly) return deliver();
  const notes = [],
    now = Date.now(),
    month = Number(day().slice(5, 7));
  const fast =
    (month >= 3 && month <= 8) ||
    records(db, u).some((r) => followed(r, u) && todo(r, u).some((e) => delta(e[1]) <= 14));
  const jobs = Object.entries(sources(u.prefs)).filter(([k, [, link]]) => {
    const status = db.health[k];
    if (u.prefs.muted.includes(k)) return false;
    if (k === 'school' && link !== db.school) {
      db.school = link;
      delete db.health.school;
      for (const [id, r] of Object.entries(db.live)) if (r.source === 'school') delete db.live[id];
      return true;
    }
    if (force) return force === 'all' || force === k;
    const hrs = status?.error ? Math.min(24, 2 ** (status.failures - 1)) : k === 'feed' ? 24 : fast ? 2 : 6;
    return !status || now - status.at >= HOUR * hrs;
  });
  if (!jobs.length) return deliver();
  await store.set({ checking: Date.now() });
  try {
    const lanes = Array.from({ length: 3 }, async () => {
      while (jobs.length && !session.signal.aborted) {
        const [k, [name, link]] = jobs.shift();
        // Keep long chains of network work resumable even if the service worker stops.
        try {
          const batch = await fetchSource(k, link, db, u);
          if (session.signal.aborted) return;
          merge(db, k, batch, u, notes);
        } catch (e) {
          if (session.signal.aborted) return;
          const prev = db.health[k] || {},
            failures = (prev.failures || 0) + 1;
          db.health[k] = { ...prev, at: Date.now(), error: fail(e), failures };
          if (failures === 2) notes.push({ text: name + ' · 连续两次未能检查，已保留旧记录' });
        }
        await store.set({ db });
      }
    });
    await Promise.all(lanes);
    if (session.signal.aborted) return;
    await store.set({ db });
    await deliver(notes);
  } finally {
    await store.set({ checking: 0 });
  }
}
export async function stopCompetition() {
  session.abort();
  await inflight?.catch(() => {});
  await store.set({ checking: 0 });
}
export function resumeCompetition() {
  if (session.signal.aborted) session = new AbortController();
}
export function runCompetition(action = 'wake', source) {
  if (session.signal.aborted) return Promise.resolve();
  if (action === 'read') return badge();
  if (inflight) {
    if (action === 'prefs') return inflight.then(() => runCompetition('prefs'));
    if (action === 'check') return inflight.then(() => runCompetition(action, source));
    return inflight;
  }
  inflight = update(action === 'check' ? source || 'all' : '', action === 'prefs').finally(() => {
    inflight = undefined;
  });
  return inflight;
}
