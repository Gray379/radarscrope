let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch (err) {
  console.error('需要 jsdom 才能跑 UI 冒烟测试（仅开发用途，扩展本体零依赖）：');
  console.error('  cd tools && npm install jsdom --no-save --registry=https://registry.npmmirror.com');
  process.exit(2);
}
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFetch, fixture, fixtureJson, fixtureBytes } from '../tests/helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(here, '..', 'extension');

const md = await fixtureJson('modelsdev.json');
const or = await fixtureJson('openrouter.json');
const hf = await fixtureJson('hf_models.json');
const orank = await fixtureJson('orank.json');
const lbTable = await fixture('livebench_table.csv');
const lbCats = await fixture('livebench_categories.json');
const epochCsv = await fixture('epoch_notable.csv');
const lbIndex = await fixtureJson('livebench_index.json');


installFetch([
  [ /models\.dev/, { body: JSON.stringify(md) } ],
  [ /openrouter\.ai\/api\/v1\/models/, { body: JSON.stringify(or) } ],
  [ /rankings/, { body: JSON.stringify(orank) } ],
  [ /hf-mirror\.com\/api\/datasets/, { body: JSON.stringify([{ type: 'file', path: 'text/latest-00000-of-00001.parquet' }]) } ],
  [ /resolve\/main\/text\/latest/, { body: await fixtureBytes('lmarena.parquet'), type: 'application/octet-stream' } ],
  [ /resolve\/main\/vision\/latest/, { body: await fixtureBytes('lmarena_vision.parquet'), type: 'application/octet-stream' } ],
  [ /hf-mirror\.com/, { body: JSON.stringify(hf) } ],
  [ /livebench\.ai\/$/, { body: lbIndex.html, type: 'text/html' } ],
  [ /main\.[a-z0-9]+\.js/, { body: 'const pe=["2025-05-30","2026-06-25"];' } ],
  [ /categories_/, { body: lbCats } ],
  [ /livebench\.ai\/table_/, { body: lbTable, type: 'text/csv' } ],
  [ /epoch\.ai\//, { body: epochCsv, type: 'text/csv' } ]
]);

const { SOURCES } = await import('../extension/lib/sources/index.js');
const { defaultSettings } = await import('../extension/lib/config.js');
const settings = defaultSettings();
settings.radarWindow = 'all';
settings.arenaBoards = ['text', 'vision'];
const store = {};
for (const src of SOURCES) {
  try {
    const out = await src.run({ settings, prev: null });
    store['src.' + src.id] = { id: src.id, fetchedAt: Date.now(), fetch: { ok: true, at: Date.now(), count: out.partials.length, detail: 'fixture', url: 'fixture' }, items: out.partials, preview: 'fixture', meta: out.meta || {} };
  } catch (err) {
    store['src.' + src.id] = { id: src.id, fetchedAt: 0, fetch: { ok: false, error: err.message, at: 0 }, items: [], preview: '', meta: {} };
  }
}
store.settings = settings;
store.meta = { knownKeys: [], firstRunAt: Date.now(), lastRefreshAt: Date.now() };

const html = await fs.readFile(path.join(EXT, 'ui', 'app.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/ui/app.html?tab=radar', pretendToBeVisual: true });
const { window } = dom;
global.window = window;
global.document = window.document;
global.getComputedStyle = window.getComputedStyle.bind(window);
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
global.devicePixelRatio = 1;
global.location = window.location;
global.URLSearchParams = window.URLSearchParams;
global.Blob = window.Blob;
global.URL.createObjectURL = () => 'blob:fake';
const ctxStub = new Proxy({}, { get: () => () => {}, set: () => true });
window.HTMLCanvasElement.prototype.getContext = () => ctxStub;

const mem = new Map(Object.entries(store));
global.chrome = {
  storage: { local: {
    get(keys) {
      const out = {};
      if (keys === null || keys === undefined) { for (const [k, v] of mem) out[k] = v; return Promise.resolve(out); }
      for (const k of Array.isArray(keys) ? keys : [keys]) if (mem.has(k)) out[k] = mem.get(k);
      return Promise.resolve(out);
    },
    set(obj) { for (const [k, v] of Object.entries(obj)) mem.set(k, v); return Promise.resolve(); },
    remove(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) mem.delete(k); return Promise.resolve(); },
    getBytesInUse() { return Promise.resolve(123456); }
  } },
  runtime: { sendMessage: () => Promise.resolve({ ok: true, alertable: 0 }), getManifest: () => ({ version: 'smoke' }) },
  tabs: { create: () => Promise.resolve() }
};

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ✔ ' + name);
  else { failures++; console.log('  ✖ ' + name + (extra ? '  → ' + extra : '')); }
}

const views = await import('../extension/ui/views.js');
const { mergeAll } = await import('../extension/lib/merge.js');
const { scoreAll } = await import('../extension/lib/scoring.js');

const models = scoreAll(mergeAll(Object.fromEntries(Object.entries(store).filter(([k]) => k.startsWith('src.')))), settings);
console.log('数据准备:', models.length, '个模型');

const state = {
  settings, models, data: store, sources: SOURCES, now: Date.now(), tab: 'radar',
  query: '', window: 'all', sort: 'hotness',
  filters: { openWeights: false, free: false, vision: false, scored: false, priced: false, minCoverage: 0, minHotness: 0, vendor: null },
  selected: new Set(), expanded: new Set(), refreshing: false, progress: [], usage: null
};
const actions = {
  setFilter() {}, toggleSelect(k) { state.selected.has(k) ? state.selected.delete(k) : state.selected.add(k); },
  toggleExpand() {}, refresh() {}, saveSettings() {}, exportAs() {}, copyTable() {}, exportAll() {}, exportSettings() {}, exportDiag() {}, clearAll() {}, clearSelection() {}
};

const radar = views.renderRadar(state, actions);
check('雷达页渲染卡片', radar.querySelectorAll('.card').length > 5, 'cards=' + radar.querySelectorAll('.card').length);
check('雷达页含热度分与价格', radar.textContent.includes('热度') && /[$¥]/.test(radar.textContent));
const firstCard = radar.querySelector('.card');
check('卡片包含时间与来源标签', firstCard.querySelectorAll('.chip').length >= 2, 'chips=' + firstCard.querySelectorAll('.chip').length);
check('卡片带中文简介', Boolean(firstCard.querySelector('.card-desc')) && /模型/.test(firstCard.querySelector('.card-desc').textContent), (firstCard.querySelector('.card-desc') || {}).textContent);
const expandedCard = views.renderDetail(models[0], actions, state);
check('详情页含模型说明与上游英文原文', expandedCard.textContent.includes('模型说明') && Boolean(expandedCard.querySelector('.desc-box')), expandedCard.querySelector('.desc-box') ? 'ok' : 'missing');
check('详情页提示可配置 AI 接入', expandedCard.textContent.includes('AI 接入'));

state.settings.autoWidenMin = 10;
state.models = models;
const narrow = { ...state, window: '1d' };
const narrowList = views.renderRadarList(narrow, actions);
const narrowCount = views.resolveRadarList(models, narrow);
check('时间窗不足 10 个时自动放宽并提示', narrowList.querySelectorAll('.notice').length === 1 && narrowCount.widened, 'window=' + narrowCount.window + ' n=' + narrowCount.list.length);
check('自动放宽后按原始窗口提示', narrowList.textContent.includes('24h 内只有'), narrowList.querySelector('.notice') ? narrowList.querySelector('.notice').textContent.slice(0, 40) : 'missing');
state.settings.autoWidenMin = 0;
check('关闭自动放宽后不再提示', views.renderRadarList(narrow, actions).querySelectorAll('.notice').length === 0);
state.settings.autoWidenMin = 10;

const aiBar = views.renderAiBar({ ...state, aiDescs: {}, aiJob: {}, settings: { ...state.settings, ai: { baseUrl: 'https://api.example.com/v1', apiKey: 'k', model: 'm', batchLimit: 5 } } }, actions);
check('配好 AI 后雷达页出现生成按钮', aiBar.textContent.includes('AI 生成中文简介'));

const priced = models.filter(m => m.price.blended !== null && m.price.prompt !== null);
const picked = [priced[0], priced[1], models.find(m => m.openWeights === true)];
for (const p of picked) state.selected.add(p.key);
check('能选满 3 个模型', state.selected.size === 3, 'size=' + state.selected.size);
const cmp = views.renderCompare(state, actions);
const rows = cmp.querySelectorAll('tbody tr');
check('对比表包含全部字段行', rows.length >= 20, 'rows=' + rows.length);
check('对比表有 3 个模型列', cmp.querySelectorAll('thead th').length === 4, 'th=' + cmp.querySelectorAll('thead th').length);
check('对比表标记最优值', cmp.querySelectorAll('td.best').length >= 3, 'best=' + cmp.querySelectorAll('td.best').length);

const chart = views.renderChart(state, actions);
check('图表页生成 canvas', Boolean(chart.querySelector('canvas')));

const diag = views.renderDiag(state, actions);
check('诊断页列出全部数据源', diag.querySelectorAll('.card').length === SOURCES.length, 'cards=' + diag.querySelectorAll('.card').length);
check('诊断页含原始响应片段', diag.querySelectorAll('pre').length === SOURCES.length);

const cfg = views.renderSettings(state, actions);
check('设置页含权重滑块', cfg.querySelectorAll('input[type=range]').length >= 5, 'ranges=' + cfg.querySelectorAll('input[type=range]').length);
check('设置页含数据源开关', cfg.querySelectorAll('input[type=checkbox]').length >= SOURCES.length);
check('设置页含 AI 接入区块（地址/Key/模型/测速按钮）', cfg.textContent.includes('AI 接入') && cfg.querySelectorAll('input[list=ai-base-hints]').length === 1 && cfg.textContent.includes('测试连接'));
check('设置页含常见服务商地址提示', cfg.textContent.includes('api.deepseek.com') && cfg.textContent.includes('localhost:11434'));
check('设置页含列表自动放宽设置', cfg.textContent.includes('个时自动放宽时间窗') && cfg.textContent.includes('雷达列表'));

const filtered = views.applyFilters(state.models, { ...state, window: '30d', now: Date.now(), query: '', filters: state.filters });
check('30 天窗口过滤生效', filtered.length > 0 && filtered.length < models.length, filtered.length + '/' + models.length);
const searched = views.applyFilters(state.models, { ...state, query: 'claude', filters: state.filters });
check('搜索生效', searched.length > 0 && searched.every(m => (m.name + (m.ids || []).join(' ')).toLowerCase().includes('claude')), 'hits=' + searched.length);
const sortedPrice = views.sortModels(state.models, 'price');
check('按价格排序', sortedPrice[0].price.blended <= sortedPrice[sortedPrice.length - 1].price.blended);

await import('../extension/ui/app.js');
await new Promise(r2 => setTimeout(r2, 600));
const view = document.getElementById('view');
check('app.js 启动后渲染出内容', view.children.length > 0 && view.textContent.length > 200, 'len=' + view.textContent.length);
check('顶部显示更新时间', document.getElementById('updated').textContent.length > 0);
const tabs = [...document.querySelectorAll('.tab')];
check('页签数量正确', tabs.length === 5, 'tabs=' + tabs.length);
for (const tb of tabs) {
  tb.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 60));
  const ok = view.children.length > 0 && view.textContent.length > 30;
  check('切换到「' + tb.textContent.trim() + '」页签有内容', ok, 'len=' + view.textContent.length);
}

console.log(failures ? '\n失败 ' + failures + ' 项' : '\nUI 冒烟测试全部通过');
process.exit(failures ? 1 : 0);
