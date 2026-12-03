# 开发与发布

## 环境

| 依赖 | 版本 |
| --- | --- |
| Node.js | ≥ 18（CI 用 22） |
| npm | ≥ 9 |
| EchoMusic | ≥ 2.3.2（仅真实联调需要） |

## 常用命令

```bash
npm install          # 安装测试依赖（vue、@vue/server-renderer）
npm test             # pretest 会把 index.js 复制成 tests/plugin.mjs，然后跑三组测试
npm run build        # 产出 dist/kugou-download-helper-<version>.zip
npm run license -- MIT   # 落地开源许可证，见 docs/LICENSING.md
```

单跑某一组：

```bash
npm run pretest
node tests/plugin.test.mjs
node tests/activate.test.mjs
node tests/retry.test.mjs
```

## 目录

```
.
├── manifest.json          插件清单（版本号唯一来源）
├── index.js               插件逻辑（宿主直接加载）
├── style.css
├── icon.svg
├── package.json           仅开发脚本与测试依赖，不参与打包
├── scripts/               apply-license / build-plugin / prepare-tests / verify-tag
├── tests/                 纯 Node 测试 + 生成的 plugin.mjs（已在 .gitignore）
├── docs/                  LICENSING / ARCHITECTURE / DEVELOPMENT
├── licenses/              各许可证模板，带 {{YEAR}} / {{AUTHOR}} 占位符
└── dist/                  构建产物（已忽略）
```

## 本地联调

1. EchoMusic → 设置 → 插件 → 「打开插件目录」；
2. 把整个仓库文件夹（或 `npm run build` 解压出的 `kugou-download-helper/`）放进去；
3. 回到插件页刷新/重新扫描，启用插件；
4. 改完 `index.js` / `style.css` 后在插件页点「重新加载」，无需重启客户端。

看日志：宿主主进程日志在用户数据目录的 `logs/` 下；渲染进程可开 DevTools（`Ctrl+Shift+I`）。

## 版本号规则

- 当前已发布正式版 **1.0.0**，之后按 semver 递增（修 bug 用 `1.0.x`，加功能用 `1.x.0`）；
- 对于尚未确认正式版的新项目 / 大改版，版本号不得超过 `1.0.0`，迭代用 `1.0.0-beta.x`；
- `manifest.json` 与 `package.json` 的 `version` 必须一致（`npm run verify-tag` 会校验）。

## 发布清单

发布前逐项确认：

- [ ] `manifest.json` 的 `version` 与 `package.json` 一致，且符合上面的规则
- [ ] `npm test` 全绿、`npm run build` 能出 zip
- [x] **已选定开源许可证：MIT**（`LICENSE` 已生成，随版本库提交）
- [ ] 把 README / `.github/ISSUE_TEMPLATE/config.yml` 里的 `OWNER/REPO` 换成真实仓库路径
- [ ] `CHANGELOG.md` 已补充本次条目
- [ ] 提交并打 tag：`git tag v1.0.0 && git push origin v1.0.0`
- [ ] Release 工作流会自动跑测试、校验 tag、构建 zip 并上传到 Release

> Release 工作流依赖 `package-lock.json` 做 `npm ci`，务必一并提交。

## 发布到 GitHub

仓库根目录就是插件目录，可以直接作为独立仓库推送：

```bash
cd kugou-download-helper
git init -b main
git add .
git commit -m "酷狗下载助手 1.0.0"
# 在 GitHub 建好空仓库后：
git remote add origin https://github.com/<OWNER>/<REPO>.git
git push -u origin main
```

推送后做三件事：

1. 把 README 顶部与 `.github/ISSUE_TEMPLATE/config.yml` 里的 `OWNER/REPO` 替换为真实路径；
2. 选定许可证：`npm run license -- MIT`，提交 `LICENSE`；
3. 打 tag 触发 Release：`git tag v1.0.0 && git push origin v1.0.0`。

仓库建议配置：开启 Issues、关闭 Wiki、`main` 分支保护要求 CI 通过；
仓库描述可直接用 `manifest.json` 里的 `description`。

## 提交规范

`type(scope): subject`，例如 `fix(download): http 直链不再附带 Referer`。
类型用 `add` / `fix` / `refactor` / `docs` / `test` / `chore` / `ci`。

## 不要提交

- 任何音频文件、抓包得到的直链、账号 Cookie / token；
- `node_modules/`、`dist/`、`tests/plugin.mjs`；
- 与本插件无关的历史安装包（旧版本 zip）。
