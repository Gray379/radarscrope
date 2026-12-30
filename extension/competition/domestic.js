// These profiles describe verified editions, never inferred future registration dates.
const cp = 'https://cpipc.acge.org.cn/cw/';
const osId = '2c9080178c7c917b018d1b1a0af61cd6';
export const extraTopics = ['数学建模', '统计分析', '商业调研', '工程设计', '创新创业', '开源系统'];
export const domestic = [
  {
    series: 'math',
    name: '中国研究生数学建模竞赛',
    cpId: '4',
    title: '华为杯 · 数学建模与优化决策',
    tags: ['数学建模', '统计分析'],
    kind: '论文赛',
    aud: '研究生为主',
    desc: '从实际问题中提取约束，对比优化方案，用灵敏度分析解释结果。适合运筹、供应链和数据科学岗位。',
    proof:
      '中国学位与研究生教育学会主办。西安交通大学公布第 23 届共有 738 家培养单位报名，提交有效论文 38,127 份。',
    team: '2026 年每队 3 人，专业不限，在读硕博及秋季入学研究生可报。原则上同校，全员新生的例外见组委会问答。',
    cost: '2026 年 6 月开始报名，300 元/队。需完成培养单位审核，预留集中建模和论文写作时间。',
    url: cp + 'hp/4',
    links: [
      ['组委会问答', cp + 'contestData/4/3'],
      ['报名与费用', 'https://gradschool.ustc.edu.cn/article/3487'],
      ['承办校数据', 'https://news.xjtu.edu.cn/info/1033/237309.htm']
    ]
  },
  {
    series: 'stats',
    name: '全国大学生统计建模大赛',
    title: '研究生组 · 统计建模与实证研究',
    tags: ['统计分析', '数学建模'],
    kind: '论文赛',
    aud: '独立研组',
    desc: '围绕真实问题自选题目。把数据获取、偏差处理和稳健性检验做完整，适合数据分析、实验评估与策略岗。',
    proof: '中国统计教育学会主办。2026 年本科生和研究生分组，分校赛、省赛、国赛，围绕主题撰写论文。',
    team: '全日制在校研究生，专业不限，同校 3 名学生和 1 名指导教师，不能与本科生混组。',
    cost: '2026 年 3 月启动。尽早确认校赛安排、数据使用授权与费用，下一届日程待公布。',
    url: 'https://www.ai-learning.net/dstz/37119.jhtml',
    links: [['学会通知原件', 'https://cmswebsite.ai-learning.net/u/cms/tjjmds/202603/10170642sbi1.pdf']]
  },
  {
    series: 'challenge',
    name: '挑战杯全国大学生课外学术科技作品竞赛',
    title: '科技发明制作 · 校内项目培育',
    tags: ['工程设计', '创新创业'],
    kind: '作品赛',
    aud: '学生专属',
    edition: '2027 校内预选参考',
    status: '查本校选拔',
    desc: '已有工程原型时优先查校内征集。用测试记录、样机和真实使用反馈说明技术改进，明确个人贡献。',
    proof: '已有高校发布 2027 年项目培育与推荐指南。推荐资格和截止时间由各校安排，所引院校指南仅作参考。',
    team: '参考中国矿业大学（北京）学院指南，主赛道允许符合条件的全日制硕士，博士受限。优先核对科技发明制作类，其他作品类别另有资格限制。',
    cost: '先核对成果归属、既有获奖限制和学校推荐名额，再安排样机、材料与答辩。费用待核。',
    url: 'https://scee.cumtb.edu.cn/info/1064/9473.htm',
    links: [['赛事官网', 'https://www.tiaozhanbei.net/']]
  },
  {
    series: 'city',
    name: '中国研究生智慧城市技术与创意设计大赛',
    cpId: '1',
    title: '城市治理 · 交通调度与系统方案',
    tags: ['工程设计', '数学建模'],
    kind: '作品赛',
    aud: '研究生为主',
    desc: '可以做交通调度、能耗控制或城市应急。用真实负载检验方案成本、服务水平和故障恢复能力。',
    proof: '研创网主题赛事，2026 年发布参赛指南及企业项目要求，包含软硬件系统和技术创意。',
    team: '上届高校通知列出 1–4 名学生和 1–2 名导师，具体命题、跨校规则须按当届指南核验。',
    cost: '2026 年 6 月发指南。核对校内选拔、原型演示、设备和差旅，费用待核。',
    url: cp + 'hp/1',
    links: [['高校选拔示例', 'https://grad.aqnu.edu.cn/info/1071/9994.htm']]
  },
  {
    series: 'innovation',
    name: '中国国际大学生创新大赛',
    title: '高教主赛道 · 研究生创意与创业',
    tags: ['创新创业', '商业调研'],
    kind: '作品赛',
    aud: '独立研组',
    desc: '适合有原型和用户验证的项目。展示需求访谈、交付成本与落地效果，可面向产品、研发和解决方案岗位。',
    proof: '教育部发布办赛通知。2026 年高教主赛道区分本科生组和研究生组，组内有创意组和创业组。',
    team: '2026 年组织通知列出团队 3–15 人，须核对负责人学籍、工商注册情况和项目组别。',
    cost: '注意校赛可能早于全国通知。核对知识产权、路演、财务证明和差旅要求，费用待核。',
    url: 'https://www.moe.gov.cn/srcsite/A08/s5672/202607/t20260731_1445670.html',
    links: [['高校组织通知', 'https://jwc.shmtu.edu.cn/2026/0822/c12524a295959/page.htm']]
  },
  {
    series: 'survey',
    name: '全国大学生市场调查与分析大赛',
    title: '正大杯 · 研究生组市场调查',
    tags: ['商业调研', '统计分析'],
    kind: '调研赛',
    aud: '独立研组',
    desc: '做一次有明确抽样方案的用户研究。把偏差分析、细分人群与产品决策联系起来，适合用户研究和商业分析。',
    proof: '中国商业统计学会主办。第十七届研究生组参加团体实践赛，高校组织选拔。',
    team: '研究生组须按当届要求组队，先联系本校负责老师确认人数与报名流程。',
    cost: '上海海事大学通知列出 2026 年 11 月 15 日报名截止、20 元/人。各校支付和补贴安排不同，勿套用。',
    url: 'https://graduate.hrbust.edu.cn/2026/1014/c3903a109131/pagem.htm',
    links: [['报名示例', 'https://gs.shmtu.edu.cn/2026/0922/c8114a321741/page.htm']]
  },
  {
    series: 'chip',
    name: '中国研究生创“芯”大赛',
    cpId: '10',
    title: '芯片设计与验证 · 企业命题',
    tags: ['工程设计'],
    kind: '作品赛',
    aud: '研究生为主',
    desc: '适合有硬件资源的团队。保留仿真验证、功耗、面积与性能取舍，面向芯片、验证与嵌入式岗位。',
    proof: '研创网主题赛事。2026 年企业命题专项奖由企业专家独立评审，另设全国决赛奖项。',
    team: '2026 年允许在读硕博等报名，2–3 名学生及 1–2 名导师，支持跨校组队。',
    cost: '2026 年 3 月发通知，免报名费。确认设计工具、实验条件和决赛差旅。',
    url: cp + 'contestNews/detail/10/2c9080189cfe726d019d054d2da806ee?page=1'
  },
  {
    series: 'os',
    name: '中国研究生操作系统开源创新大赛',
    cpId: osId,
    title: '开源系统 · 底层软件与性能优化',
    tags: ['开源系统', '工程设计'],
    kind: '作品赛',
    aud: '学生专属',
    desc: '从性能瓶颈入手，保留可复现实验、回归测试和代码贡献记录，适合系统研发、基础设施与性能工程。',
    proof: '中国学位与研究生教育学会主办。第三届与开放原子大赛操作系统专项赛联合开展。',
    team: '上届不超过 3 名学生及 1 名导师。允许本科生参加，含本科生的团队须由研究生任队长。',
    cost: '2026 年 5 月发布邀请函。需预留环境搭建、测试和开源合规工作，费用待核。',
    url: cp + 'contestNews/detail/' + osId + '/2c9080179dcfa227019e297e87857f34?page=1'
  },
  {
    series: 'energy',
    name: '中国研究生能源装备创新设计大赛',
    cpId: '7',
    title: '能源装备 · 工程设计与原型验证',
    tags: ['工程设计'],
    kind: '作品赛',
    aud: '研究生为主',
    desc: '可关注储能、低空动力和智能装备。用能效、可靠性与制造成本评价设计，适合工程研发和测试。',
    proof: '研创网主题赛事。第十三届设企业命题及新能源装备等赛道，校内选拔通知可作备赛参考。',
    team: '南京理工大学选拔通知列出个人或团队参赛、一般不超过 5 人，允许跨校跨专业。核对本校要求。',
    cost: '2026 年 5 月已有通知。预估建模仿真、样机制作和差旅，费用待核。',
    url: cp + 'contestNews/detail/7/2c9080189dcfa24e019e011abba0295c?page=0',
    links: [['校内选拔示例', 'https://gs.njust.edu.cn/8f/a8/c14690a364456/page.htm']]
  },
  {
    series: 'apmcm',
    name: '亚太地区大学生数学建模竞赛',
    title: 'APMCM · 中文赛项',
    tags: ['数学建模'],
    kind: '论文赛',
    aud: '学生专属',
    desc: '适合作为研数赛前的独立或跨校训练。保留建模假设、基线和可复现实验，用于项目面试。',
    proof: '2026 年中文赛项有国内高校组织报名，允许研究生参加。作为易参与补充，校内认定需另查。',
    team: '2026 年全日制在校本科生、研究生可报，1–3 人，可跨校、跨年级和跨专业。',
    cost: '上届中文赛项在 6 月开赛。下届赛项、报名费用和语言要求请查新通知。',
    url: 'https://news.bwu.edu.cn/info/1021/77845.htm'
  }
].map((item) => ({
  id: 'guide-' + item.series,
  guide: true,
  featured: true,
  edition: '2026 届次参考',
  status: '下届待公布',
  events: [],
  ...item
}));

export const graduateFeeds = Object.fromEntries(
  domestic.filter((x) => x.cpId).map((x) => [x.series, [x.name, cp + 'contestNews/list/' + x.cpId + '/1']])
);
export const guideBySeries = Object.fromEntries(domestic.map((x) => [x.series, x]));
export const isGraduateSource = (key) => key === 'ai' || key === 'ed' || Object.hasOwn(graduateFeeds, key);
export function sourceTags(key, matches) {
  return [...new Set([...(guideBySeries[key]?.tags || []), ...matches])];
}
