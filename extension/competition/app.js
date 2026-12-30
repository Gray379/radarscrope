import { topics, seeds, STAMP, preferences, series, feeds, watches, career } from './catalog.js';
import {
  tags,
  domesticEntry,
  day,
  delta,
  time,
  key,
  group,
  events,
  todo,
  done,
  ended,
  followed,
  records,
  points,
  phase,
  validDate,
  url
} from './logic.js';
const $ = (s) => document.querySelector(s),
  store = chrome.storage.local,
  dialog = $('dialog');
const paths = {
  home: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  camera:
    'M5 6h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3M9 19v3m6-3v3',
  robot:
    'M7 7h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM12 7V3M10 3h4M2 12v3m20-3v3M9 12v3m6-3v3',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2M11 18h2M10 5h4',
  trophy: 'M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 6 5 6m11-6h4q0 6-5 6M12 15v5m-5 1h10',
  find: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 8l-2 6-6 2 2-6z',
  save: 'M6 3h12v18l-6-4-6 4z',
  watch: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
  inbox: 'M6 10a6 6 0 1 1 12 0c0 6 3 6 3 7H3c0-1 3-1 3-7M10 21h4',
  prefs: 'M3 6h8m4 0h6M3 17h3m5 0h10M15 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  check: 'M21 4v6h-6M3 20v-6h6M21 10A9 9 0 0 0 5 6M3 14a9 9 0 0 0 16 4',
  plus: 'M5 12h14M12 5v14',
  close: 'M5 5l14 14M19 5L5 19',
  expand: 'M14 3h7v7m0-7L10 14M9 5H4v15h15v-6',
  next: 'M4 12h16m-6-6 6 6-6 6',
  search: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  cal: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5h3'
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k] || paths.watch}"/></svg>`;
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const btn = (a, t, id = '', cls = 'btn') =>
  `<button type="button" class="${cls}" data-a="${a}" data-id="${esc(id)}">${t}</button>`;
const ico = (a, k, t, id = '', cls = '') =>
  `<button type="button" title="${t}" aria-label="${t}" class="icon ${cls}" data-a="${a}" data-id="${esc(id)}">${icon(k)}</button>`;
const link = (s, l) =>
  url(l) ? `<a target="_blank" rel="noopener noreferrer" href="${esc(l)}">${esc(s)} ↗</a>` : '';
const pill = (s, c = '') => `<span class="pill ${c}">${esc(s)}</span>`;
const nav = { home: '精选', find: '发现', save: '收藏', watch: '系列', inbox: '动态', prefs: '设置' };
const titles = {
  home: '精选赛题',
  find: '发现竞赛',
  save: '我的收藏',
  watch: '系列追踪',
  inbox: '更新动态',
  prefs: '偏好与来源'
};
const fmt = (t) => (t ? new Date(t + 28800000).toISOString().slice(5, 16).replace('T', ' ') : '尚未成功');
const pretty = (s) => s.slice(5).replace('-', '/').replace('T', ' ');
const foot = (r) => series[r.series] || '竞赛';
const label = (r) => (r.series === 'feed' ? r.edition : foot(r));
let u,
  db,
  list,
  all,
  checking,
  msgs = [],
  unread = 0,
  toastTimer,
  screen = nav[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
let f = {};
function reset() {
  f = {
    q: '',
    tag: '全部',
    domestic: false,
    expanded: false,
    type: '赛制',
    aud: '全部资格',
    sort: '综合推荐',
    count: 24,
    history: false
  };
}
reset();
function toast(t) {
  const box = $('#toast');
  box.hidden = false;
  box.textContent = t;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 2700);
}
function message(action, source) {
  return chrome.runtime.sendMessage({ type: 'competition', action, source }).then((r) => {
    if (r?.error) toast(r.error);
    return r;
  });
}
async function load() {
  const s = await store.get(['user', 'db', 'messages', 'readAt', 'checking']);
  u = {
    saved: {},
    hide: {},
    done: {},
    extra: {},
    custom: [],
    follows: {},
    ...s.user,
    prefs: preferences(s.user?.prefs)
  };
  db = s.db || { live: {}, health: {} };
  checking = Date.now() - s.checking < 200000;
  msgs = s.messages || [];
  unread = msgs.filter((n) => n.at > (s.readAt || 0)).length;
  all = records(db, u).map((r) => ({ ...r, star: !!u.star?.[r.id] }));
  list = all.filter(
    (r) =>
      !u.hide[r.id] &&
      !u.prefs.muted.includes(r.source) &&
      (r.source !== 'school' || (u.prefs.schoolUrl && db.school === u.prefs.schoolUrl))
  );
}
async function persist(alerts = false) {
  await store.set({ user: u });
  if (alerts) message('prefs');
  await refresh();
}
async function refresh() {
  await load();
  if (screen === 'prefs' && $('#school')?.matches(':focus-within')) return;
  render();
}
function status() {
  const checks = Object.entries(db.health)
    .filter(([k]) => !u.prefs.muted.includes(k) && (k !== 'school' || u.prefs.schoolUrl))
    .map(([, v]) => v);
  const n = checks.filter((s) => s.error || s.warning).length,
    t = Math.max(0, ...checks.map((x) => x.at));
  return `<span class="ping"><i class="dot ${checking ? 'busy' : n || !t ? 'bad' : ''}"></i>${checking ? '检查中…' : !t ? '尚未检查' : n ? n + ' 个来源待检查' : '更新于 ' + fmt(t)}</span>`;
}
function go(name) {
  screen = name;
  history.replaceState(null, '', '#' + name);
  parent.history.replaceState(null, '', '#competition/' + name);
  reset();
  dialog.close();
  render();
  window.scrollTo(0, 0);
}
function options(k, choices) {
  return `<select data-f="${k}" aria-label="${choices[0]}">${choices.map((v) => `<option ${f[k] === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
}
function topicOptions() {
  const first = ['全部', '通用视觉', '数学建模', '工程设计', '多模态', 'Agent', '统计分析', '创新创业'];
  const visible = f.expanded
    ? first.concat(topics.filter((t) => !first.includes(t)))
    : [...new Set([...first, f.tag])];
  return (
    visible.map((t) => btn('filter', t, t, 'chip ' + (t === f.tag ? 'on' : ''))).join('') +
    btn('directions', f.expanded ? '收起 −' : '更多方向 ＋', '', 'chip directions')
  );
}
function render() {
  $('nav').innerHTML = Object.entries(nav)
    .map(([k, n]) =>
      btn(
        'nav',
        icon(k) +
          '<span class="wide">' +
          titles[k] +
          '</span><span class="compact">' +
          n +
          '</span>' +
          (k === 'inbox' && unread ? ' <b>' + unread + '</b>' : ''),
        k,
        k === screen ? 'on' : ''
      )
    )
    .join('');
  $('#side').innerHTML =
    '本地版 · v' +
    chrome.runtime.getManifest().version +
    '<br>北京时间 UTC+8<br>' +
    btn('nav', '查看采集状态', 'prefs', '');
  $('header').innerHTML =
    `<div class="heading"><h1>${titles[screen]}</h1><button data-a="status">${status()}</button></div><div class="end">${ico('add', 'plus', '手动收录', '', 'white')}${ico('sync', 'check', '刷新来源', '', 'white ' + (checking ? 'spin' : ''))}${ico('expand', 'expand', '打开完整看板', '', 'white expand')}</div>`;
  const controls = ['home', 'find', 'save'].includes(screen);
  $('#tools').innerHTML = controls
    ? `<div id="hero"></div><div class="tool"><div class="search">${icon('search')}<input type="search" placeholder="搜赛题、企业、技术方向" value="${esc(f.q)}" id="q" aria-label="搜索"></div>
 ${options('aud', ['全部资格', '学生优先', '研究生为主', '独立研组', '学生专属', '公开赛', '待核实'])}${options('type', ['赛制', '榜单赛', '作品赛', '论文赛', '调研赛', '公告', '其他'])}${options('sort', ['综合推荐', '临近截止', '最新收录', '公告阅读量'])}</div>
 <div class="filter">${topicOptions()}</div>`
    : '';
  if (controls) showCards();
  else $('#content').innerHTML = { prefs: settings, watch: watchView, inbox: inbox }[screen]();
  $('footer').innerHTML =
    `时间按北京时间显示，未注明时刻的节点请提前核对。<br>精选核验于 ${STAMP} · 报名以最新原文为准。<br>数据 ${link('AI Contest', 'https://aicontest.info/')}${link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')} 已筛选并转换时区。`;
}
function mark(r) {
  if (r.guide)
    return ico(
      'follow',
      'save',
      u.follows[r.series] ? '取消追踪' : '追踪系列',
      r.series,
      u.follows[r.series] ? 'mark' : ''
    );
  return ico('save', 'save', u.saved[r.id] ? '取消收藏' : '收藏并提醒', r.id, u.saved[r.id] ? 'mark' : '');
}
function pills(r) {
  return `<div class="pills">${pill(r.aud, 'hi')}${pill(r.kind)}${r.closedReg ? pill('报名已止', 'warn') : ''}${r.tags.map((t) => pill(t)).join('')}${r.review ? pill('有变更', 'warn') : ''}</div>`;
}
function emblem(r) {
  const symbol =
    r.id === 'sw-video'
      ? 'camera'
      : r.id === 'sw-agent'
        ? 'phone'
        : r.tags?.includes('Agent')
          ? 'robot'
          : r.series === 'ed'
            ? 'chip'
            : r.series === 'feed'
              ? 'find'
              : 'trophy';
  const tone =
    {
      math: 'iris',
      stats: 'jade',
      city: 'blue',
      challenge: 'amber',
      energy: 'jade',
      ed: 'jade',
      sw: 'blue',
      ai: 'iris',
      aic: 'amber',
      school: 'jade'
    }[r.series] || 'slate';
  return '<span class="emblem ' + tone + '">' + icon(symbol) + '</span>';
}
function card(r) {
  const next = todo(r, u)[0],
    hot = next && delta(next[1]) <= 7;
  const views = r.heat?.at(-1)?.n;
  return `<article class="card" data-a="detail" data-id="${esc(r.id)}">
 <div class="row"><div class="name">${emblem(r)}<div><h3>${esc(label(r))}</h3><small>${esc(r.series === 'feed' ? 'AI Contest · 待核实' : r.edition || r.date || '来源更新')} ${views ? ' · 公告阅读 ' + views.toLocaleString() : ''}</small></div></div>${mark(r)}</div>
 <h2>${esc(r.title)}</h2>${pills(r)}<p class="desc">${esc(r.desc)}</p>
 <div class="cardfoot"><span class="end ${hot ? 'hot' : ''}">${icon('cal')}${esc(ended(r, u) ? '已结束' : next ? next[0] + ' ' + pretty(next[1]) : phase(r, u) === '命题已发' ? '命题已发 · 报名待定' : phase(r, u))}</span>${btn('detail', '详情 ' + icon('next'), r.id, 'bare')}</div></article>`;
}
function empty(msg) {
  return `<div class="empty"><h3>${msg}</h3>${btn('nav', '查看发现页', 'find')}</div>`;
}
function showCards() {
  const mine = screen === 'save',
    home = screen === 'home',
    due = (r) => time(todo(r, u)[0]?.[1] || '') || Infinity;
  const matches = list.filter((r) => {
    if (mine && !followed(r, u)) return false;
    if (f.domestic && !domesticEntry(r)) return false;
    if (home && (!(r.featured || r.star) || (!r.tags.some((t) => u.prefs.topics.includes(t)) && !r.star)))
      return false;
    if (!f.history && (ended(r, u) || (phase(r, u) === '报名已止' && !followed(r, u)))) return false;
    if ((f.tag !== '全部' && !r.tags.includes(f.tag)) || (f.type !== '赛制' && r.kind !== f.type)) return false;
    if (
      f.aud !== '全部资格' &&
      !(f.aud === '学生优先'
        ? ['学生专属', '研究生为主', '独立研组'].includes(r.aud)
        : f.aud === '待核实'
          ? r.pending || r.aud.includes('待核') || r.source === 'feed'
          : r.aud === f.aud)
    )
      return false;
    return [
      r.title,
      {
        math: '研数赛 研究生数模 华为杯',
        stats: '统模 统计建模',
        survey: '市调 正大杯',
        challenge: '大挑 挑战杯',
        innovation: '国创 互联网+'
      }[r.series] || '',
      foot(r),
      r.edition,
      r.desc,
      r.team,
      r.proof,
      r.url,
      ...r.tags,
      ...Object.entries({
        华为: 'huawei',
        百度: 'baidu',
        腾讯: 'tencent',
        阿里: 'alibaba',
        天池: 'tianchi',
        字节: 'bytedance',
        智能体: 'agent',
        检测: 'detect',
        分割: 'segment',
        机器人: 'robot',
        推荐: 'recommend'
      })
        .filter(([, w]) => [r.title, r.edition, r.url, ...r.tags].join(' ').toLowerCase().includes(w))
        .map(([w]) => w)
    ]
      .join(' ')
      .toLowerCase()
      .includes(f.q.toLowerCase().trim());
  });
  matches.sort((a, b) =>
    f.sort === '临近截止'
      ? due(a) - due(b)
      : f.sort === '最新收录'
        ? (b.first || Date.parse(b.date) || 0) - (a.first || Date.parse(a.date) || 0)
        : f.sort === '公告阅读量'
          ? (b.heat?.at(-1)?.n || 0) - (a.heat?.at(-1)?.n || 0)
          : points(b, u) - points(a, u) || due(a) - due(b)
  );
  const guides = home ? matches.filter((r) => r.guide) : [];
  const items = home ? matches.filter((r) => !r.guide) : matches;
  const urgent = [...matches]
    .filter((r) => followed(r, u) && Number.isFinite(due(r)))
    .sort((a, b) => due(a) - due(b))[0];
  const pick = urgent || items.find((r) => r.featured && !r.review && Number.isFinite(due(r)));
  const next = pick && todo(pick, u)[0],
    swDue = pick?.series === 'sw' && next?.[1] === pick.events[0][1];
  $('#hero').innerHTML =
    home && pick && !f.q && f.tag === '全部'
      ? `<div class="hero"><div class="eyebrow">${icon('cal')} ${urgent ? '我的日程' : '近期日程'} <i></i> ${esc(next[1].replace('T', ' '))}</div><h2>${esc(swDue ? '软件创新大赛 · 报名与初赛' : pick.title)}</h2><p>${swDue ? '初赛必交项目计划书，<wbr>程序与演示视频选交。' : esc(next[0] + ' · ' + foot(pick))}</p>${btn('detail', '查看要求 ' + icon('next'), pick.id, 'hero-link')}</div>`
      : '';
  const updates = home ? list.filter((r) => r.native && r.priority && !ended(r, u) && !r.star) : [];
  $('#content').innerHTML =
    (updates.length && !f.q && f.tag === '全部'
      ? `<div class="box">重点来源待核公告　${btn('updates', '查看 ' + updates.length + ' 条', '', 'bare')}<br>${updates
          .slice(0, 2)
          .map((x) => btn('detail', esc(x.title), x.id, 'bare'))
          .join('<br>')}</div>`
      : '') +
    `<div class="line"><strong>${home ? '匹配赛题' : mine ? '已关注赛题' : '全部来源'} <span class="count">${matches.length}</span></strong><div class="scope-options"><label><input type="checkbox" data-f="domestic" ${f.domestic ? 'checked' : ''}> 国内来源</label><label><input type="checkbox" data-f="history" ${f.history ? 'checked' : ''}> 包含已截止</label></div></div>` +
    (!home && !mine
      ? '<div class="hint">含第三方线索，资格与日期请回到官网确认。英文内容按来源保留。</div>'
      : '') +
    (items.length
      ? '<div class="grid">' + items.slice(0, f.count).map(card).join('') + '</div>'
      : guides.length
        ? ''
        : empty(mine ? '暂无对应收藏，点击书签即可开启提醒' : '暂无匹配赛题')) +
    (items.length > f.count ? btn('more', '再显示 24 条', '', 'btn more') : '') +
    (guides.length
      ? `<div class="line"><strong>国内重点备赛 <span class="count">${guides.length}</span></strong>${btn('nav', '系列追踪 ' + icon('next'), 'watch', 'bare')}</div>
      <div class="hint">按往届规则或高校选拔通知整理，未核实新一届报名时间。点击书签追踪整个系列。</div><div class="grid">${guides.map(card).join('')}</div>`
      : '') +
    (home && !f.q && f.tag === '全部' && f.type === '赛制' && f.aud === '全部资格'
      ? `<div class="line"><strong>值得跟踪的系列</strong>${btn('nav', '查看全部 ' + icon('next'), 'watch', 'bare')}</div>${watches.slice(0, 2).map(watchRow).join('')}`
      : '');
}
function watchRow([k, title, aud, desc, address, proof]) {
  return `<div class="item"><div class="row"><div class="name">${emblem({ series: k })}<div><strong>${series[k]}</strong><div class="meta">${aud} · ${Object.hasOwn(feeds, k) ? '自动检查' : '手动核验'}</div></div></div>${followBtn(k)}</div><h3>${title}</h3><p>${desc}</p>${link('核对原文', address)}　${proof ? link('往届数据', proof) : ''}</div>`;
}
const followBtn = (k) =>
  btn('follow', u.follows[k] ? '已追踪' : '＋ 追踪系列', k, u.follows[k] ? 'btn ghost' : 'btn');
function watchView() {
  return (
    '<p class="hint">往届信息只用于备赛参考。追踪后自动收藏同系列新条目，手动核验的系列仅提醒已收录节点。</p>' +
    watches.map(watchRow).join('')
  );
}
function inbox() {
  return (
    `<div class="line"><strong>最近 ${msgs.length} 条</strong>${btn('read', '全部已读')}</div>` +
    (msgs
      .map(
        (m, i) =>
          `<div class="item"><div class="row"><small>${i < unread ? '● 未读　' : ''}${fmt(m.at)}</small>${m.card ? btn('detail', '查看', m.card, 'bare') : ''}</div><p>${esc(m.text)}</p></div>`
      )
      .join('') || empty('尚无赛程变动'))
  );
}
function settings() {
  const p = u.prefs;
  return `<div class="panel"><h2>精选偏好</h2><p>默认优先国内学生赛。精选含当届赛题与单列的重点备赛系列。新线索进入发现页，可自行置入精选。</p>
 <div class="filter">${topics.map((t) => btn('topic', t, t, 'chip ' + (p.topics.includes(t) ? 'on' : ''))).join('')}</div>
 <label class="setting"><input type="checkbox" data-set="notify" ${p.notify ? 'checked' : ''}>桌面通知</label>
 <label class="setting"><input type="checkbox" data-set="open" ${p.open ? 'checked' : ''}>额外通知兴趣匹配的第三方新赛</label>
 <h3>关注后提前提醒</h3><div class="filter">${[14, 7, 3, 1].map((n) => btn('days', n + ' 天', n, 'chip ' + (p.reminders.includes(n) ? 'on' : ''))).join('')}${pill('当天')}</div>
 <p class="hint">关闭浏览器或休眠期间无法准时提醒，恢复后检查。首次抓取建立基准，不弹出存量消息。每半小时核对到期任务。</p></div>
 <div class="panel"><h2>学校与校内选拔</h2><form id="school"><label>学校名称（选填）</label><input name="school" maxlength="60" value="${esc(p.school)}" placeholder="未设置，仅显示全国节点">
 <label>公开通知列表（可选）</label><input type="url" name="schoolUrl" value="${esc(p.schoolUrl)}" placeholder="https://…edu.cn/…"><p class="hint">仅支持公开 HTTPS 高校列表，按链接标题筛选比赛。保存时单独申请这个域名的权限。校内日期可在详情中补充。</p><button class="btn">保存学校</button></form></div>
 <div class="panel" id="health"><div class="row"><h2>来源状态</h2>${btn('sync', '全部检查')}</div><p class="hint">核心公告每 6 小时检查，3–8 月或关注节点临近时每 2 小时。AI Contest 每天一次。异常保留最近记录，逐步延长重试。时间为上次成功读取。</p>
 ${Object.entries({ ...feeds, ...(p.schoolUrl ? { school: ['校内公告', p.schoolUrl] } : {}) })
   .map(([k, [n, l]]) => {
     const h = db.health[k] || {},
       muted = p.muted.includes(k);
     return `<div class="event"><span>${link(n, l)}<br><small>${muted ? '已暂停' : fmt(h.ok) + (h.ok ? ' · ' + h.count + ' 条候选' : '')} ${!muted ? esc(h.error || h.warning || '') : ''}</small></span>${muted ? '' : btn('sync', '重试', k, 'bare')}${btn('mute', muted ? '启用' : '暂停', k, 'bare')}</div>`;
   })
   .join('')}
 <p class="hint">AI Contest 按 CC BY 4.0 提供数据。聚合源可能漏收收费比赛。手动核验的系列、群消息、图片和 PDF 不会自动解析。</p></div>
 <div class="panel"><h2>本地数据</h2><p>收藏、节点和偏好保存在当前 Chrome 用户配置中，卸载会清空。导出的 JSON 文件用于留存。</p>
 <div class="actions">${btn('export', '导出收藏与设置')}${btn('unhide', '恢复隐藏 (' + Object.keys(u.hide).length + ')')}</div></div>`;
}
function modal(s) {
  dialog.innerHTML = s;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function careerAdvice(r) {
  const choices = r.tags.filter((tag) => career[tag]);
  if (!choices.length) return '';
  const selected = choices.includes(f.tag) ? f.tag : choices[0];
  const [role, note, title, href] = career[selected];
  return (
    '<h3>项目建议 · ' +
    esc(role) +
    '</h3><p>' +
    esc(note) +
    '</p>' +
    (href ? '<div class="hint">' + link(title, href) + '　岗位示例，仅作技能参考</div>' : '')
  );
}
function detail(id) {
  const r = all.find((x) => x.id === id);
  if (!r) {
    toast('这条记录已不在来源中');
    return;
  }
  const ev = events(r, u),
    views = r.heat?.at(-1),
    prior = views && r.heat.find((h) => Date.parse(views.day) - Date.parse(h.day) === 7 * 86400000);
  const flow = ev
    .map(
      (e) =>
        `<div class="event ${done(r, e, u) ? 'checked' : ''}"><span>${esc(e[0])}　${esc(e[1].replace('T', ' '))} ${time(e[1]) < Date.now() ? '已过' : ''}</span><label><input type="checkbox" data-done="${esc(key(r, e))}" ${done(r, e, u) ? 'checked' : ''}> 完成</label>${e[2] ? btn('removeDate', '移除', e[2], 'bare') : ''}</div>`
    )
    .join('');
  dialog.dataset.id = id;
  modal(`<div class="row"><div class="name">${emblem(r)}<div><strong>${esc(label(r))}</strong><div class="meta">${esc(r.edition)}　${phase(r, u)}</div></div></div>${ico('close', 'close', '关闭')}</div>
 <h2>${esc(r.title)}</h2>${pills(r)}
 ${r.review || r.missing ? `<div class="box alert">${r.missing ? '来源当前未列出，以下为缓存，请核验。' : '来源内容已变化，请核对新旧要求。'} ${r.before?.length ? '原节点 ' + esc(r.before.map((e) => e.join(' ')).join('、')) : ''}</div>` : ''}
 ${r.guide ? '<div class="box">' + esc(r.edition) + ' · ' + (feeds[r.series] ? '自动检查研创网新公告' : '需手动核验当届官网或校内通知') + '。不推算下届日期。</div>' : ''}
 <p>${esc(r.desc)}</p><div class="actions">${r.guide ? '' : btn('save', u.saved[id] ? '取消收藏' : '收藏并提醒', id, 'btn primary')}${watches.some((w) => w[0] === r.series) ? followBtn(r.series) : ''}
 ${!r.featured ? btn('star', u.star?.[id] ? '移出精选' : '置入精选', id) : ''}</div>
 <h3>认可依据</h3><div class="box">${esc(r.proof || '待核实')}</div>
 ${careerAdvice(r)}
 <h3>资格与组队</h3><p>${esc(r.team || '请核对当届赛题原文。')}</p>
 <h3>成本与要求</h3><p>${esc(r.cost || '报名费、设备和差旅尚未核实。')}</p>
 <h3>赛程 · 北京时间</h3>${r.pending && ev.length ? '<div class="box alert">以下时间可能由公告文字提取，请对照原文核验。</div>' : ''}${flow || (r.guide ? '<p>尚无核实的全国节点，可添加本校选拔或个人备赛日期。</p>' : '<p>未核实报名时间，关注后留意公告。</p>')}
 <div class="hint">${esc(u.prefs.school || '未设置学校')} · 校内可能提前。仅列日期的节点未明确时刻。相同赛事共享的节点只提醒一次。</div>
 <form id="extra" class="setting"><input name="label" maxlength="24" placeholder="校内报名等" required><input name="date" type="date" required><input name="time" type="time" aria-label="时刻（可选）"><button class="btn">添加并关注</button></form>
 <h3>热度与来源</h3><p>${views ? '整篇公告阅读 ' + views.n.toLocaleString() + ' · ' + views.day + (prior ? ' · 7 天净变化 ' + (views.n - prior.n) : '') + '，不代表参赛队数。' : '暂无可比的公开参赛数据。'} </p>
 <div class="actions">${link('查看原文', r.url)}${(r.links || []).map(([s, l]) => link(s, l)).join('')}</div>
 <div class="hint">${r.last ? '最近读取 ' + fmt(r.last) : r.series === 'manual' ? '手动录入' : '内置资料 · ' + STAMP} · 关注后提前提醒，日期以主办方为准。</div>
 <div class="row">${btn('hide', '隐藏本条', id, 'bare')}${btn('close', '完成查看')}</div>`);
}
function add() {
  dialog.dataset.id = '';
  modal(`<div class="row"><h2>手动收录</h2>${ico('close', 'close', '关闭')}</div><form id="manual">
 <label>赛事或赛题名称</label><input name="title" required maxlength="130">
 <label>通知链接（可选）</label><input name="link" type="url" placeholder="https://">
 <label>公告文字或备注</label><textarea rows="4" name="desc" maxlength="3500"></textarea>
 <label>下个节点（可选）</label><input name="label" value="报名" maxlength="24"><div class="setting"><input type="date" name="date"><input type="time" name="time" aria-label="时间"></div>
 <p class="hint">从标题和正文识别方向，收录后自动收藏。</p><button class="btn primary">保存</button></form>`);
}
function flip(obj, id) {
  if (obj[id]) delete obj[id];
  else obj[id] = true;
}
function toggle(arr, t) {
  return arr.includes(t) ? arr.filter((x) => x !== t) : arr.concat(t);
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    f.q = e.target.value;
    showCards();
  }
});
document.addEventListener('change', async (e) => {
  const el = e.target,
    { f: k, set, done: dk } = el.dataset;
  if (k) {
    f[k] = el.type === 'checkbox' ? el.checked : el.value;
    showCards();
  }
  if (set) {
    u.prefs[set] = el.checked;
    await persist();
  }
  if (dk) {
    flip(u.done, dk);
    await persist(true);
    detail(dialog.dataset.id);
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target)),
    type = e.target.id;
  if (type === 'school') {
    const site = v.schoolUrl.trim(),
      prev = u.prefs.schoolUrl;
    if (site) {
      const parsed = new URL(site);
      if (!url(site) || parsed.protocol !== 'https:' || !/(^|\.)edu(\.cn)?$/.test(parsed.hostname)) {
        alert('请填写以 .edu.cn 或 .edu 结尾的公开 HTTPS 高校网址');
        return;
      }
      if (!(await chrome.permissions.request({ origins: [parsed.origin + '/*'] })))
        return alert('未获得站点权限，设置未变更。');
    }
    u.prefs.school = v.school;
    u.prefs.schoolUrl = site;
    e.target.querySelector('button').blur();
    if (prev && (!site || new URL(prev).origin !== new URL(site).origin))
      await chrome.permissions.remove({ origins: [new URL(prev).origin + '/*'] });
    await persist();
    toast('学校设置已保存');
    if (site) message('check', 'school');
    return;
  }
  const d = v.date + (v.time ? 'T' + v.time : '');
  if (d && !validDate(d)) return alert('请核对日期和时间');
  const event = [v.label.trim() || '截止', d];
  if (type === 'manual') {
    if (!v.title.trim() || (v.link && !url(v.link))) return alert('请填写有效名称与 HTTP 或 HTTPS 地址');
    const id = 'manual-' + Date.now();
    u.custom.unshift({
      id,
      series: 'manual',
      title: v.title.trim(),
      desc: v.desc,
      url: v.link,
      tags: tags(v.title + v.desc),
      kind: '其他',
      date: day(),
      aud: '资格待核',
      events: d ? [event] : []
    });
    u.saved[id] = true;
    await persist(true);
    go('save');
  } else {
    const r = all.find((x) => x.id === dialog.dataset.id);
    if (events(r, u).some((x) => x[0] === event[0] && x[1] === d)) return alert('已有相同节点');
    (u.extra[group(r)] ??= []).push([...event, String(Date.now())]);
    if (r.guide) u.follows[r.series] = true;
    else u.saved[r.id] = true;
    await persist(true);
    detail(r.id);
  }
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const { a, id } = el.dataset;
  if (a === 'nav') return go(id);
  if (a === 'status') {
    go('prefs');
    $('#health').scrollIntoView();
    return;
  }
  if (a === 'expand')
    return chrome.tabs.create({ url: chrome.runtime.getURL('ui/hub.html#competition/' + screen) });
  if (a === 'add') return add();
  if (a === 'close') return dialog.close();
  if (a === 'detail') return detail(id);
  if (a === 'directions') {
    f.expanded = !f.expanded;
    render();
    return;
  }
  if (a === 'filter') {
    f.tag = id;
    f.count = 24;
    render();
    return;
  }
  if (a === 'more') {
    f.count += 24;
    showCards();
    return;
  }
  if (a === 'updates') {
    go('find');
    f.type = '公告';
    render();
    return;
  }
  if (a === 'sync') {
    if (checking) return toast('正在检查来源');
    await message('check', id);
    await refresh();
    toast('检查结束，请查看来源状态');
    return;
  }
  if (a === 'read') {
    await store.set({ readAt: Date.now() });
    await message('read');
    return refresh();
  }
  if (a === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ user: u, items: all.filter((x) => followed(x, u)) }, null, 2)], {
        type: 'application/json'
      })
    );
    a.download = 'RadarScope-' + day() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return;
  }
  if (a === 'hide') {
    u.hide[id] = true;
    dialog.close();
  }
  if (a === 'unhide') u.hide = {};
  if (a === 'save') {
    flip(u.saved, id);
    if (!u.saved[id] && u.star) delete u.star[id];
    if (!dialog.open) toast(u.saved[id] ? '已收藏，开启节点提醒' : '已取消单项收藏');
  }
  if (a === 'star') {
    u.star ??= {};
    flip(u.star, id);
    if (u.star[id]) u.saved[id] = true;
  }
  if (a === 'topic') u.prefs.topics = toggle(u.prefs.topics, id);
  if (a === 'days') u.prefs.reminders = toggle(u.prefs.reminders, +id);
  if (a === 'follow') {
    flip(u.follows, id);
    if (!dialog.open)
      toast(
        u.follows[id] ? (feeds[id] ? '已追踪，自动检查新公告' : '已追踪，请手动核验新一届通知') : '已取消系列追踪'
      );
  }
  if (a === 'mute') u.prefs.muted = toggle(u.prefs.muted, id);
  if (a === 'removeDate') {
    const r = all.find((x) => x.id === dialog.dataset.id);
    u.extra[group(r)] = u.extra[group(r)].filter((x) => x[2] !== id);
  }
  await persist(true);
  if (dialog.open && dialog.dataset.id) detail(dialog.dataset.id);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !['db', 'user', 'messages', 'readAt', 'checking'].some((k) => k in changes)) return;
  if ($('#q') === document.activeElement) {
    load().then(() => {
      if ($('#q')) showCards();
    });
    return;
  }
  refresh();
});
if (window === window.top) {
  location.replace(chrome.runtime.getURL('ui/hub.html#competition/' + screen));
} else {
  window.addEventListener('radar-visible', () => {
    refresh();
    message('wake');
  });
  await refresh();
  message('wake');
}
