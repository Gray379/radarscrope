import { domestic, extraTopics, graduateFeeds } from './domestic.js';
export const STAMP = '2026-12-30';
export const topics = [
  '通用视觉',
  '图像复原',
  '多模态',
  'Agent',
  '推理部署',
  '具身智能',
  'RAG',
  '模型评测',
  '搜索推荐',
  ...extraTopics
];
export const basePrefs = {
  topics: [...topics.slice(0, 6), ...extraTopics],
  topicVersion: 2,
  notify: true,
  open: false,
  school: '',
  schoolUrl: '',
  reminders: [14, 7, 3, 1],
  muted: []
};
export function preferences(saved = {}) {
  const prefs = { ...basePrefs, ...saved };
  if (saved.topics && !saved.topicVersion) prefs.topics = [...new Set([...saved.topics, ...extraTopics])];
  return prefs;
}
export const series = {
  ...Object.fromEntries(domestic.map((x) => [x.series, x.name])),
  sw: '全国大学生软件创新大赛',
  ed: '中国研究生电子设计竞赛',
  ai: '中国研究生人工智能创新大赛',
  aic: '全球校园人工智能算法精英大赛',
  c4: '中国高校计算机大赛 · 人工智能创意赛',
  bme: '全国大学生生物医学工程创新设计竞赛',
  soft: '中国软件杯',
  school: '校内通知',
  yolo: 'Ultralytics YOLO27 Challenge',
  feed: 'AI Contest',
  manual: '手动收录'
};
const api = 'https://cpipc.acge.org.cn/cw/';
const docs = 'https://staticfile.eduplus.net/athena/richText/';
const notice = docs + '9ed9abcb41cc4cbda5351373a43fa9d1.pdf';
const rules = docs + '1230224757df426f932c1e33bccb4ba6.pdf';
const aiId = '2c9088a5696cbf370169a3f8101510bd';
export const feeds = {
  ...graduateFeeds,
  ed: ['研电赛 · 大赛通知', api + 'contestNews/list/6/1'],
  ai: ['研究生人工智能创新大赛 · 通知', api + 'contestNews/list/' + aiId + '/1'],
  aic: ['全智赛 · 算法挑战', 'https://www.aicomp.cn/tracks/tracks-1'],
  news: ['全智赛 · 官网公告', 'https://www.aicomp.cn/'],
  c4: ['C4-AI · 创意赛', 'https://developer.huaweicloud.com/c4ai.html'],
  feed: [
    'AI Contest · 每日数据',
    'https://raw.githubusercontent.com/nietzsci/AiContestInfo/main/data/ai_competitions.csv'
  ]
};
const sw = {
  series: 'sw',
  edition: '第二十届',
  kind: '作品赛',
  aud: '学生专属',
  featured: true,
  group: 'sw20',
  date: STAMP,
  team: '研究生可报，可跨校。学生最多 4 人，指导教师最多 2 人。每人限一队，每队限一件作品。',
  cost: '初赛必交项目计划书，Beta 程序和演示视频可选。手机端须基于 Android。核对校内期限及差旅。',
  proof:
    '全国总决赛一等奖团队全员可获 OPPO 校招绿卡，免简历筛选及笔试，进入含测评的面试环节。另有 20 个实习岗位，原则上每个一等奖团队 1 人。具体以 OPPO 规定为准。',
  events: [
    ['报名', '2027-01-15T18:00'],
    ['初赛计划书', '2027-01-15T18:00']
  ],
  links: [
    ['正式通知 · 资格与提交', notice + '#page=6'],
    ['招聘激励', notice + '#page=8'],
    ['报名官网', 'https://www.swcontest.com.cn/'],
    ['赛程', docs + '23fc2521ca6340d9990f4feb01d467c4.pdf']
  ]
};
const ed = {
  series: 'ed',
  edition: '第二十二届',
  kind: '作品赛',
  aud: '研究生为主',
  featured: true,
  group: 'ed22',
  date: '2026-12-22',
  team: '平台列出 2–3 名学生和 1–2 名指导教师，不接受个人。部分本科生有例外，新届组队以正式章程为准。',
  cost: '须有飞腾 CPU 实机。可申请免费借用限量开发板，其他费用待核实。',
  proof: '研究生创新实践系列大赛。企业命题要求硬件实测、基线对照和性能归因。未核实校招直通权益。',
  events: [],
  url: api + 'contestNews/detail/6/2c908015a273a20001a29b5eaa392879?page=0',
  links: [
    ['平台规则', api + 'hp/6'],
    ['赛事介绍', api + 'contestIntrol/6']
  ]
};
export const seeds = [
  {
    ...sw,
    id: 'sw-video',
    title: 'AI + 影像 · 移动摄影与视频创作',
    tags: ['通用视觉', '多模态', '图像复原'],
    url: rules + '#page=7',
    desc: '可做长视频高光检索与智能剪辑。用片段命中率、重复率和端侧延迟讲清模型改进。'
  },
  {
    ...ed,
    id: 'ed-video',
    title: '飞腾 · 边缘视频结构化分析',
    tags: ['通用视觉', '推理部署'],
    desc: '从检测、跨帧跟踪到实机推理。适合展示多路视频吞吐量、精度和时延的取舍。'
  },
  {
    ...sw,
    id: 'sw-agent',
    title: 'AI 融入日常 · 终端智能体验',
    tags: ['Agent', '多模态', '推理部署'],
    url: rules + '#page=5',
    desc: '可选视觉智能体，结合屏幕理解、任务规划和跨应用协作。建议测任务完成率与异常恢复。和影像题同届限选一题。'
  },
  {
    ...ed,
    id: 'ed-agent',
    title: '飞腾 · 多模态感知与决策执行',
    tags: ['具身智能', 'Agent', '通用视觉', '多模态'],
    desc: '融合至少两类传感输入，验证感知、决策与执行反馈。可测遮挡鲁棒性、误报率和人工干预次数。'
  },
  {
    ...sw,
    id: 'sw-study',
    featured: false,
    title: 'AI 赋能学习生产力',
    tags: ['RAG', '多模态', 'Agent'],
    url: rules + '#page=2',
    desc: '可围绕多模态文档检索、课堂笔记和证据溯源设计应用。建议记录检索召回与引用准确率。'
  },
  {
    id: 'ed-mw',
    series: 'ed',
    title: 'MathWorks · 开放命题专项奖',
    aud: ed.aud,
    edition: ed.edition,
    team: ed.team,
    group: 'ed22',
    date: '2026-12-24',
    kind: '作品赛',
    tags: ['图像复原', '推理部署'],
    desc: '可选择图像与视频处理或嵌入式部署。研电赛内的专项奖，不能视为独立报名。',
    cost: '需使用 MATLAB / Simulink。软件申请计划于 2027 年 3–4 月开放。',
    proof: '专项赛征集通知列出评分办法。',
    url: api + 'contestNews/detail/6/2c908015a273a20001a2a68791f335e1?page=0'
  },
  {
    id: 'bme12',
    series: 'bme',
    title: '研究生组 · 自选创新设计',
    kind: '作品赛',
    edition: '第十二届',
    aud: '独立研组',
    tags: ['通用视觉'],
    team: '全日制硕博可报，可跨校。最多 5 名学生及 1–2 名导师。混合队按最高学历分组，具体命题可能另有限制。',
    cost: '复决赛拟于三亚线下举行。费用待核实。',
    proof: '中国生物医学工程学会主办，研究生组独立评审。',
    desc: '已有可授权展示的项目时再考虑，优先展示跨域泛化和算法可迁移性。影像题需另查赛道。',
    date: '2026-12-25',
    events: [
      ['开放报名', '2027-01-11'],
      ['报名', '2027-03-05'],
      ['预赛开放', '2027-03-22'],
      ['预赛提交', '2027-04-09']
    ],
    url: 'https://www.thepaper.cn/newsDetail_forward_34792559',
    links: [['官网', 'https://www.bmedesign.cn/']]
  },
  {
    id: 'yolo27',
    series: 'yolo',
    kind: '榜单赛',
    aud: '公开赛',
    title: 'YOLO27 · 检测精度与时延挑战',
    tags: ['通用视觉', '推理部署'],
    date: STAMP,
    desc: 'COCO 从零训练，比较 mAP 与 GPU、CPU 实测时延。官方细则随报名开放，日期以主办方时区为准。',
    team: '公开挑战，具体资格待正式规则。',
    cost: '需自行评估训练资源。',
    proof: 'Ultralytics 官方预告含公开榜与留出测试集。',
    events: [
      ['开放报名', '2027-01-27'],
      ['提交', '2027-04-27']
    ],
    url: 'https://www.ultralytics.com/challenge'
  }
];
export const watches = [
  [
    'ai',
    '企业命题 · 工业质检、端侧检测、智能体',
    '研究生为主',
    '2026 年 5 月启动，允许单人或最多 3 人跨校组队。上届 5,637 支队伍报名、4,662 件有效作品、305 队进决赛。',
    api + 'hp/' + aiId,
    'https://ygb.sdu.edu.cn/info/1011/20997.htm'
  ],
  [
    'aic',
    '航拍分割、多模态检测、视觉推理',
    '学生专属',
    '2026 年 4 月启动，算法挑战可单人或同校最多 3 人，500 元/队。关注基线、首次上榜及复现要求。',
    'https://www.aicomp.cn/notice/notice-1/3629.html',
    'https://www.aicomp.cn/notice/notice-1/5278.html'
  ],
  [
    'c4',
    '鸿蒙应用与昇腾 AI 创新',
    '学生专属',
    '2026 年允许硕博，单人或跨校最多 3 人，须有指导教师。',
    feeds.c4[1]
  ],
  [
    'soft',
    'A 组 · 多模态检索与企业应用',
    '学生专属',
    '2026 年全日制研究生可报 A 组。官网请手动复核。',
    'https://www.xiyou.edu.cn/info/2104/86070.htm'
  ],
  [
    'ed',
    '视频分析、端侧优化、多模态系统',
    '研究生为主',
    '第二十二届部分命题已发布，报名节点仍待核实。',
    api + 'hp/6'
  ],
  [
    'sw',
    '移动端智能体验与影像',
    '学生专属',
    '第二十届初赛提交计划书。每日清单辅助发现，官网细则需手动核验。',
    'https://www.swcontest.com.cn/'
  ],
  [
    'bme',
    '研究生组 · 工程设计',
    '独立研组',
    '医学场景仅作补充。已内置本届节点，新命题请手动复核。',
    'https://www.bmedesign.cn/'
  ]
];

for (const x of domestic)
  watches.push([x.series, x.title, x.aud, x.edition + '。' + x.team + ' ' + x.cost, x.url]);
const baidu = 'https://talent.baidu.com/jobs/detail/GRADUATE/';
const oppo = 'https://careers.oppo.com/university/oppo/campus/post/';
// Examples from public graduate job descriptions. These are not hiring partnerships.
export const career = {
  数学建模: ['运筹优化', '写清约束与目标函数，和简单基线比较最优性差距、求解耗时与对输入误差的敏感性。'],
  统计分析: ['数据科学', '公开数据口径和假设，保留复现脚本，报告不确定性、偏差与稳健性。'],
  工程设计: ['工程研发', '用对照实验比较原型的成本、可靠性、性能和极端工况下的失效边界。'],
  商业调研: ['用户研究', '说明抽样和访谈流程，量化样本偏差，把结论转为可验证的产品决策。'],
  创新创业: ['产品与解决方案', '说明目标客户、原型落地、验证数据与成本，区分个人贡献和团队成果。'],
  开源系统: ['基础软件', '保留可复现的性能基准、代码提交和回归测试，说明具体消除的系统瓶颈。'],
  通用视觉: [
    '视觉算法',
    '选一个最强基线，按小目标、运动模糊和遮挡拆分误差。报告精度、吞吐量和失败样例。',
    '百度视觉岗位',
    baidu + '88197b70-ccef-44d9-a160-128d35fb503a'
  ],
  图像复原: [
    '计算摄影',
    '对比真实退化与合成退化的表现，展示细节保留、伪影和手机端耗时。',
    'OPPO 影像岗位',
    oppo + '1544?recruitType=Graduate'
  ],
  多模态: [
    '视觉语言模型',
    '分开评估感知和推理，测图像缺失、干扰文本和长视频下的性能变化。',
    '百度自动驾驶岗位',
    baidu + '8d3dfff6-f8a1-48e1-a4d9-2b36ce0be6e2'
  ],
  Agent: [
    '智能体算法',
    '对比工具调用与固定流程。记录任务成功率、错误恢复率、P95 延迟和每次成功任务成本。',
    '百度智能体岗位',
    baidu + '4f1cbc80-8332-4a92-b8fa-c0132b17d47e'
  ],
  推理部署: [
    '模型推理优化',
    '固定精度和硬件，对比优化前后的吞吐量、显存、首包时间和尾部延迟。',
    '百度推理岗位',
    baidu + '59d9bb54-46e5-4d3c-aa26-e59b1dea387a'
  ],
  具身智能: [
    '具身感知和决策',
    '分开统计感知、规划和动作失败，比较不同环境的任务完成率与人工接管率。',
    '百度自动驾驶岗位',
    baidu + '8d3dfff6-f8a1-48e1-a4d9-2b36ce0be6e2'
  ],
  RAG: [
    '检索增强生成',
    '对比稀疏检索、向量召回和重排，报告召回率、引用准确率和无法作答时的表现。',
    '百度智能体岗位',
    baidu + '4f1cbc80-8332-4a92-b8fa-c0132b17d47e'
  ],
  模型评测: ['评测与对齐', '保留隔离测试集和人工抽检结果，记录不同模型的失败类型、置信区间与评测成本。'],
  搜索推荐: [
    '召回和排序',
    '按时间划分训练集与测试集，比较 Recall@K、NDCG、长尾覆盖和在线推理成本。',
    '百度搜索岗位',
    baidu + 'd2786145-d2d9-4676-9695-451a921eda13'
  ]
};
