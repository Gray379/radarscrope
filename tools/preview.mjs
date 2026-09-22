import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFetch, fixture, fixtureJson, fixtureBytes } from '../tests/helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(here, '..', 'extension');
const PORT = Number(process.argv[2] || 8787);

const md = await fixtureJson('modelsdev.json');
const or = await fixtureJson('openrouter.json');
const hf = await fixtureJson('hf_models.json');
const orank = await fixtureJson('orank.json');
const lbTable = await fixture('livebench_table.csv');
const lbCats = await fixture('livebench_categories.json');
const epochCsv = await fixture('epoch_notable.csv');
const lbIndex = await fixtureJson('livebench_index.json');
const aa = await fixtureJson('artificialanalysis.json');

installFetch([
  [ /models\.dev/, { body: JSON.stringify(md) } ],
  [ /openrouter\.ai\/api\/v1\/models/, { body: JSON.stringify(or) } ],
  [ /rankings/, { body: JSON.stringify(orank) } ],
  [ /hf-mirror\.com\/api\/datasets/, { body: JSON.stringify([{ type: 'file', path: 'text/latest-00000-of-00001.parquet' }]) } ],
  [ /resolve\/main\/text\/latest/, { body: await fixtureBytes('lmarena.parquet'), type: 'application/octet-stream' } ],
  [ /resolve\/main\/vision\/latest/, { body: await fixtureBytes('lmarena_vision.parquet'), type: 'application/octet-stream' } ],
  [ /hf-mirror\.com/, { body: JSON.stringify(hf) } ],
  [ /huggingface\.co/, { body: JSON.stringify(hf) } ],
  [ /livebench\.ai\/$/, { body: lbIndex.html, type: 'text/html' } ],
  [ /main\.[a-z0-9]+\.js/, { body: 'const pe=["2025-05-30","2026-06-25"];' } ],
  [ /categories_/, { body: lbCats } ],
  [ /livebench\.ai\/table_/, { body: lbTable, type: 'text/csv' } ],
  [ /epoch\.ai\//, { body: epochCsv, type: 'text/csv' } ],
  [ /artificialanalysis/, { body: JSON.stringify(aa) } ]
]);

const { SOURCES } = await import('../extension/lib/sources/index.js');
const { defaultSettings } = await import('../extension/lib/config.js');

const settings = defaultSettings();
settings.aaApiKey = 'preview-key';
settings.radarWindow = 'all';
settings.arenaBoards = ['text', 'vision'];
settings.enabled.artificialanalysis = true;
settings.enabled.lmarena = true;

const seed = { settings, meta: { knownKeys: [], firstRunAt: Date.now(), lastRefreshAt: Date.now() } };
for (const src of SOURCES) {
  try {
    const t0 = Date.now();
    const out = await src.run({ settings, prev: null });
    seed['src.' + src.id] = {
      id: src.id,
      fetchedAt: Date.now(),
      fetch: { ok: true, at: Date.now(), ms: Date.now() - t0, count: out.partials.length, detail: (out.notes && out.notes.detail) || '', url: (out.notes && out.notes.url) || '(fixture)' },
      items: out.partials,
      preview: (out.preview || '').slice(0, 1200),
      meta: out.meta || {}
    };
    console.log('  seed', src.id, out.partials.length, '条');
  } catch (err) {
    console.log('  seed', src.id, '失败:', err.message);
  }
}

const seedJs = 'window.__LLM_RADAR_PREVIEW__=true;const __DATA=' + JSON.stringify(seed) + ';const __mem=new Map(Object.entries(__DATA));' +
  'window.chrome={storage:{local:{' +
  'get(keys){const out={};if(keys===null||keys===undefined){for(const[k,v]of __mem)out[k]=v;return Promise.resolve(out);}' +
  'for(const k of Array.isArray(keys)?keys:[keys])if(__mem.has(k))out[k]=__mem.get(k);return Promise.resolve(out);},' +
  'set(obj){for(const[k,v]of Object.entries(obj))__mem.set(k,v);return Promise.resolve();},' +
  'remove(keys){for(const k of Array.isArray(keys)?keys:[keys])__mem.delete(k);return Promise.resolve();},' +
  'getBytesInUse(){return Promise.resolve(JSON.stringify([...__mem.values()]).length);}}},' +
  'runtime:{sendMessage(){return Promise.resolve({ok:true,alertable:0});},getManifest(){return{version:"preview"};}},' +
  'tabs:{create(){return Promise.resolve();}}};';

const appHtml = await fs.readFile(path.join(EXT, 'ui', 'app.html'), 'utf8');
const previewHtml = appHtml.replace('<script type="module" src="app.js"></script>', '<script src="/__seed.js"></script>\n<script type="module" src="app.js"></script>');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/' || p === '/index.html') {
      res.writeHead(302, { location: '/preview.html' });
      return res.end();
    }
    if (p === '/preview.html') {
      res.writeHead(302, { location: '/ui/preview.html' });
      return res.end();
    }
    if (p === '/ui/preview.html') {
      res.writeHead(200, { 'content-type': MIME['.html'] });
      return res.end(previewHtml);
    }
    if (p === '/__seed.js') {
      res.writeHead(200, { 'content-type': MIME['.js'] });
      return res.end(seedJs);
    }
    const file = path.join(EXT, decodeURIComponent(p));
    if (!file.startsWith(EXT)) {
      res.writeHead(403);
      return res.end('forbidden');
    }
    const body = await fs.readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch (err) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404 ' + p);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('\n预览服务已启动（使用内置夹具数据，无需联网）');
  console.log('  打开: http://127.0.0.1:' + PORT + '/ui/preview.html');
  console.log('  真实页面（需装扩展）: chrome://extensions → 加载已解压的扩展程序 → extension/');
  console.log('  Ctrl+C 退出\n');
});
