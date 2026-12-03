# 贡献指南

感谢愿意改这个插件。它很小，规则也不多，但下面几条请务必遵守。

## 开始之前

- 先搜一遍 [Issues](../../issues)，避免重复；
- 大改动（新功能、重构、改下载引擎调用方式）先开 Issue 讨论，不要直接写几百行 PR；
- 与「音乐版权 / 酷狗账号权限」相关的问题不属于代码缺陷，会被关闭。

## 开发流程

```bash
npm install
npm test          # 必须全绿
npm run build     # 确认 zip 能产出
```

在真实 EchoMusic（≥ 2.3.2）里装一遍，至少验证：右键下载、下载中心进度、暂停/继续、失败重试。

## 代码约定

- 插件由宿主直接加载 `index.js`，**不要**引入打包步骤，也不要改成 CJS；
- 不新增运行时依赖；测试依赖只能是 devDependency；
- 新逻辑尽量抽成纯函数并补测试（`tests/*.test.mjs`，不启动 Electron）；
- 界面文案用中文，错误提示要能指导用户下一步做什么；
- 保持 `ctx` 能力最小化：`manifest.capabilities` 里没声明的能力不要调用。

## 红线

- 不提交音频文件、直链、Cookie / token、抓包结果；
- 不实现绕过鉴权、破解会员、伪造设备指纹的功能；
- 不引入遥测、自动更新、外部上报；
- 不把下载目录写死到仓库或用户目录之外的地方。

## 提交与 PR

- Commit：`type(scope): subject`，例如 `fix(download): http 直链不再附带 Referer`；
- 一个 PR 只做一件事，附上复现步骤与验证方式；
- PR 模板里的检查项要逐条确认。

## 许可证

**inbound = outbound**：你提交的代码将按本仓库当前选定的开源许可证授权（见 `LICENSE`，
未选定前见 [docs/LICENSING.md](docs/LICENSING.md)）。请勿提交你无权授权的代码。
