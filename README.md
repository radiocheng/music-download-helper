# EchoMusicNext 下载歌曲插件

[![Release](https://img.shields.io/github/v/release/radiocheng/musicnext-download-helper?label=release)](https://github.com/radiocheng/musicnext-download-helper/releases)
[![License: NonCommercial](https://img.shields.io/badge/License-NonCommercial-red.svg)](LICENSE)

EchoMusicNext 版本需求：≥0.1.13

![截图](docs/screenshot.png)

安装方法：

- 方法一：插件源（推荐，可随版本更新）：插件管理 → 管理插件源 → 粘贴 `https://github.com/radiocheng/musicnext-download-helper` → 添加
- 方法二：插件管理 → 安装插件，选 `.echomod`
- 方法三：拖 `.echomod` 进宿主窗口

装完在插件页点一次「选择目录」。

## 功能

| 项目 | 说明 |
| --- | --- |
| 入口 | 歌曲右键、播放栏、侧边栏页面 |
| 音质 | 固定或自动；从蝰蛇全景到标准音质，逐级自动降档，最高支持音质以账号权限为准。 |
| 命名 | 默认 `{artist} - {title}`，支持 `{album}`、`{quality}`；撞名可选改名、跳过、覆盖 |
| 控制 | 暂停、继续、取消、失败重试、断点续传 |
| 状态 | 进行中 / 已完成分栏，失败留在进行中待重试 |
| 歌词 | 可同时写同名 `.lrc` |
| 播放 | 已完成记录可直接播放，歌词对应原版 |
| 删除 | 可连文件删除，含 `.lrc` 与旧副本；未删掉会报数 |

## 许可证

PolyForm Noncommercial 1.0.0（禁止商业使用），见 [LICENSE](LICENSE)。

## 免责声明

本插件只把能在宿主中正常播放的歌曲保存到本地，不破解权限，不提供未授权内容。版权归权利人所有，请勿传播或商用，后果自负。
