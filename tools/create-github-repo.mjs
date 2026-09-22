#!/usr/bin/env node
const OWNER = process.env.GH_OWNER || 'Gray379';
const REPO = process.env.GH_REPO || 'llm-radar';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const DESCRIPTION = 'Chrome 扩展：聚合 OpenRouter / models.dev / HuggingFace / LiveBench / Epoch AI / LMArena 等公开数据源，实时发现高热度新模型，并按价格与多榜单 Elo 做性能对比';
const TOPICS = ['chrome-extension', 'llm', 'model-comparison', 'llm-pricing', 'lmarena', 'leaderboard', 'openrouter', 'manifest-v3'];

if (!TOKEN) {
  console.error('缺少 GH_TOKEN 环境变量。用法：');
  console.error('  GH_TOKEN=<你的 PAT> node tools/create-github-repo.mjs');
  console.error('PAT 需要权限：fine-grained 勾选 Contents: Read and write + Administration: Read and write（或 classic 的 repo scope）');
  process.exit(2);
}

const api = 'https://api.github.com';
const headers = {
  authorization: 'Bearer ' + TOKEN,
  accept: 'application/vnd.github+json',
  'user-agent': 'llm-radar-uploader',
  'content-type': 'application/json'
};

async function call(method, path, body) {
  const res = await fetch(api + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
  return { ok: res.ok, status: res.status, data };
}

const me = await call('GET', '/user');
if (!me.ok) {
  console.error('Token 校验失败:', me.status, JSON.stringify(me.data).slice(0, 200));
  process.exit(1);
}
const login = me.data.login;
console.log('已认证为:', login);

let repoRes = await call('GET', '/repos/' + OWNER + '/' + REPO);
if (repoRes.ok) {
  console.log('仓库已存在:', repoRes.data.html_url, '| private =', repoRes.data.private);
} else {
  repoRes = await call('POST', '/user/repos', {
    name: REPO,
    private: true,
    description: DESCRIPTION,
    has_issues: true,
    has_wiki: false,
    has_projects: false,
    auto_init: false
  });
  if (!repoRes.ok) {
    console.error('创建仓库失败:', repoRes.status, JSON.stringify(repoRes.data).slice(0, 300));
    process.exit(1);
  }
  console.log('已创建私有仓库:', repoRes.data.html_url);
}

const patch = await call('PATCH', '/repos/' + OWNER + '/' + REPO, { description: DESCRIPTION, private: true });
if (patch.ok) console.log('About 描述已设置（中文）');
else console.warn('描述设置失败:', patch.status);

const topics = await call('PUT', '/repos/' + OWNER + '/' + REPO + '/topics', { names: TOPICS });
if (topics.ok) console.log('topics 已设置:', TOPICS.join(', '));
else console.warn('topics 设置失败:', topics.status, JSON.stringify(topics.data).slice(0, 120));

const remote = 'https://github.com/' + OWNER + '/' + REPO + '.git';
console.log('\n远端地址:', remote);
console.log('接下来推送:');
console.log('  git remote add origin ' + remote + '   # 若已存在则 git remote set-url origin ...');
console.log('  git push -u origin main');
