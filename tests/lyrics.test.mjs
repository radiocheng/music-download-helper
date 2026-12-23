import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const entryPath = path.join(root, 'entry.mjs');
const raw = await readFile(entryPath, 'utf8');

const tempPath = path.join(here, '.entry.lyrics.mjs');
await writeFile(
  tempPath,
  raw.replace(
    "import { awaitOperation } from 'echo:plugin-sdk';",
    'const awaitOperation = (operation) => operation;'
  ),
  'utf8'
);
const mod = await import(pathToFileURL(tempPath).href);
test.after(async () => { await rm(tempPath, { force: true }); });

test('歌词时间戳是整数毫秒、定宽两位', () => {
  const { lrcTime } = mod;
  assert.equal(lrcTime(0), '[00:00.000]');
  assert.equal(lrcTime(1234), '[00:01.234]');
  assert.equal(lrcTime(65500), '[01:05.500]');
  assert.equal(lrcTime(72505), '[01:12.505]');
  assert.equal(lrcTime(-10), '[00:00.000]');

  assert.ok(!/[0-9]\.\d{4,}/.test(lrcTime(61006)));
});

test('歌词文档转 LRC：带 ti/ar、应用 offset、译文另起一行', () => {
  const { lrcFromDocument } = mod;
  const lrc = lrcFromDocument({
    offset_ms: -200,
    lines: [
      { start_ms: 1000, text: '第一句', translation: 'first' },
      { start_ms: 3000, text: '  ' },
      { start_ms: 5000, text: '第二句', translation: '第二句' }
    ]
  }, { title: '珠玉', artist: '单依纯' });
  assert.equal(
    lrc,
    '[ti:珠玉]\n[ar:单依纯]\n[00:00.800]第一句\n[00:00.800]first\n[00:04.800]第二句\n'
  );
});

test('拿不到有效歌词行时返回空字符串（交给宿主后备，不塞空 LRC）', () => {
  const { lrcFromDocument } = mod;
  assert.equal(lrcFromDocument(null, null), '');
  assert.equal(lrcFromDocument({ lines: [] }, null), '');
  assert.equal(lrcFromDocument({ lines: [{ start_ms: 0, text: '' }] }, null), '');
});

test('按 hash 走 lyricCandidates → lyric，二进制 krc 的偏移已在解析层处理', () => {
  assert.ok(raw.includes("ctx.kugou.request('lyricCandidates'"), '必须先取候选');
  assert.ok(raw.includes("ctx.kugou.request('lyric'"), '再按候选取歌词');
  assert.ok(raw.includes('allCandidates: false'), '只要最匹配的一条候选');
  assert.ok(raw.includes('source_id'), '候选里用 source_id');
  assert.ok(raw.includes('accessKey: String(hit.access_key)'), '候选里用 access_key');
  assert.ok(raw.includes("params.songId = String(meta.songId)"), '有 songId 时一起带上');
  assert.ok(!raw.includes('lyricCandidatesByKeywords'), '本地曲目有 hash，不用关键词搜索');
});

test('歌词解析器只认插件自己的本地曲目', () => {
  assert.ok(raw.includes('function registerLyricProvider()'));
  assert.ok(raw.includes('ctx.lyrics.registerResolver(SOURCE_KIND'), '解析器 id 与音源 id 一致');
  assert.ok(
    raw.includes('return isOwnLocalSource((context && context.track) || {});'),
    'match 只认自己的曲目，别抢其它歌曲的歌词'
  );
  assert.ok(raw.includes("format: 'lrc'"), '交回 LRC 文本');
  assert.ok(raw.includes('content: text'), 'content 就是拼好的 LRC');
  assert.ok(raw.includes('return null;'), '无歌词时返回 null 让宿主走后备');

  assert.ok(raw.includes('lyricCache[hash]'), '按 hash 缓存歌词');
  assert.ok(raw.includes('if (!canProvideLyrics() || lyricResolverLease) return;'), '不重复注册');
});

test('歌词解析器注册两次（激活提交前后各一次）并在注销时释放', () => {
  const activatePart = raw.slice(raw.indexOf('  registerCommands();'));
  assert.ok(
    activatePart.includes('registerLyricProvider();'),
    '主作用域提交前后都要尝试注册'
  );
  const disposePart = raw.slice(raw.indexOf('ctx.onDispose(function ()'));
  assert.ok(disposePart.includes('lyricResolverLease.dispose()'), '注销时要释放解析器');
  assert.ok(disposePart.includes('lyricCache = {}'), '注销时清缓存');
});

test('下载完成顺手落一份同名 .lrc，已有就跳过', () => {
  assert.ok(raw.includes('function saveLyricsSidecar(track, resultFile, id)'));
  assert.ok(raw.includes('saveLyricsSidecar(track, result.file, job.id)'), '落盘成功后要调用');
  assert.ok(raw.includes("path: base + '.lrc'"), '歌词与音频同目录同前缀');
  assert.ok(raw.includes('if (found) {\n          markLyricSaved(id);\n          return true;\n        }'), '已有 .lrc 不动用户的文件');
  assert.ok(raw.includes("writeText(lyricFile, text, { conflict: 'replace' })"));
});

test('「下载歌词」开关能真正关掉歌词', () => {
  assert.ok(raw.includes('downloadLyrics: true'), '默认开着');
  assert.ok(raw.includes("if (patch && typeof patch.downloadLyrics === 'boolean')"),
    '设置命令要认这个键');
  assert.ok(raw.includes('function applyLyricSetting()'), '开关改了要立刻生效');
  assert.ok(raw.includes('applyLyricSetting();'), 'patchSettings 里要调用');
  assert.ok(raw.includes('if (settings.downloadLyrics === false) return false;'), '匹配阶段就跳过');
  assert.ok(raw.includes('if (settings.downloadLyrics === false) return null;'), '解析阶段也跳过');
  assert.ok(raw.includes('if (settings.downloadLyrics === false) return Promise.resolve(false);'),
    '关掉以后下载完成不再落 .lrc');
  assert.ok(raw.includes('downloadLyrics: settings.downloadLyrics !== false'), '状态里回传给页面');
  assert.ok(raw.includes("if (typeof stored.downloadLyrics === 'boolean') settings.downloadLyrics = stored.downloadLyrics;"),
    '重启后恢复开关');
});

test('「下载歌词」升级后默认勾上，老配置里关过的也掰回勾上', () => {
  assert.ok(raw.includes('settingsRevision: 1'), '配置带版本号，默认值改过才加一');
  assert.ok(raw.includes('if (Number(stored.settingsRevision || 0) < Number(DEFAULT_SETTINGS.settingsRevision)) {'),
    '老配置（没有版本号或更旧）才迁移');
  assert.ok(raw.includes('settings.downloadLyrics = true;\n          settings.settingsRevision = DEFAULT_SETTINGS.settingsRevision;'),
    '迁移只把歌词开关掰回勾上并记版本');
  assert.ok(raw.includes('if (migrated) applyLyricSetting();'), '迁移后歌词解析器要跟着起来');
  assert.ok(raw.includes('return migrated ? persistSettings().then(function () { return result; }) : result;'),
    '迁移结果写回存储，不然下次启动又读到 false');
});

test('落过歌词的记录带「有歌词」标记', () => {
  assert.ok(raw.includes("let lyricTasks = {};"), '按记录 id 记一份');
  assert.ok(raw.includes('function markLyricSaved(id)'), '落盘成功后打标记');
  assert.ok(raw.includes('markLyricSaved(id);'), '写入和已存在两条路径都要打');
  assert.ok(raw.includes('hasLyric: Boolean(lyricTasks[snapshot.id])'), '状态里回传给页面');
  assert.ok(raw.includes("delete lyricTasks[id];"), '删记录时一并清掉');
  assert.ok(raw.includes("readValue('lyricTasks')"), '重启后能恢复');
  assert.ok(raw.includes("lyricTasks = values[6] && typeof values[6] === 'object' ? values[6] : {};"));
});

test('拖入的文件没有下载记录，就不硬套别人的歌词', () => {

  const block = raw.slice(raw.indexOf('function lyricMetaFor(track)'));
  assert.ok(block.startsWith('function lyricMetaFor(track)'), '找不到 lyricMetaFor');
  const body = block.slice(0, block.indexOf('\n  }'));
  assert.ok(body.includes('snapshots[ids[i]]'), '必须从下载快照反查');
  assert.ok(body.includes('return null;'), '查不到就返回 null');
  assert.ok(!body.includes('droppedFiles'), '不能拿拖入文件去猜歌词');
});
