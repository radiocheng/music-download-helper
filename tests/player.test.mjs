import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPath = path.resolve(here, '..', 'entry.mjs');
const tempPath = path.resolve(here, '.entry.player.mjs');

const raw = await readFile(entryPath, 'utf8');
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

test('宿主音质字符串归一成插件枚举', () => {
  const { qualityFromPlayer } = mod;
  assert.equal(qualityFromPlayer('standard'), 'standard');
  assert.equal(qualityFromPlayer('higher'), 'higher');
  assert.equal(qualityFromPlayer('flac'), 'flac');
  assert.equal(qualityFromPlayer('hi_res'), 'hiRes');
  assert.equal(qualityFromPlayer('viper_tape'), 'viperTape');
  assert.equal(qualityFromPlayer('viper_clear'), 'viperClear');
  assert.equal(qualityFromPlayer('viper_atmos'), 'viperAtmos');
  assert.equal(qualityFromPlayer('Hi-Res'), 'hiRes');
  assert.equal(qualityFromPlayer('unknown'), '');
  assert.equal(qualityFromPlayer('automatic'), '');
  assert.equal(qualityFromPlayer(''), '');
  assert.equal(qualityFromPlayer(null), '');
});

test('播放栏下载带当前音质并跳下载页', () => {
  assert.ok(raw.includes('function currentPlaybackQuality()'), '要读播放器快照音质');
  assert.ok(raw.includes('snapshot.effectiveQuality, snapshot.resolvedQuality, snapshot.quality'),
    '先取引擎已确认的实际音源：界面显示无损时不能再拿偏好档位 Hi-Res 去请求');
  assert.ok(raw.includes('enqueueTracks([track], quality || undefined)'), '播放栏按当前音质入队');
  assert.ok(raw.includes("awaitOperation(ctx.ui.navigate('downloads'))"), '有任务时打开下载页');
  assert.ok(raw.includes('if ((result && result.added) || activeTaskCount()) openDownloadsPage();'));
});

test('页面「下载当前」用下拉选的音质', () => {
  assert.ok(raw.includes('return enqueueTracks([track], settings.quality || undefined);'),
    '页面按钮不该被播放器的实际音源档位带走');
});

test('同名不同后缀不占位，只有同后缀才改名', () => {
  assert.ok(raw.includes('function stemKey(file)'), '主文件名比较单独走 stemKey');
  assert.ok(
    raw.includes("return file.grantId + ':' + file.revision + ':' + String(file.path || '').toLowerCase();"),
    'pathKey 必须保留后缀'
  );
  assert.ok(!raw.includes("String(file.path || '').replace(/\\.[^.]+$/, '').toLowerCase()"),
    'pathKey 不能再裁掉后缀');
  assert.ok(raw.includes('stemKey(snapshot.target) === stemKey('), '下载中判重用 stemKey');
});

test('目标音质拿不到时按接口成败降档并标记', () => {
  assert.ok(raw.includes('const verdict = qualityFromContainer(quality, ext, index > 0);'),
    '降档与否只看降级链有没有往前走过，加上容器兜底');
  assert.ok(raw.includes('qualityNotes[job.id] = {'), '降档信息要挂到宿主任务 id 上');
  assert.ok(raw.includes('degraded: Boolean(note && note.degraded)'), 'publish 要把降档标记带给 QML');
  assert.ok(raw.includes('degraded: Boolean(task.degraded)'));
  assert.ok(raw.includes("'已降档：「'"), '完成时给一句降档 toast');
  assert.ok(!raw.includes('，已降档为'), '解析阶段不再提前下结论');
  assert.ok(raw.includes('delete qualityNotes[id];'), '移除记录时清理降档信息');
});

test('本地不再按直链标记、码率或文件头猜音质', () => {
  assert.ok(!raw.includes('function qualityFromUrl'), '直链的 _qu 标记实测不可信，已经不用了');
  assert.ok(!raw.includes('qualityFromBitrate'), '码率估算会把 24bit/48kHz 的 Hi-Res 误判成普通无损');
  assert.ok(!raw.includes('qualityFromHeader'), '文件头解析也一并去掉，判定只认接口');
  assert.ok(!raw.includes('probeQuality'), '完成时不再读文件');
  assert.ok(!raw.includes('function measureQuality'), '没有落盘后的二次判定');
  assert.ok(!raw.includes('async function'), '宿主 JS 引擎不认 async function，只能是纯 Promise');
  const { qualityFromContainer } = mod;

  assert.equal(qualityFromContainer('hiRes', 'flac', false).quality, 'hiRes');
  assert.equal(qualityFromContainer('hiRes', 'flac', false).degraded, false,
    '24bit/48kHz 的 Hi-Res 也是 .flac，不能因为后缀相同就说降档');

  const fell = qualityFromContainer('viperTape', 'flac', true);
  assert.equal(fell.degraded, true);

  assert.equal(qualityFromContainer('flac', 'mp3', false).quality, 'higher');
  assert.equal(qualityFromContainer('flac', 'mp3', false).degraded, true);
  assert.equal(qualityFromContainer('higher', 'mp3', false).degraded, false, '本来就要的有损档位不算降档');
  assert.equal(qualityFromContainer('standard', 'mp3', false).degraded, false);
});

test('下载记录带文件大小，行内不再有打开位置', async () => {
  const qml = await readFile(path.resolve(here, '..', 'DownloadPage.qml'), 'utf8');
  assert.ok(raw.includes('fileSize: Number((snapshot.result && snapshot.result.bytes) || snapshot.totalBytes || 0)'),
    '原生任务要带落盘字节数');
  assert.ok(/fileSize:\s*0/.test(raw), '本地任务也要有 fileSize 字段，别让 QML 拿到 undefined');
  assert.ok(qml.includes('row.task.fileSize'), '记录行读 fileSize');

  assert.ok(!qml.includes('打开位置'), '记录行里不该再有打开位置');
  assert.ok(!qml.includes('openTaskFolder'), '定位单条文件的函数一并删掉');
  assert.ok(qml.includes('onClicked: root.openDirectory()'), '页面顶部的打开目录还在');

  assert.ok(qml.includes('text: "降档下载"'), '降档标签只写「降档下载」，实际档位另有标签');
  assert.ok(!qml.includes('未实测'), '档位由接口确定，不再有「未实测」的分支');
  assert.ok(qml.includes('readonly property string sizeText'));
});
