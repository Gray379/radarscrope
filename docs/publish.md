# 发布到 GitHub

## 仓库信息（建库时填这些）

- **仓库名**：llm-radar
- **可见性**：Private（私密，仅自己可见）
- **不要**勾选 "Add a README file" / ".gitignore" / "license"（本地已有提交，勾了会产生冲突，需要先 pull --rebase 才能推）

### About（Description 字段，直接粘贴）

Chrome 扩展（MV3）：聚合 OpenRouter / models.dev / HuggingFace / LiveBench / Epoch AI / LMArena 等公开数据源，实时发现高热度新模型，并按价格、上下文与多榜单 Elo（含编码/数学/视觉等分类维度）做横向对比；零依赖、无后端、无构建步骤。

### Topics（仓库右上 About 齿轮里添加）

chrome-extension, llm, model-comparison, llm-pricing, lmarena, leaderboard, openrouter, manifest-v3

## 推送命令

GitHub 上建好空仓库后，在本目录执行（远端已配置好）：

    git push -u origin main

会弹出浏览器登录（Git Credential Manager），登录 Gray379 账号即可。也可以用 PAT：

    git push https://<你的PAT>@github.com/Gray379/llm-radar.git main

> 用 PAT 推送时不要把 token 写进 remote（不要 git remote set-url 带 token），否则会明文留在 .git/config 里。

## 验证

    # 匿名访问应返回 404（私密仓库对外就是 404，说明不可被他人访问）
    curl -s -o /dev/null -w "%{http_code}\n" https://api.github.com/repos/Gray379/llm-radar

    git remote -v
    git log --oneline
