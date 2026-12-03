# 架构与宿主接口

本文写给想改代码 / 复刻同类插件的人。仓库内没有宿主源码，引用路径均相对于
[EchoMusic](https://github.com/hoowhoami/EchoMusic) 仓库。

---

## 1. 插件文件

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | 插件身份与能力声明：`id` / `version` / `main` / `icon` / `style` / `capabilities` / `requires.echoMusicVersion` |
| `index.js` | 全部逻辑：`activate(ctx)` 导出、音源解析、下载计划、Vue 组件（render 函数手写，不依赖构建） |
| `style.css` | 下载中心与按钮样式，随宿主主题 |
| `icon.svg` | 插件图标 |
| `tests/*.test.mjs` | 纯 Node 测试，不需要启动 Electron |

插件被宿主以 ESM 方式加载，`index.js` 必须导出 `activate`（以及可测的纯函数）。
仓库根目录**没有** `"type": "module"`，避免影响宿主的加载方式；测试用 `tests/plugin.mjs`
副本按 ESM 解析（`npm test` 的 `pretest` 会自动复制）。

---

## 2. 生命周期

```
宿主扫描插件目录
  → 读取 manifest，校验 requires.echoMusicVersion
  → import(index.js) → activate(ctx)
      ├─ ctx.ui.registerCommand(...)      右键菜单 / 播放栏命令
      ├─ ctx.ui.registerView(...)         下载中心视图
      ├─ ctx.storage.get('settings'|'folder'|'history')   恢复状态
      └─ 返回 dispose()                   宿主卸载时清理
```

`ctx` 是宿主注入的能力集合，插件只能用 `manifest.capabilities` 里声明过的能力。
本插件声明并使用了：`kugouApi`、`kugouVerification`、`localFiles`、`downloads`。

---

## 3. 拿音源：和播放器同一条链路

宿主播放酷狗歌曲时走的是渲染进程 API `getSongUrl`（`src/renderer/api/music.ts`），它最终请求
本地服务的 `/song/url/auth/merge`，由 Auth 聚合接口完成鉴权，返回 CDN 直链数组。

插件调用的是同一个入口：

```js
ctx.kugou.music.getSongUrl(hash, quality, undefined, { albumId, albumAudioId })
```

- `hash`：酷狗歌曲 hash（列表项里就有）；
- `quality`：`flac` / `high` / `320` / `128` 等，对应宿主音质枚举；
- 第 3 个参数留 `undefined`，保持与播放器一致的默认行为；
- 第 4 个参数带 `albumId` / `albumAudioId`，否则部分专辑曲目会被判为无版权。

云盘歌曲走 `ctx.kugou.music.getCloudSongUrl(...)`，普通歌曲接口拿不到。

响应可能包含：

- `data.url`（字符串或数组）、`data.extname`、`data.bitrate`；
- `status` / `error_code` / `error`：版权受限、需要登录等；
- `ssaCode` / `eventId`：触发风控验证。此时调用一次 `ctx.kugouVerification.request()`，
  成功后重试解析（只重试一次，避免死循环）。

> 插件**不伪造**任何签名或设备指纹，也不尝试绕过会员限制：没有权限就拿降级音质，全都没有就报错。

---

## 4. 下载：交给主进程

```js
ctx.net.download({
  url,
  target: { directoryId, relativePath },
  conflict: 'rename' | 'skip' | 'overwrite',
  headers
})
```

对应 `src/main/plugins/resources.ts` + `src/main/downloads/engine.ts`：主进程流式写盘、
断点续传、大小校验，渲染进程只拿进度事件。比在渲染进程里 `fetch` + `writeFile` 稳，
也绕开了插件 `writeFile` 的 8MB 上限（`MAX_PLUGIN_WRITE_BYTES`）。

目录授权：

```js
ctx.fs.requestDirectory({ access: 'read-write', persist: true })
ctx.fs.listDirectoryGrants()   // 启动时校验旧授权是否还有效
```

授权 id 存在 `ctx.storage['folder']`，失效时提示用户重新选择。

---

## 5. 关键坑：`net::ERR_BLOCKED_BY_CLIENT`

**现象**：解析成功，下载瞬间失败，`已接收 0 字节`，错误 `net::ERR_BLOCKED_BY_CLIENT`。

**根因**：酷狗有一部分直链是 `http://` 明文地址；如果请求同时带
`Referer: https://www.kugou.com/`，Chromium 会以「https 来源向 http 地址发送 Referer」
为由直接拦截，请求根本没发出。

用 EchoMusic 自带的 Electron 内核（43.7.6 / Chromium 150）做同链对照实验：

| 请求 | 结果 |
| --- | --- |
| `http://` 直链 + `Referer: https://www.kugou.com/` | ❌ `net::ERR_BLOCKED_BY_CLIENT`（0 字节） |
| `http://` 直链，不带 Referer | ✅ 200 |
| `https://` 直链 + 同样的 Referer | ✅ 206 |

**对策**（都在 `index.js` 里）：

- `buildDownloadHeaders(url)`：只有 `https` 才下发 Referer，`http` 一律不带；
- `buildDownloadPlan(urls, maxAttempts)`：生成候选序列
  「首选直链 → 同链 https 变体 → 接口返回的备用 CDN → 无请求头」，最多 5 次；
- `runDownloadAttempts()`：逐个尝试；失败任务用 `ctx.net.downloads.remove(handle.id)` 清掉，
  不把垃圾任务留在下载列表；
- `friendlyDownloadError()`：把底层错误翻成中文提示，原始错误挂在悬停提示里；
- 失败卡片给「复制直链」「浏览器打开」两个兜底（宿主 `setWindowOpenHandler` 只对 https
  走 `shell.openExternal`，所以 http 链接只能复制）。

顺带说明：播放不受影响，是因为播放走原生播放器（AudioPlayerNative），不经过 Chromium 网络栈；
插件下载走的是主进程下载引擎，受上面这条规则约束。

---

## 6. 命名、去重与记录

- `sanitizeFileName()`：清理 `<>:"/\|?*`、控制字符、首尾空格与点，规避 `CON` / `PRN` / `COM1`
  等 Windows 保留名，超长截断；
- `buildFileName()`：按模板拼 `{artist} - {title}`，扩展名用响应里的真实格式，避免
  「flac 名字、mp3 内容」；
- 冲突策略：`rename`（默认，加序号）/ `skip` / `overwrite`，在设置里可选；
- 记录：`ctx.storage['history']` 保留最近 100 条（歌名、音质、大小、时间、目标路径）。

持久化键一共三个：`settings`（音质、命名模板、冲突策略）、`folder`（目录授权）、`history`。

---

## 7. 测试

不需要启动 EchoMusic，纯 Node：

| 测试 | 覆盖 |
| --- | --- |
| `plugin.test.mjs` | 响应解析、扩展名推断、命名与非法字符、请求头规则、下载计划顺序 |
| `activate.test.mjs` | 用 `vue` + `@vue/server-renderer` 渲染插件视图，验证空状态/错误态不崩 |
| `retry.test.mjs` | 多候选下载的失败重试、任务清理、错误文案 |

`ctx` 全部用 mock 手写（`getSongUrl`、`download`、`storage`、`fs`），因此测试能跑在 CI 的
ubuntu-latest 上。
