# 数据源说明

所有端点均在 **2026-09-22** 在本机实机验证连通并抓取成功（观测条数为当时值，仅作参考）。

## 1. OpenRouter 模型库

- 端点：https://openrouter.ai/api/v1/models
- 认证：无需
- 实测：445 个端点 → 归一后 340 个模型
- 用法：取 data[].id / name / created / context_length / architecture / top_provider，重点是 pricing。**pricing 的单位是"每 token 美元"**（字符串），适配器乘以 1e6 转成 $/1M。
- 注意：
  - pricing 为 -1 表示动态定价，按"缺失"处理。
  - ID 形如 vendor/slug，变体后缀 :free / :thinking 会被剥离；created 是"首次收录时间"，作为"新"的辅助信号。
  - ~ 前缀表示隐身/实验模型。

## 2. OpenRouter 用量榜（热度核心信号）

- 端点：https://openrouter.ai/api/frontend/v1/rankings/models?view=week （备用 view=day）
- 返回结构：data 是**按数字键索引的对象**（不是数组），每条为 {date, model_permaslug, variant, total_prompt_tokens, total_completion_tokens, count, ...}
- 处理：按模型 stem 聚合全部变体与日期 → 计算周用量占比与排名。
- 注意：只覆盖路由到 OpenRouter 的头部模型（当时 471 个），未上榜模型的"调用量"子分为空。

## 3. models.dev

- 端点：https://models.dev/api.json （约 4.8MB）
- 结构：{ [providerId]: { id, name, models: { [modelId]: {...} } } }，共 223 个 provider / 7986 条模型。
- 处理：只保留**第一方厂商**（lib/provider_lists.js 里的 KEEP_PROVIDERS）与知名托管商；每个模型取"providerId 与厂商一致"的那条为主记录，其余托管商写入 meta.alsoOn。实测保留 1057 条。
- 价格单位：cost.input / cost.output 已经是 **$/1M tokens**（与 OpenRouter 的每 token 不同，不要混用）。

## 4. HuggingFace（开源模型热度）

- 候选端点（按顺序尝试，第一个成功即使用）：
  1. https://hf-mirror.com/api/models?sort=trendingScore&direction=-1&limit=100
  2. https://huggingface.co/api/models?... （相同路径）
- 两次查询：sort=trendingScore 与 sort=createdAt。
- 过滤规则（避免社区垃圾仓库刷屏）：
  - pipeline_tag / tags 必须属于对话类（text-generation、image-text-to-text、any-to-any…）；
  - 且满足 likes ≥ 5 或 trendingScore ≥ 25 或 downloads ≥ 3000，或作者是已知厂商。
- 去重：同一 stem（含 GGUF / AWQ / MLX 量化副本）只保留热度最高的一份。
- 实测：200 条原始记录 → 49 个模型。

## 5. LiveBench

- 评测表端点形如 https://livebench.ai/table_YYYY_MM_DD.csv ，**日期不可预测**，因此适配器会：
  1. 抓 https://livebench.ai/ 取出 static/js/main.<hash>.js ；
  2. 从 bundle 里提取日期数组（形如 ["2024-06-24",…,"2026-06-25"]）并倒序探测（最多 6 次）；
  3. 命中后抓 categories_YYYY_MM_DD.json，按官方分类口径算分类均分与总均分；
  4. 缓存命中日期，TTL 内只发一次请求。
- 输出：quality.lbAvg（分类均分再平均）与 quality.lbCats（分类明细）。

## 6. Epoch AI

- 端点：https://epoch.ai/data/notable_ai_models.csv （可切换 large_ai_models.csv / all_ai_models.csv）
- 结构：**每行是一个 (模型, 领域, 任务) 组合**，必须按模型聚合；字段含 Publication date / Organization / Parameters / Model accessibility / Country。
- 处理：取最早发布时间、最大参数量；Model accessibility 以 Open weights 开头 → 开放权重 true，API access 开头 → false。

## 7. Artificial Analysis（可选，需 Key）

- 端点：https://artificialanalysis.ai/api/v2/data/llms/models ，请求头 x-api-key: <你的 Key>（免费注册可获取；无 Key 返回 401）。
- 取用：evaluations 里按正则找 intelligence index、pricing.price_1m_*、median_output_tokens_per_second。
- 未配置 Key 时该源在诊断页显示"未填写 API Key"，不影响其它源。

## 8. LMArena（默认开启，多榜单，走镜像 parquet）

- 榜单（每个榜一次请求，设置里可单独开关，默认开启前四个）：
  | 榜单 | 目录 | 规模 | 用途 |
  |---|---|---|---|
  | 文本综合 | text | 589KB / 10606 行 | 综合 Elo + 10 个分类维度 |
  | 视觉/多模态 | vision | 56KB / 1029 行 | 视觉 Elo + 图像描述/OCR/图表 |
  | Web/前端 | webdev | 66KB / 545 行 | 前端代码榜（含 webdev-html / webdev-react / image_to_webdev） |
  | Agent/工具调用 | agent | 5KB / 46 行 | Agent 能力（字段是 score 而非 rating，已兼容） |
  | 搜索增强 / 文生图 | search / text_to_image | 小 | 默认关闭 |
- URL 形如 https://hf-mirror.com/datasets/lmarena-ai/leaderboard-dataset/resolve/main/<目录>/latest-00000-of-00001.parquet ，第二个宿主是 huggingface.co。固定路径失败时才去读 tree API **自动发现新文件名**。
- 解析：扩展内置 hyparquet（MIT，vendored 在 extension/vendor/hyparquet/）直接读 parquet；文件是 Snappy 压缩，hyparquet 内置解压，无需 wasm 或额外依赖。
- 清洗规则（全部有单测覆盖）：
  1. **每个分类各取自己的最新快照**——这是踩过的真坑：webdev 榜的 overall 在 2026-09-11、image_to_webdev 在 2026-09-13，按"全局最新日期"过滤会把 overall 整个丢掉（表现为"下载成功但解析 0 行"）；
  2. effort 变体（-max / -high / -thinking / -preview 等）**仅当基础名也在同一榜时**才并入基础模型并取最高分（qwen-max 不会被误并成 qwen；基础名不在榜时变体保留为独立条目），变体名记在 meta.arenaVariant；
  3. 分类白名单：文本榜保留 10 个维度、视觉榜保留 4 个，其余丢弃；分类维度存在 arenaBoards.<榜>.cats 下（**按榜命名空间**，避免文本"中文"与视觉"中文"串味）；
  4. 名次按去重后的榜单重排，原始行数存进 size。
- 容错（也是踩坑后加的）：
  - 首次请求失败会用**带缓存破坏参数**（?r=xxxx）重试一次——hf-mirror 的 CDN 偶尔会缓存到坏内容，换个 query 就正常；实测这一条把耗时从 197 秒降到 1.4 秒；
  - 榜单之间并行抓取、**部分成功也算成功**，失败的榜写进诊断信息；
  - 某个榜整体失败时**沿用上次成功的数据**并在模型上标 meta.staleBoards，界面会显示"⚠ 显示的是上次数据"，避免 Elo 时有时无。
- 实测：四榜全部成功时 text(362) + vision(140) + webdev(118) + agent(46) → 归一 439 个模型，1.4 秒；其中 160 个模型同时上多个榜。

## 自修指南

1. 打开扩展 → **诊断** 页 → 找到报错的源，展开"原始响应片段"确认结构变化。
2. 如果能拿到新的 JSON/CSV 地址：**设置 → 自定义端点** 填入完整 URL（多个用空格或逗号分隔，按顺序尝试），保存后点该源的"刷新"。
3. 如果 LMArena 换了快照文件名：不用改代码，适配器会先试固定路径、失败后自动读目录列表发现新文件名；实在不行就把该源端点直接写成完整的 parquet URL。
4. 如果字段名变了：改 extension/lib/sources/<源>.js 里对应的解析函数（每个适配器只做"取字段 → 输出统一档案"这一件事），然后跑 node --test tests/*.test.mjs 确认没破坏其它逻辑。
5. 用 node tools/harness.mjs <源id> 可在命令行直接看该源的真实抓取结果。

## 统一模型档案字段（适配器输出契约）

~~~
{
  source, sid, id, stem, name, vendor,
  releasedAt, releaseKind,          // published | first-seen | repo-created | publication
  context, maxOutput, modalities: { input: [], output: [] },
  reasoning, openWeights,
  price: { prompt, completion, cacheRead, cacheWrite, free },   // $/1M
  quality: { aaIndex, aaRank, lbAvg, lbCats, arenaElo, arenaRank, arenaVotes, ... },
  popularity: { hfTrending, hfLikes, hfDownloads, orTokens, orRequests, orRank, orShare },
  meta: { description, pageUrl, provider, params, license, hfRepo, ... }
}
~~~

字段缺省一律为 null；解析器**不抛异常**（异常只用于"整源失败"），因此单个源结构变化不会让整个面板白屏。
