# 音乐下载助手

[![Release](https://img.shields.io/github/v/release/radiocheng/music-download-helper?label=release)](https://github.com/radiocheng/music-download-helper/releases)

<!-- LICENSE:BADGE -->
[![License: NonCommercial](https://img.shields.io/badge/License-NonCommercial-red.svg)](LICENSE)
<!-- /LICENSE:BADGE -->

把正在播放（或右键选中）的歌曲，按 **「歌手 - 歌名.格式」** 保存到本地。

## 功能

- 三个入口：歌曲右键菜单、播放栏按钮、下载中心
- 自动命名 `歌手 - 歌名.flac`，不再是哈希文件名
- 音质自动降级：无损 FLAC → 320k → 128k，扩展名以实际音源为准
- 主进程下载：断点续传、暂停 / 继续 / 取消、失败重试
- 最近 100 条下载记录，可重新下载

## 安装

要求 **EchoMusic ≥ 2.3.2**。两种方式任选其一。

### 方式一：在软件内添加插件源（推荐）

装一次插件源，之后有新版本直接在列表里更新，不用再手动下载 zip。

1. EchoMusic → 设置 → 插件 → 在线插件 → 「添加插件源」；
2. 在「插件源」弹窗的地址栏粘贴仓库地址：

   ```
   https://github.com/radiocheng/music-download-helper
   ```

   显示名称可以留空，会自动取索引里的名称；
3. 点「添加」，EchoMusic 会读取仓库根目录的 `echo-plugins.json` 索引并同步清单；
4. 在线插件列表出现「酷狗下载助手」后点「安装」；
5. 启用插件，首次下载时选择音乐目录。

> 索引文件约定：插件源只认仓库根目录的 `echo-plugins.json`，插件条目通过 `id` / `path` / `repo` 描述清单位置。缺少该文件时，软件会提示「未找到插件索引文件」。想刷新列表或检查更新，在插件源卡片上点刷新即可。

### 方式二：本地安装

1. 到 [Releases](https://github.com/radiocheng/music-download-helper/releases) 下载 `kugou-download-helper-1.0.0.zip`；
2. EchoMusic → 设置 → 插件 → 「从本地安装」，选择该 zip；
3. 启用插件，首次下载时选择音乐目录。

## 使用

| 入口 | 位置 |
| --- | --- |
| 下载到本地 | 歌曲右键菜单 |
| 下载当前歌曲 | 播放栏「更多」 |
| 下载中心 | 侧边栏 → 插件 → 下载中心 |

下载中心可切换优先音质、暂停/继续/取消、失败重试、复制直链。

## 常见问题

**提示版权受限 / 需要登录**
该曲没有可下载音源，或酷狗账号无权限 / 登录态失效。

**选了无损却下载到 mp3**
该曲或账号没有 FLAC 权限，按降级链拿到 320k，属正常行为。

**添加插件源提示「未找到插件索引文件」**
说明填的仓库根目录没有 `echo-plugins.json`，或地址填成了仓库内的子路径。插件源要填仓库首页地址（`https://github.com/radiocheng/music-download-helper`），不是某个文件或子目录的链接。

**下载中断**
多为链接过期或网络波动，点「重试」会重新解析后下载。

## 许可证

<!-- LICENSE:NOTE -->
本插件仅供学习交流，**严禁任何形式的商业使用**。完整条款见 [LICENSE](LICENSE)（PolyForm Noncommercial License 1.0.0）；二次分发须保留许可证与署名。
<!-- /LICENSE:NOTE -->

## 免责声明

本插件只把**你能在 EchoMusic 中正常播放**的歌曲保存到本地，不破解任何权限。音乐版权归各权利人所有，请勿传播或用于商业用途，使用后果由使用者自行承担。
