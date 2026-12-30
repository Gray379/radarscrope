import { domestic, guideBySeries, isGraduateSource, sourceTags } from './domestic.js';
import { topics, seeds, series } from './catalog.js';
export const rules = [
  /图像|视觉|分割|视频理解|视频分析|视频结构|目标检测|跟踪|目标识别|\bOCR\b|\bvision\b|image (analysis|classification|recognition)|segmentation|object detect|tracking|video understanding|table recognition/i,
  /图像增强|超分|复原|重建|低光|计算摄影|去雾|去噪|去模糊|image restor|super.resolution|denois|deblur|image enhancement|computational photography/i,
  /多模态|图文|视觉语言|视频问答|multimodal|multi-modal|vision.language|\b(VLM|VQA|MLLM)\b/i,
  /智能体|工具调用|代理系统|\bagent(s|ic)?\b|tool use|function calling|computer use/i,
  /加速|推理部署|边缘|量化|端侧|算子|算力|异构|芯片|\bGPU\b|AI inference|inference engine|quantization|latency|model compression|deployment|edge ai/i,
  /具身|机器人|自动驾驶|无人机|空间智能|robot|embodied|autonomous driving|physical ai|\bVLA\b/i,
  /知识库|检索增强|文档解析|\brag\b|retrieval.augmented|knowledge (base|graph)|document parsing/i,
  /模型评测|模型评估|大模型评测|对齐|强化学习|benchmark|reward model|reinforcement learning|model eval|llm eval|reasoning|post.training/i,
  /推荐系统|搜索|召回|检索|排序|广告算法|recommend(er|ation)|ranking|retrieval|search engine|recsys/i,
  /数学建模|研数赛|华为杯.*数模|运筹优化|数学模型|apmcm|mathematical model(?:l)?ing|operations research/i,
  /统计建模|统计分析|计量经济|数据分析|统计调查|statistical model|data analysis/i,
  /市场调查|正大杯|市调大赛|市场调研|商业分析|market research|business analytics/i,
  /装备创新|工程设计|智慧城市|创[“”]?芯|芯片设计|科技发明|工程实践|电子设计|工业设计|engineering design/i,
  /挑战杯|大学生创新大赛|创新创业|创业计划|entrepreneurship/i,
  /操作系统|开源创新|基础软件|operating systems?|open.source software/i
];
export function tags(str) {
  return topics.filter((_, i) => rules[i].test(str));
}
export const DAY = 86400000,
  HOUR = 3600000;
export const day = (now = Date.now()) => new Date(now + 8 * HOUR).toISOString().slice(0, 10);
export const time = (s) => Date.parse(s + (s.length === 10 ? 'T23:59:59' : '') + '+08:00');
export const delta = (s, now = Date.now()) =>
  Math.round((Date.parse(s.slice(0, 10)) - Date.parse(day(now))) / DAY);
export const group = (r) => r.group || r.id;
export const key = (r, e) => group(r) + '|' + e.join('|');
export const events = (r, u) =>
  [...(r.events || []), ...(u.extra?.[group(r)] || [])].sort((a, b) => time(a[1]) - time(b[1]));
export const done = (r, e, u) => !!u.done?.[key(r, e)];
export const todo = (r, u, now = Date.now()) => events(r, u).filter((e) => !done(r, e, u) && time(e[1]) >= now);
export function ended(r, u, now = Date.now()) {
  const ev = events(r, u);
  return r.closed || !!(!r.guide && ev.length && ev.every((e) => time(e[1]) < now));
}
export const followed = (r, u) => !!(u.saved?.[r.id] || u.follows?.[r.series]);
export function records(db, u) {
  return [...seeds, ...domestic, ...(u.custom || []), ...Object.values(db.live || {})].map((x) => {
    const patch = db.changes?.[x.id] || {};
    return { ...x, ...patch, group: x.group || x.id, heat: db.heat?.[x.group || x.id] };
  });
}
export function phase(r, u, now = Date.now()) {
  if (ended(r, u, now)) return '已结束';
  if (r.review) return '变更待核';
  if (r.closedReg) return '报名已止';
  if (r.guide) return r.status;
  if (r.pending) return '待核实';
  const ev = events(r, u);
  if (ev.some(([l, d]) => l === '开放报名' && time(d) >= now && d.slice(0, 10) > day(now))) return '即将开放';
  if (ev.some(([l, d]) => l === '报名' && time(d) < now)) return '报名已止';
  if (!todo(r, u, now).length) return ev.length ? '已处理' : '命题已发';
  return r.series === 'feed' ? '平台列出' : '按通知进行';
}
export function domesticEntry(r) {
  return !!(
    r.guide ||
    r.native ||
    (r.series !== 'feed' && r.series !== 'manual' && r.series !== 'yolo' && series[r.series])
  );
}
export function points(r, u) {
  const t = u.prefs.topics;
  return (
    (r.featured && !r.guide ? 100 : 0) +
    (domesticEntry(r) ? 55 : 0) +
    (r.guide && r.series !== 'apmcm' ? 8 : 0) +
    (r.tags?.some((i) => t.includes(i)) ? 30 : 0) +
    (r.tags?.includes('通用视觉') ? 6 : 0) +
    (['独立研组', '研究生为主', '学生专属'].includes(r.aud) ? 20 : 0) +
    (r.aud === '公开赛' ? 0 : 3) +
    (r.priority ? 12 : 0)
  );
}
export function reminders(items, u, now = Date.now()) {
  const seen = new Set(),
    out = [];
  for (const r of items) {
    if (
      !followed(r, u) ||
      u.hide[r.id] ||
      r.closed ||
      r.missing ||
      u.prefs.muted?.includes(r.source) ||
      (r.source === 'school' && !u.prefs.schoolUrl)
    )
      continue;
    for (const e of events(r, u)) {
      if (done(r, e, u) || (r.closedReg && e[0] === '报名')) continue;
      const left = delta(e[1], now);
      if (time(e[1]) < now || left > 14) continue;
      const n = [0, ...u.prefs.reminders].sort((a, b) => a - b).find((v) => left <= v);
      if (n == null) continue;
      const id = key(r, e) + '@' + n;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        card: r.id,
        text:
          (['manual', 'feed', 'school'].includes(r.series) ? r.title : series[r.series] || r.title) +
          ' · ' +
          e[0] +
          ' ' +
          e[1].replace('T', ' '),
        due: time(e[1])
      });
    }
  }
  return out.sort((a, b) => a.due - b.due);
}
export function url(s, base) {
  try {
    const u = new URL(s, base);
    if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password) return u.href;
  } catch {}
  return '';
}
export function hash(s) {
  let n = 2166136261;
  for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n >>> 0).toString(36);
}
export function csv(s) {
  const rows = [];
  let row = [],
    q = false,
    v = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      if (q && s[i + 1] === '"') {
        v += '"';
        i++;
      } else q = !q;
    } else if (!q && (c === ',' || c === '\n')) {
      row.push(v.replace(/\r$/, ''));
      v = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else v += c;
  }
  if (q) throw Error('CSV 文件不完整');
  if (v || row.length) {
    row.push(v);
    rows.push(row);
  }
  const header = rows.shift()?.map((x) => x.trim());
  if (
    !['contest_no', 'official_url', 'title', 'status', 'submission_deadline_utc'].every((k) =>
      header?.includes(k)
    ) ||
    !rows.length
  )
    throw Error('清单字段变化');
  return rows
    .filter((r) => r.length === header.length)
    .map((r) => Object.fromEntries(header.map((k, i) => [k, r[i]])));
}
function local(t) {
  return t && Number.isFinite(Date.parse(t)) ? new Date(Date.parse(t) + 8 * HOUR).toISOString().slice(0, 16) : '';
}
export function fromCSV(s, now = Date.now()) {
  const result = [];
  const rows = csv(s);
  if (!rows.some((r) => r.contest_no && r.official_url)) throw Error('未识别到比赛');
  for (const row of rows) {
    const { title, summary, contest_no, who_can_enter, restricted_to, format } = row;
    const link = url(row.official_url);
    if (!link || !title || !contest_no || !['registration_closed', 'open'].includes(row.status)) continue;
    const reg = local(row.registration_deadline_utc),
      sub = local(row.submission_deadline_utc);
    if (sub && time(sub) < now) continue;
    if (/swcontest\.com\.cn|ultralytics\.com\/challenge|bmedesign\.cn/.test(link)) continue;
    if (/power electronics|power module|business plan|senryu/i.test(title + ' ' + summary)) continue;
    const signals = tags([title, row.tags, summary].join(' '));
    const eligible = [who_can_enter, restricted_to].join(' ');
    if (
      /only (high school|undergraduates)|high school students only|US residents only|Korean citizens only|Indian students only|only for high school|US residents 18|students in .+ only$|Korean nationals|only, in person in Japan/i.test(
        eligible
      )
    )
      continue;
    if (
      /illustration contest|AIMV creation|short film|short video|films?\b|video ad|animation|video creation|video generation; advertising|AI art\b/i.test(
        title + ' ' + row.tags
      ) &&
      format !== 'Leaderboard'
    )
      continue;
    if (!signals.length) continue;
    const students =
      /(student|universit|college|enrolled)/i.test(restricted_to) &&
      !/(compan|employ|research inst|staff|professional)/i.test(restricted_to);
    result.push({
      id: 'csv-' + contest_no,
      series: 'feed',
      edition: row.organizer || row.platform || contest_no,
      title: title.slice(0, 145),
      tags: signals,
      kind: format === 'Leaderboard' ? '榜单赛' : format === 'Hackathon' ? '作品赛' : '其他',
      team:
        (who_can_enter || '资格待核实') +
        (row.team_max ? ' · 最多 ' + row.team_max + ' 人' : '') +
        (restricted_to ? ' · ' + restricted_to : ''),
      aud: students ? '学生资格待核' : restricted_to ? '条件受限' : '公开赛',
      desc: summary || '',
      proof: 'AI Contest 汇总，尚待官网核验。平台显示的奖金为全赛奖金或奖品信息。',
      cost: '费用与资源待核实' + (row.prize ? '。平台奖励信息 · ' + row.prize : ''),
      url: link,
      events: [reg && ['报名', reg], sub && ['提交', sub]].filter(Boolean),
      closedReg: row.status === 'registration_closed' || !!(reg && time(reg) < now),
      date: local(row.added_utc)?.slice(0, 10),
      links: [['清单详情', url(row.page_url)]],
      ref: contest_no
    });
  }
  return result;
}
export function plain(s) {
  return s
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:nbsp|ensp|emsp|#160);/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}
function field(s, re) {
  return plain(s.match(re)?.[1] || '');
}
function bt(s) {
  return s
    .normalize('NFKC')
    .replace(/[\s“”"‘’·《》、，：:]/g, '')
    .replace(/第([一二三四五六七八九十两\d]+)届/g, (_, n) => {
      if (/^\d+$/.test(n)) return '第' + n + '届';
      const digit = (v) => '零一二三四五六七八九'.indexOf(v);
      const [a, b] = n.split('十');
      return '第' + (b === undefined ? digit(a) : (a ? digit(a) : 1) * 10 + (b ? digit(b) : 0)) + '届';
    });
}
export function parsePage(src, html, base) {
  const cp = isGraduateSource(src);
  const results = new Map();
  let matched = 0;
  function add(title, href, date, blurb = '', suffix = '') {
    if (!href || !title) return;
    matched++;
    if (/征集/.test(title) && !(src === 'school' && /作品|项目|团队|报名|预选|选拔|培育/.test(title))) return;
    if (
      /获奖|入围|公示|参赛证明|证书|通讯录|师资培训|缴费发票|评阅|志愿者|成绩查询|颁奖|决赛结果|报销|评审专家|发票|志愿|报到|培训会|启动会|颁奖|专家库|报名已截止|赛题一览|会议报名|评审结果|评委|招募评/.test(
        title
      )
    )
      return;
    if (
      guideBySeries[src] &&
      !/举办|启动|邀请函|报名|征文|赛题|通知|延期|参赛|指南|命题|章程|比赛时间/.test(title)
    )
      return;
    if (src === 'school' && !/竞赛|大赛|挑战赛|赛道|赛题|校赛|选拔赛|挑战杯|研数赛|正大杯|市调赛|研电赛/.test(title)) return;
    const s = src === 'news' ? 'aic' : src;
    const seed = seeds.find((x) => x.url.split('?')[0] === href.split('?')[0] && src === 'ed');
    const id = seed ? seed.id : s + '-' + hash(src === 'c4' ? title : href);
    if (seed) {
      results.set(id, { ...seed, native: true });
      return;
    }
    const tag = sourceTags(src, tags(title + ' ' + blurb));
    results.set(id, {
      id,
      series: s,
      title: title.slice(0, 150),
      date: date || '',
      url: href,
      kind: '公告',
      native: true,
      aud: guideBySeries[src]?.aud || (cp ? '研究生为主' : '资格待核'),
      tags: tag,
      pending: true,
      priority: tag.length > 0 || /报名|命题|邀请函|参赛通知|延期|赛题|参赛指南/.test(title),
      desc: blurb.slice(0, 190) || '发现新公告，点击原文核对具体赛道、参赛对象和截止时间。',
      proof: '来源为公开通知，资格、认可和赛程请依据原文。',
      suffix
    });
  }
  if (src === 'c4') {
    for (const x of html.matchAll(/<p[^>]+class=["']info-text["'][^>]*>([\s\S]*?)<\/p>/gi))
      add(plain(x[1]), base, '');
  } else {
    for (const x of html.matchAll(/<a\b([^>]*?)href\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const href = url(x[2].replaceAll('&amp;', '&'), cp ? 'https://cpipc.acge.org.cn/' : base),
        body = x[4];
      const title = field(x[1] + x[3], /\btitle=["']([^"']+)["']/i);
      if (!href) continue;
      if (
        cp &&
        href.startsWith(
          'https://cpipc.acge.org.cn/cw/contestNews/detail/' +
            (guideBySeries[src]?.cpId ? guideBySeries[src].cpId + '/' : '')
        )
      ) {
        const ym = field(body, /class="date [^"]*">([^<]+)/),
          d = field(body, /class="day [^"]*">([^<]+)/);
        add(
          title || field(body, /class="(?:h |t1 )[^"]*">([^<]+)/),
          href.split('?')[0] + '?page=0',
          ym && d ? ym + '-' + d.padStart(2, '0') : d,
          field(body, /class="t2 [^"]*">([\s\S]*?)<\/div>/)
        );
      } else if (src === 'aic' && href.startsWith('https://www.aicomp.cn/tracks/tracks-1/'))
        add(field(body, /<h5[^>]*>([\s\S]*?)<\/h5>/), href, '');
      else if (src === 'news' && href.startsWith('https://www.aicomp.cn/notice/')) {
        const d = body.match(/<span>(\d\d-\d\d)<\/span>\s*(20\d\d)/);
        add(
          field(body, /<h6[^>]*>([\s\S]*?)<\/h6>/),
          href,
          d ? d[2] + '-' + d[1] : '',
          field(body, /<p[^>]*>([\s\S]*?)<\/p>/)
        );
      } else if (src === 'school' && new URL(href).origin === new URL(base).origin && href !== base)
        add(title || plain(body), href, '');
    }
  }
  if (src === 'school' && !results.size) throw Error('未识别可读的竞赛链接');
  if (!matched) throw Error('未识别公告，可能改版或需要登录');
  return Array.from(results.values()).slice(0, 60);
}
export function detail(html) {
  const body = plain(
    html
      .split('articleContent">')
      .at(1)
      ?.split(/上一条|下一条|上一篇|下一篇|返回列表|<script|<div class="footer"|<!--/)[0] || ''
  );
  if (body.length < 16) throw Error('正文暂不可读');
  return {
    body,
    views:
      Number(
        plain(html)
          .match(/阅读次数[：:]\s*([\d,]+)/)?.[1]
          .replaceAll(',', '')
      ) || 0
  };
}
// Only infer dates tied to an explicit deadline and a four-digit year.
export function noticeDates(text) {
  const found = new Map();
  const clean = text.normalize('NFKC').replace(/[\s\u3000]/g, '');
  const pattern =
    /(报名|作品提交|提交作品|初赛提交|资格审查)(?:时间|日期|通道|工作)?(?:将于|于|延长至|延期至|调整至|截止(?:时间|日期)?(?:为|至|到|调整为)?|时间截至|截至)(?:为|:)?(20\d{2})[年./-](\d{1,2})[月./-](\d{1,2})(?:日|号)?(?:北京时间)?(?:(\d{1,2})[:时点](\d{2})?)?/g;
  for (const m of clean.matchAll(pattern)) {
    if (/会议|启动会|参会|培训|讲座|征题|宣讲会/.test(clean.slice(Math.max(0, m.index - 14), m.index))) continue;
    if (/将于|于20/.test(m[0]) && !/截止|结束|关闭/.test(clean.slice(pattern.lastIndex, pattern.lastIndex + 6)))
      continue;
    const pad = (n) => String(n || 0).padStart(2, '0');
    const date = m[2] + '-' + pad(m[3]) + '-' + pad(m[4]) + (m[5] ? 'T' + pad(m[5]) + ':' + pad(m[6]) : '');
    const name = m[1] === '提交作品' ? '作品提交' : m[1];
    if (validDate(date)) found.set(name, date);
  }
  return [...found];
}
export function signature(r) {
  return hash(bt([r.title, r.desc, r.team, r.closedReg, JSON.stringify(r.events), r.suffix].join('|')));
}
export function classifyChange(row, old) {
  if (!old) return '新发布';
  return signature(old) !== signature(row) ? '有更新' : '';
}
export function validDate(s) {
  if (!/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(s) || !Number.isFinite(time(s))) return false;
  return day(time(s)) === s.slice(0, 10);
}
