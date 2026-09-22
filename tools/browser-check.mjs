import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(here, 'shots');
const PORT = Number(process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : 8899);
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];

let exe = '';
for (const c of CHROME) {
  try { await fs.access(c); exe = c; break; } catch (e) { /* next */ }
}
if (!exe) { console.error('未找到 Chrome/Edge'); process.exit(2); }
await fs.mkdir(SHOTS, { recursive: true });

const server = spawn(process.execPath, [path.join(here, 'preview.mjs'), String(PORT)], { cwd: here, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', () => {});
server.stderr.on('data', (d) => console.error('[preview]', String(d).trim()));

// 本地假 AI 服务（OpenAI 兼容 + CORS），离线验证 AI 简介链路
const aiServer = http.createServer((req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let asked = '';
    try { asked = String(JSON.parse(body).messages.slice(-1)[0].content || ''); } catch { /* ignore */ }
    const name = (asked.match(/模型：(.+)/) || [])[1] || '这个模型';
    res.writeHead(200, { ...cors, 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'mock-model', choices: [{ message: { role: 'assistant', content: '【AI】' + name.trim() + ' 是一句话中文简介，用于端到端测试。' } }] }));
  });
});
await new Promise((r) => aiServer.listen(PORT + 1, '127.0.0.1', r));

async function waitServer(ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const res = await fetch('http://127.0.0.1:' + PORT + '/__seed.js');
      if (res.ok) return true;
    } catch (e) { /* retry */ }
    await new Promise(r => setTimeout(r, 250));
  }
  return false;
}

const fails = [];
const check = (name, cond, extra) => {
  console.log((cond ? '  ✔ ' : '  ✖ ') + name + (cond || !extra ? '' : '  → ' + extra));
  if (!cond) fails.push(name);
};
const shot = (page, name, fullPage) => page.screenshot({ path: path.join(SHOTS, name), fullPage: Boolean(fullPage) });

let browser = null;
try {
  if (!await waitServer()) throw new Error('预览服务启动超时');
  browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--window-size=1400,1000'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => {
    const t = m.text();
    // 网络层失败（含下面故意测的"连不上的 AI 端点"）不算 JS 异常
    if (m.type() === 'error' && !/favicon/i.test(t) && !/Failed to load resource/i.test(t)) errors.push('console: ' + t);
  });
  await page.setViewport({ width: 1280, height: 900 });
  const t0 = Date.now();
  await page.goto('http://127.0.0.1:' + PORT + '/ui/preview.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('.card').length > 3, { timeout: 30000 });
  const boot = Date.now() - t0;
  console.log('  ⏱ 首屏渲染 ' + boot + 'ms');
  check('首屏渲染 < 2500ms', boot < 2500, boot + 'ms');
  check('雷达渲染卡片', await page.$$eval('.card', (e) => e.length) > 3);

  const wideOverflow = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    clippedCards: [...document.querySelectorAll('.card')].filter(c => c.getBoundingClientRect().right > window.innerWidth + 1).length,
    columns: getComputedStyle(document.querySelector('.card-grid')).gridTemplateColumns
  }));
  check('宽屏双列且无溢出/裁切', wideOverflow.overflow <= 2 && wideOverflow.clippedCards === 0, JSON.stringify(wideOverflow));

  const info = await page.evaluate(() => {
    const txt = document.getElementById('view').textContent;
    const m = txt.match(/共 (\d+) 个模型，筛选后 (\d+) 个/);
    return { total: m ? +m[1] : 0, shown: m ? +m[2] : 0, updated: document.getElementById('updated').textContent };
  });
  check('统计行正确', info.total > 50, JSON.stringify(info));

  const t = await page.evaluate(() => {
    const input = document.querySelector('input[type=search]');
    input.focus();
    input.value = 'qwen';
    const t0 = performance.now();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const dt = performance.now() - t0;
    const now = document.querySelector('input[type=search]');
    const txt = document.getElementById('view').textContent.match(/筛选后 (\d+)/);
    return { dt, focused: document.activeElement === now, sameNode: now === input, caret: now.selectionStart, shown: document.querySelectorAll('.card').length, matched: txt ? +txt[1] : 0 };
  });
  console.log('  ⏱ 单次筛选重渲染 ' + t.dt.toFixed(1) + 'ms（' + t.shown + ' 张卡片）');
  check('搜索框被复用（不重建，输入法安全）', t.sameNode, JSON.stringify(t));
  check('输入后焦点与光标保持', t.focused && t.caret === 4, JSON.stringify(t));
  check('搜索筛选生效', t.matched > 0 && t.matched < info.total, JSON.stringify(t));
  check('单次重渲染 < 400ms', t.dt < 400, t.dt.toFixed(1) + 'ms');
  await shot(page, '01-radar-search.png');

  await page.evaluate(() => {
    const input = document.querySelector('input[type=search]');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await new Promise(r => setTimeout(r, 300));
  check('清空搜索后恢复全量列表', (await page.$$eval('.card', (e) => e.length)) > t.matched, '');

  const scrollTest = await page.evaluate(async () => {
    const c = document.getElementById('view');
    const card = document.querySelectorAll('.card')[30];
    card.scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 120));
    const before = c.scrollTop;
    card.querySelector('input[type=checkbox]').click();
    await new Promise(r => setTimeout(r, 120));
    return { before: Math.round(before), after: Math.round(c.scrollTop), selected: document.querySelectorAll('.card.selected').length, checked: document.querySelectorAll('.card input[type=checkbox]:checked').length };
  });
  check('勾选不重置滚动位置', Math.abs(scrollTest.after - scrollTest.before) <= 2 && scrollTest.before > 100, JSON.stringify(scrollTest));
  check('勾选状态与复选框同步', scrollTest.selected === 1 && scrollTest.checked === 1, JSON.stringify(scrollTest));

  const sel = await page.evaluate(async () => {
    for (const i of [0, 1]) {
      const box = document.querySelectorAll('.card input[type=checkbox]')[i];
      box.scrollIntoView({ block: 'center' });
      box.click();
      await new Promise(r => setTimeout(r, 60));
    }
    return { selected: document.querySelectorAll('.card.selected').length, pill: document.getElementById('sel-count').textContent };
  });
  check('可累计选中多个模型', sel.selected === 3 && sel.pill === '3', JSON.stringify(sel));
  await shot(page, '02-radar-selected.png');

  await page.evaluate(() => {
    let n = 0;
    for (const b of document.querySelectorAll('.card[data-key] input[type=checkbox]')) {
      if (n >= 6) break;
      if (!b.checked) { b.click(); n++; }
    }
  });
  await new Promise(r => setTimeout(r, 250));
  const limit = await page.evaluate(() => ({ selected: document.querySelectorAll('.card.selected').length, toast: document.getElementById('toast').textContent, shown: !document.getElementById('toast').classList.contains('hidden') }));
  check('最多 6 个的硬上限生效并提示', limit.selected === 6 && limit.shown && /6/.test(limit.toast), JSON.stringify(limit));

  await page.evaluate(() => { for (const b of document.querySelectorAll('.card[data-key] input[type=checkbox]:checked')) b.click(); });
  await new Promise(r => setTimeout(r, 200));
  check('一键取消全部选择', (await page.$$eval('.card.selected', (e) => e.length)) === 0);

  const sel3 = await page.evaluate(async () => {
    for (const i of [0, 1, 2]) {
      document.querySelectorAll('.card[data-key] input[type=checkbox]')[i].click();
      await new Promise(r => setTimeout(r, 50));
    }
    return document.getElementById('sel-count').textContent;
  });
  check('重新选中 3 个', sel3 === '3', 'pill=' + sel3);

  await page.evaluate(() => document.querySelector('.tab[data-tab="compare"]').click());
  await new Promise(r => setTimeout(r, 500));
  const cmp = await page.evaluate(() => ({ rows: document.querySelectorAll('table.cmp tbody tr').length, cols: document.querySelectorAll('table.cmp thead th').length, best: document.querySelectorAll('td.best').length }));
  const cmpText = await page.evaluate(() => document.querySelector('table.cmp').textContent);
  check('对比表含 Arena 分类维度行', /Arena 编码/.test(cmpText) && /Arena 数学/.test(cmpText) && /Arena 视觉/.test(cmpText), '');
  check('对比表 >=20 行 × 3 模型列', cmp.rows >= 20 && cmp.cols === 4, JSON.stringify(cmp));
  check('对比表高亮最优值', cmp.best > 0, 'best=' + cmp.best);
  await shot(page, '03-compare.png', true);

  await page.evaluate(() => document.querySelector('.tab[data-tab="chart"]').click());
  await new Promise(r => setTimeout(r, 900));
  const canvasInfo = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return { error: 'no canvas' };
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let painted = 0;
    for (let i = 3; i < d.length; i += 4 * 37) if (d[i] > 0) painted++;
    return { w: c.width, h: c.height, painted, dataUrl: c.toDataURL().length };
  });
  check('散点图绘制出数据点', canvasInfo.painted > 50, JSON.stringify(canvasInfo));
  await shot(page, '04-chart.png');

  const metricSwitch = await page.evaluate(async () => {
    const btns = [...document.querySelectorAll('.filters .seg button')];
    const labels = btns.map(b => b.textContent);
    const target = btns.find(b => /编码/.test(b.textContent));
    if (!target) return { labels, error: 'no 编码 按钮' };
    target.click();
    await new Promise(r => setTimeout(r, 700));
    const c = document.querySelector('canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let painted = 0;
    for (let i = 3; i < d.length; i += 4 * 37) if (d[i] > 0) painted++;
    const muted = [...document.querySelectorAll('#view .small.muted')].map(e => e.textContent).find(t => /vs 混合价格/.test(t)) || '';
    return { labels, painted, subtitle: muted };
  });
  check('图表可按维度切换（含 Arena 编码）', metricSwitch.labels && metricSwitch.labels.length >= 8 && metricSwitch.painted > 20, JSON.stringify(metricSwitch).slice(0, 200));
  check('切换后有对应说明文案', /Arena 编码/.test(metricSwitch.subtitle || ''), metricSwitch.subtitle);
  await shot(page, '10-chart-coding.png');
  await page.evaluate(() => { const b = [...document.querySelectorAll('.filters .seg button')].find(x => /质量分/.test(x.textContent)); if (b) b.click(); });

  await page.evaluate(() => document.querySelector('.tab[data-tab="diag"]').click());
  await new Promise(r => setTimeout(r, 300));
  const diag = await page.evaluate(() => ({ cards: document.querySelectorAll('.src').length, pre: document.querySelectorAll('pre').length }));
  check('诊断页每源一张卡片', diag.cards === 8 && diag.pre === 8, JSON.stringify(diag));
  await shot(page, '05-diagnostics.png', true);

  // 回归：手动点时间窗必须真正生效，不能再被"自动放宽"静默覆盖
  const windowFix = await page.evaluate(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('.tab[data-tab="radar"]').click();
    await sleep(320);
    const cards = () => document.querySelectorAll('.card[data-key]').length;
    const chip = (label) => [...document.querySelectorAll('.filters .seg button')].find(b => b.textContent === label);
    const noticeText = () => (document.querySelector('.notice') || {}).textContent || '';
    chip('全部').click();
    await sleep(320);
    const wideCards = cards();
    chip('90天').click();
    await sleep(320);
    const n90 = cards();
    chip('24h').click();
    await sleep(320);
    const n24 = cards();
    const strictNotice = noticeText();
    const restore = [...document.querySelectorAll('.notice .btn')].find(b => /恢复自动放宽/.test(b.textContent));
    let afterRestore = null;
    if (restore) { restore.click(); await sleep(400); afterRestore = cards(); }
    chip('全部').click();
    await sleep(300);
    return { wideCards, n90, n24, strictNotice: strictNotice.slice(0, 70), afterRestore, backToAll: cards() };
  });
  check('手动选时间窗真实生效（不再被自动放宽覆盖）', windowFix.n24 < windowFix.wideCards && windowFix.n24 <= windowFix.n90, JSON.stringify(windowFix));
  check('严格模式有提示且可一键恢复放宽', windowFix.n24 >= 10 || (/自动放宽已暂停/.test(windowFix.strictNotice) && windowFix.afterRestore > windowFix.n24), JSON.stringify(windowFix).slice(0, 200));
  await shot(page, '13-window-strict.png');

  // 关注清单：点星标 → 关注页出现该模型 → 记录基准 → 详情里给同类替代推荐
  const watchFlow = await page.evaluate(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('.tab[data-tab="radar"]').click();
    await sleep(320);
    const star = document.querySelector('.card .star');
    const card = star && star.closest('.card');
    const name = card ? (card.querySelector('.card-title') || {}).textContent : '';
    if (star) star.click();
    await sleep(320);
    const pill = document.getElementById('watch-count');
    const starOn = Boolean(document.querySelector('.card .star.on'));
    document.querySelector('.tab[data-tab="watch"]').click();
    await sleep(340);
    const watchText = document.getElementById('view').textContent;
    const rows = document.querySelectorAll('#view table.cmp tbody tr').length;
    const snap = [...document.querySelectorAll('.btn')].find(b => /记录当前为基准/.test(b.textContent));
    if (snap) { snap.click(); await sleep(450); }
    const afterSnap = document.getElementById('view').textContent;
    document.querySelector('.tab[data-tab="radar"]').click();
    await sleep(320);
    const detailBtn = document.querySelector('.card .card-body button');
    if (detailBtn) detailBtn.click();
    await sleep(320);
    const detail = document.querySelector('.detail');
    const altText = detail ? detail.textContent : '';
    return {
      name,
      pill: pill ? pill.textContent : null,
      starOn,
      hasName: watchText.includes(name),
      rows,
      snapOk: /基准/.test(afterSnap),
      hasAlt: /同类替代推荐/.test(altText),
      altText: altText.replace(/\s+/g, ' ').slice(0, 150)
    };
  });
  check('点星标即关注：角标计数、关注页出现该模型', watchFlow.starOn && watchFlow.pill === '1' && watchFlow.hasName && watchFlow.rows >= 1, JSON.stringify(watchFlow).slice(0, 220));
  check('关注页可记录基准快照', watchFlow.snapOk, JSON.stringify(watchFlow).slice(0, 120));
  check('详情里给出同类替代推荐区块', watchFlow.hasAlt, watchFlow.altText);
  await shot(page, '14-watch.png');

  // 回归：新加的筛选键必须真的生效（曾经被 setFilter 的白名单静默丢弃）
  const watchedFilter = await page.evaluate(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const cards = () => document.querySelectorAll('.card[data-key]').length;
    const cb = [...document.querySelectorAll('.filters label.check input')].find(i => (i.parentElement.textContent || '').includes('只看关注'));
    if (!cb) return { error: '没有只看关注开关' };
    const all = cards();
    cb.click();
    await sleep(340);
    const only = cards();
    [...document.querySelectorAll('.filters label.check input')].find(i => (i.parentElement.textContent || '').includes('只看关注')).click();
    await sleep(340);
    return { all, only, back: cards() };
  });
  check('「只看关注」筛选真的生效（不再被静默丢弃）', watchedFilter.only < watchedFilter.all && watchedFilter.back === watchedFilter.all, JSON.stringify(watchedFilter));

  // 族视图：把同系列版本折叠成一组，展开后能看到成员
  const familyFlow = await page.evaluate(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('.tab[data-tab="radar"]').click();
    await sleep(340);
    const cards = () => document.querySelectorAll('.card[data-key]').length;
    const toggle = () => [...document.querySelectorAll('.filters label.check input')].find(i => (i.parentElement.textContent || '').includes('族视图'));
    const before = cards();
    toggle().click();
    await sleep(420);
    const famCards = document.querySelectorAll('.card.fam-card').length;
    const foldedText = /族视图已把/.test(document.getElementById('view').textContent);
    const all = [...document.querySelectorAll('.card.fam-card')];
    // 直接读 data-count（不要解析文本：家族 key 结尾是数字，会和"N 个版本"粘连）
    const target = all.find(c => Number(c.dataset.count) > 3) || all[0];
    const fam = target.dataset.family;
    const need = Number(target.dataset.count);
    const rowsBefore = target.querySelectorAll('.fam-row').length;
    target.querySelector('.card-head button').click();
    await sleep(400);
    const opened = document.querySelector('.card.fam-card[data-family="' + fam + '"]');
    const rowsAfter = opened ? opened.querySelectorAll('.fam-row').length : -1;
    const collapseLabel = opened ? opened.querySelector('.card-head button').textContent : '';
    if (opened) { opened.querySelector('.card-head button').click(); await sleep(360); }
    const closed = document.querySelector('.card.fam-card[data-family="' + fam + '"]');
    const rowsBack = closed ? closed.querySelectorAll('.fam-row').length : -1;
    toggle().click();
    await sleep(360);
    return { before, famCards, foldedText, fam, need, rowsBefore, rowsAfter, collapseLabel, rowsBack, after: cards() };
  });
  check('族视图：折叠成家族卡片、展开后行数=成员数、可还原', familyFlow.famCards > 1 && familyFlow.foldedText && familyFlow.need > 3 && familyFlow.rowsBefore === 3 && familyFlow.rowsAfter === familyFlow.need && familyFlow.collapseLabel === '收起' && familyFlow.rowsBack === 3 && familyFlow.after === familyFlow.before, JSON.stringify(familyFlow));

  // 日历：按周分桶 + 节拍条 + 可切按月
  const tl = await page.evaluate(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('.tab[data-tab="timeline"]').click();
    await sleep(420);
    const text = document.getElementById('view').textContent;
    const periods = document.querySelectorAll('.tl-period').length;
    const bars = document.querySelectorAll('.tl-bars i').length;
    const rows = document.querySelectorAll('#view .fam-row[data-key]').length;
    const monthBtn = [...document.querySelectorAll('.filters .seg button')].find(b => b.textContent === '按月');
    if (monthBtn) { monthBtn.click(); await sleep(380); }
    const monthText = document.getElementById('view').textContent;
    return { periods, bars, rows, weekOk: /最近 \d+ 周共 \d+ 个新模型/.test(text), monthOk: /个月共/.test(monthText) };
  });
  check('日历：按周分桶、节拍条、可切按月', tl.periods > 0 && tl.bars > 0 && tl.rows > 0 && tl.weekOk && tl.monthOk, JSON.stringify(tl));
  await shot(page, '15-timeline.png');

  await page.evaluate(() => document.querySelector('.tab[data-tab="settings"]').click());
  await new Promise(r => setTimeout(r, 300));
  const cfgOk = await page.evaluate(() => ({
    ranges: document.querySelectorAll('input[type=range]').length,
    boxes: document.querySelectorAll('input[type=checkbox]').length,
    urlInputs: [...document.querySelectorAll('input[type=text]')].filter(i => (i.placeholder || '').includes('http')).length,
    aiBase: document.querySelectorAll('input[list=ai-base-hints]').length,
    aiButtons: [...document.querySelectorAll('.btn')].filter(b => b.textContent === '测试连接').length,
    widen: document.body.textContent.includes('个时自动放宽时间窗')
  }));
  // 8 个数据源端点输入 + 1 个 AI API 地址输入
  check('设置页控件齐全（含 AI 接入与列表放宽）', cfgOk.ranges >= 5 && cfgOk.boxes >= 8 && cfgOk.urlInputs === 9 && cfgOk.aiBase === 1 && cfgOk.aiButtons === 1 && cfgOk.widen, JSON.stringify(cfgOk));
  await shot(page, '06-settings.png', true);

  // 安全加固：公网 http + Key 时设置页要立刻给出红色拦截提示；https 或本地 http 不受影响
  const riskUi = await page.evaluate(async () => {
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const base = () => document.querySelector('input[list=ai-base-hints]');
    const sec = () => [...document.querySelectorAll('.section')].find(s => s.textContent.includes('AI 接入'));
    const aiKey = () => sec().querySelector('input[type=password]');
    set(base(), 'http://api.example.com/v1');
    set(aiKey(), 'sk-secret');
    await new Promise(r => setTimeout(r, 350));
    const blocked = sec().textContent;
    set(base(), 'https://api.example.com/v1');
    await new Promise(r => setTimeout(r, 350));
    const https = sec().textContent;
    set(base(), 'http://localhost:11434/v1');
    await new Promise(r => setTimeout(r, 350));
    const local = sec().textContent;
    return { blocked, https, local };
  });
  check('公网 http + Key：设置页直接给红色拦截提示', /拒绝在明文 HTTP 上发送 API Key/.test(riskUi.blocked), riskUi.blocked.slice(0, 90));
  check('改成 https 后拦截提示消失', !/拒绝在明文 HTTP 上发送 API Key/.test(riskUi.https));
  check('本地 http 只橙色警告、不拦', /明文 HTTP/.test(riskUi.local) && !/拒绝在明文/.test(riskUi.local), riskUi.local.slice(0, 90));
  await page.evaluate(async () => {
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const sec = () => [...document.querySelectorAll('.section')].find(s => s.textContent.includes('AI 接入'));
    set(sec().querySelector('input[list=ai-base-hints]'), 'http://api.example.com/v1');
    await new Promise(r => setTimeout(r, 320));
    sec().scrollIntoView({ block: 'start' });
  });
  await new Promise(r => setTimeout(r, 250));
  await shot(page, '12-settings-ai-plaintext.png');

  // AI 接入：填一个必然连不上的本地地址，验证"测试连接"能给出可读错误而不是静默失败
  const aiTest = await page.evaluate(async () => {
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const base = document.querySelector('input[list=ai-base-hints]');
    const modelInput = [...document.querySelectorAll('.section')].find(s => s.textContent.includes('AI 接入')).querySelectorAll('input[type=text]')[1];
    const key = document.querySelector('.section input[type=password]');
    set(base, 'http://127.0.0.1:59999/v1');
    set(modelInput, 'test-model');
    set(key, 'sk-test');
    await new Promise(r => setTimeout(r, 200));
    const btn = [...document.querySelectorAll('.btn')].find(b => b.textContent === '测试连接');
    btn.click();
    for (let i = 0; i < 40 && !document.querySelector('.err-text'); i++) await new Promise(r => setTimeout(r, 250));
    const err = document.querySelector('.err-text');
    const box = [...document.querySelectorAll('.section')].find(s => s.textContent.includes('AI 接入'));
    box.scrollIntoView({ block: 'start' });
    return { text: err ? err.textContent : '', status: document.getElementById('toast').textContent };
  });
  check('AI 测试连接失败时给出可读错误', /✘/.test(aiTest.text) && /无法访问该地址|超时|鉴权失败|接口不存在/.test(aiTest.text), JSON.stringify(aiTest));
  await new Promise(r => setTimeout(r, 200));
  await shot(page, '11-settings-ai.png');

  // 换成本地 mock 的 OpenAI 兼容端点，端到端跑通"测试连接 → 批量生成 → 卡片显示 AI 简介"
  const aiOk = await page.evaluate(async (aiPort) => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const set = async (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await sleep(120); };
    const sec = () => [...document.querySelectorAll('.section')].find(s => s.textContent.includes('AI 接入'));
    await set(document.querySelector('input[list=ai-base-hints]'), 'http://127.0.0.1:' + aiPort + '/v1');
    await set(sec().querySelectorAll('input[type=text]')[1], 'mock-model');
    await set(sec().querySelector('input[type=number]'), '2');
    [...document.querySelectorAll('.btn')].find(b => b.textContent === '测试连接').click();
    let okText = '';
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const t = (document.querySelector('.ok-text') || document.querySelector('.err-text') || {}).textContent || '';
      if (/^[✔✘]/.test(t.trim())) { okText = t; break; }
    }
    document.querySelector('.tab[data-tab="radar"]').click();
    await sleep(300);
    const genBtn = [...document.querySelectorAll('.btn')].find(b => /^AI 生成中文简介/.test(b.textContent));
    if (!genBtn) return { okText, error: '没有出现 AI 生成按钮' };
    genBtn.click();
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      const st = document.getElementById('view').textContent;
      if (/AI 简介：生成 \d+ 条/.test(st) || document.querySelector('.card-desc .chip')) break;
    }
    const marked = [...document.querySelectorAll('.card-desc')].filter(d => d.querySelector('.chip'));
    return {
      okText,
      status: (document.querySelector('.ok-text') || document.querySelector('.err-text') || {}).textContent || '',
      cards: marked.length,
      sample: marked.length ? marked[0].textContent : ''
    };
  }, PORT + 1);
  check('AI 测试连接成功并显示模型与耗时', /✔ 连接正常：mock-model/.test(aiOk.okText), JSON.stringify(aiOk));
  check('批量生成后卡片显示 AI 简介', aiOk.cards >= 1 && /【AI】/.test(aiOk.sample), JSON.stringify(aiOk));

  await page.setViewport({ width: 420, height: 900 });
  await page.evaluate(() => document.querySelector('.tab[data-tab="radar"]').click());
  await new Promise(r => setTimeout(r, 400));
  const narrow = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    cards: document.querySelectorAll('.card').length,
    clipped: [...document.querySelectorAll('.card')].filter(c => c.scrollWidth > c.clientWidth + 2).length
  }));
  check('侧栏宽度无横向溢出', narrow.overflow <= 2, JSON.stringify(narrow));
  check('侧栏宽度下卡片不裁切', narrow.clipped === 0, 'clipped=' + narrow.clipped);
  await shot(page, '07-sidepanel-radar.png');
  const opened = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.card[data-key]')];
    const target = cards.find(c => /lmarena/.test(c.textContent));
    if (!target) return { error: '未找到带 LMArena 数据的卡片' };
    const btn = [...target.querySelectorAll('button')].find(b => /详情|收起/.test(b.textContent));
    if (btn) btn.click();
    return { name: (target.querySelector('.card-title') || {}).textContent };
  });
  await new Promise(r => setTimeout(r, 300));
  const detailText = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.card[data-key]')];
    const target = cards.find(c => /lmarena/.test(c.textContent));
    const d = target ? target.querySelector('.detail') : null;
    return d ? d.textContent : '';
  });
  check('详情面板显示分类 Elo 与上榜榜单', /分类 Elo/.test(detailText) && /上榜榜单/.test(detailText), (opened.name || '') + ' → ' + detailText.slice(0, 90));
  await shot(page, '08-sidepanel-detail.png');
  await page.evaluate(() => document.querySelector('.tab[data-tab="compare"]').click());
  await new Promise(r => setTimeout(r, 300));
  await shot(page, '09-sidepanel-compare.png');

  check('无未捕获错误', errors.length === 0, errors.slice(0, 4).join(' ;; '));
} catch (err) {
  fails.push('异常: ' + err.message);
  console.error('运行异常:', err.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  aiServer.close();
}

console.log(fails.length ? '\n浏览器渲染测试失败 ' + fails.length + ' 项: ' + fails.join(' / ') : '\n浏览器渲染测试全部通过，截图在 tools/shots/');
process.exit(fails.length ? 1 : 0);
