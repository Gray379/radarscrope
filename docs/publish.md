# RadarScope 发布检查

1. 核对 `extension/manifest.json` 的版本和 README 中的安装说明。
2. 运行 `node --test tests/*.test.mjs`，在独立 Chrome 配置中加载 `extension/`，检查两个雷达、开关、重启、离线缓存与通知。
3. 用无个人配置的测试浏览器更新 `docs/screenshots/` 中的展示图，确保不包含密钥、账号或学校信息。
4. 执行 `git diff --check`，核对暂存文件和 Git 远端。只提交源码、文档、截图和测试文件。
5. 如需分发 ZIP，将 `extension/` 内的文件打包，确保解压后根目录有 `manifest.json`。构建产物保存在本地 `dist/`。
