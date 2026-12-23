import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = await readFile(path.resolve(here, '..', 'entry.mjs'), 'utf8');

test('下载固定使用 conflict=replace', () => {
  assert.ok(source.includes("conflict: 'replace'"), 'conflict 必须固定为 replace');
  assert.ok(
    !source.includes("? 'replace' : 'rename'"),
    '不能再按策略切到 rename：宿主的 rename 分支在 Windows 上必然失败'
  );
});

test('replace 策略直接用原名，其余策略先占位', () => {
  assert.ok(source.includes("const requested = relativeFile(directory, item.stem + '.' + resolved.extension)"));
  assert.ok(source.includes("const picking = settings.onConflict === 'replace'"));
  assert.ok(source.includes('reserveTarget(directory, item.stem, resolved.extension'));
});

test('旧记录里的 AlreadyExists 给出可操作提示', () => {
  assert.ok(source.includes("snapshot.errorCode === 'AlreadyExists'"));
});

test('批量下载永远串行（并发 1）', () => {
  assert.ok(source.includes('const MAX_CONCURRENT = 1;'), '并发上限常量必须是 1');
  assert.ok(source.includes('const limit = MAX_CONCURRENT;'), 'pumpQueue 只用常量，不读用户设置');
  assert.ok(source.includes('maxConcurrent: MAX_CONCURRENT,'), '宿主 startNative 也只给 1');
  assert.ok(!source.includes('Math.min(4, Math.round'), '不允许再把并发放回 1~4');
});

test('一键暂停 / 继续全部走 bulkAction', () => {
  assert.ok(source.includes('function bulkAction(action)'));
  assert.ok(source.includes("ctx.registerCommand('download.pauseAll', function () { return bulkAction('pause'); });"));
  assert.ok(source.includes("ctx.registerCommand('download.resumeAll', function () { return bulkAction('resume'); });"));
  assert.ok(source.includes("action === 'pause' && snapshot.canPause && snapshot.state !== 'paused'"));
  assert.ok(source.includes("action === 'resume' && (snapshot.canResume || snapshot.state === 'paused')"));
  assert.ok(source.includes("if (action === 'pause' && (task.state === 'queued' || task.state === 'resolving')) ids.push(task.id);"),
    '本地排队/解析中的任务也要一起暂停');
});

test('音质档位不会被默认设置顶替', () => {
  assert.ok(source.includes('function qualityToken(value)'), '要有音质段归一函数');
  assert.ok(source.includes('return qualityFromPlayer(text);'), 'hi_res / viper_tape 这类写法也要认');
  assert.ok(source.includes('const requested = qualityToken(parts[2]);'),
    '还原记录时必须按 sourceKey 里的档位，不能回落到 settings.quality');
  assert.ok(!source.includes('VALID_QUALITIES.indexOf(parts[2]) >= 0 ? parts[2] : settings.quality'),
    '回落默认音质会把 Hi-Res 下载说成请求蝰蛇母带');
  assert.ok(source.includes('const quality = qualityToken(forcedQuality) || settings.quality;'));
  const created = source.indexOf("qualityNotes[job.id] = {");
  const slice = source.slice(created, created + 700);
  assert.ok(slice.includes('saveQualityNotes();'), '记录一建好就落盘，重装插件不会丢请求档位');
});

test('暂停后继续不改变音质档位', () => {
  assert.ok(source.includes('function noteFor(snapshot)'), '缺失的音质记录要能从 snapshot 还原');
  assert.ok(source.includes('if (qualityNotes[id]) return qualityNotes[id];'),
    '记录在，档位就以记录为准，继续下载不会再算一遍');
  assert.ok(source.includes('resolved: requested,'), '老记录还原时按 sourceKey 的档位当实际档位，不猜降档');
  assert.ok(!source.includes('durationMs: Number(meta.durationMs'), '不再需要曲目时长去算码率');
  const resume = source.slice(source.indexOf("if (action === 'resume') {"));
  assert.ok(resume.includes('watchCompletion(job, trackFromSourceKey(snapshot.sourceKey)'),
    '继续后要重新挂上完成监听，好出完成 toast');
  assert.ok(resume.includes('if (!completionActive[job.id])'), '别重复挂同一个监听');
});

test('解析音源也占并发名额，不会同时查多首的音质', () => {
  assert.ok(source.includes('const limit = MAX_CONCURRENT;'));
  assert.ok(source.includes("if (task.state === 'resolving' || task.state === 'starting') running += 1;"),
    '本地正在解析音源的条目要计入 running，否则边下边加歌会并发查音质');
  assert.ok(source.includes('while (queue.length && running + started < limit)'));
});

test('清空只作用于当前栏，并按勾选决定是否删文件', () => {
  assert.ok(source.includes('const deleteFiles = Boolean(args && args.deleteFiles);'));
  assert.ok(source.includes('return removeTask({ id: id, deleteFile: deleteFiles, fileMisses: fileMisses });'),
    'deleteFiles 要透传到 removeTask，未勾选时只删记录；漏删的文件顺手攒起来');
  assert.ok(source.includes("ctx.registerCommand('download.clearCompleted', function (args) { return clearCompleted(args); });"),
    '只清已完成的命令保留');
  assert.ok(source.includes("ctx.registerCommand('download.clearAll', function (args) { return clearCompleted(args); });"),
    '清空全部把 scope 原样交给 clearCompleted，不再强行 all');
  assert.ok(source.includes("const scope = String((args && args.scope) || '');"), '要认 scope');
  assert.ok(source.includes("const wantActive = scope !== 'done';") &&
    source.includes("const wantDone = scope !== 'active';"), '两个栏互相排斥');
  assert.ok(source.includes('const ended = DONE_STATES.indexOf(String(state)) >= 0;') &&
    source.includes('return ended ? wantDone : wantActive;'), '完成/取消/中断归已完成栏，进行中和失败的归进行中栏');
  assert.ok(source.includes("const DONE_STATES = ['completed', 'canceled', 'interrupted'];"),
    '失败的留在进行中，不算已完成');
  assert.ok(source.includes('return inScope(snapshot.state);') && source.includes('return inScope(task.state);'),
    '宿主任务和本地排队任务都按栏过滤');
  assert.ok(!source.includes('all: true'), '不再有「两边一起清」的老分支');
  assert.ok(source.includes('awaitOperation(job.cancel()).catch'), '进行中的先取消再移除，避免留后台任务');
});

test('清空全部逐条串行删，失败会重试并如实报数', () => {

  assert.ok(!source.includes('return Promise.all(every.map('), '不再并发删记录');
  assert.ok(source.includes('const step = function (index) {') &&
    source.includes('return removeOne(every[index]).then(function () { return step(index + 1); });'),
    '改成一串到底的串行删除');
  assert.ok(source.includes('ctx.downloads.list(0, 256)'), '删之前先把宿主那边的记录也拉一遍');
  assert.ok(source.includes('awaitOperation(ctx.downloads.attach(id))'), '删除失败先 attach 回来再取消');
  assert.ok(source.includes("'还有 ' + failed.length + ' 条没清掉，再点一次「清空全部」试试'"),
    '真删不掉要如实告诉用户，不能假装清完');
  assert.ok(source.includes('count: every.length - failed.length'), '返回的成功数要扣掉失败的');
});

test('暂停的任务置顶，其余按创建时间排序', () => {
  assert.ok(source.includes("const pausedA = a.state === 'paused' ? 0 : 1;"), '暂停的排前面');
  assert.ok(source.includes('if (pausedA !== pausedB) return pausedA - pausedB;'), '先按是否暂停分组');
  assert.ok(source.includes('createdAt: Number(snapshot.createdAt || snapshot.updatedAt || 0)'), '要带上创建时间');
  assert.ok(source.includes('if (createdA !== createdB) return createdB - createdA;'), '同组内按创建时间从新到旧');

  assert.ok(!source.includes('tasks.sort(function (a, b) { return Number(b.updatedAt || 0) - Number(a.updatedAt || 0); });'),
    '不能再按 updatedAt 排');
});

test('队列超过 30 首禁止下载', () => {
  assert.ok(source.includes('const QUEUE_LIMIT = 30;'), '上限是 30 首');
  assert.ok(source.includes("const QUEUE_LIMIT_MESSAGE = '失败：队列歌曲同时下载数量超出限制';"), '提示文案要一字不差');
  assert.ok(source.includes('if (preview.total > QUEUE_LIMIT)'), 'askQueue 先卡上限');
  assert.ok(source.includes('blocked: true,') && source.includes('limit: QUEUE_LIMIT'),
    '超限时给弹窗标记 blocked 与上限');
  assert.ok(source.includes('if (tracks.length > QUEUE_LIMIT)'), 'enqueueQueue 再兜一层');
  assert.ok(source.includes('if (Array.isArray(tracks) && tracks.length > QUEUE_LIMIT)'),
    'enqueueTracks 兜底，多选/右键也拦');
  assert.ok(source.includes('ctx.toast.danger(QUEUE_LIMIT_MESSAGE)'), '用宿主的失败提示');
});

test('下载队列先出清单再入队', () => {
  assert.ok(source.includes('function previewQueue()'), '要有只列清单的预览函数');
  assert.ok(source.includes('function askQueue()'), '点按钮走 askQueue，只弹确认不入队');
  assert.ok(source.includes("if (args && args.confirm)"), '确认分支才真正入队');
  assert.ok(source.includes("if (args && args.cancel)"), '取消分支清掉待确认状态');
  assert.ok(source.includes('queuePrompt: queuePrompt'), '待确认清单要进 ui state');
  assert.ok(source.includes('titles: titles.slice(0, 200)'), '清单限制条数，避免一次性塞爆渲染层');
  assert.ok(source.includes("return { total: 0, titles: [], queueTitle: '' };"), '空队列返回 total 0');
});

test('侧栏入口叫「下载歌曲」，标题带进行中数量', () => {
  assert.ok(source.includes("return total > 0 ? '下载歌曲 (' + total + ')' : '下载歌曲';"),
    '没任务叫「下载歌曲」，有任务时名字后面跟括号数量');
  assert.ok(source.includes('syncSidebarTitle(activeCount)'), '每次发布状态都按进行中数量刷新侧栏标题');
  assert.ok(!source.includes('overallPercent'), '不再在侧栏标题上挂总进度百分比');
  assert.ok(source.includes("registerSidebarItem('downloads', sidebarDefinition("), '侧栏入口始终用同一个注册键替换');
  assert.ok(!source.includes('音乐下载'), '旧名字「音乐下载」要清干净');
  assert.ok(!source.includes('酷狗下载助手'), '旧名字「酷狗下载助手」要清干净');
});

test('不再有 reveal 命令与包内程序', () => {
  assert.ok(!source.includes('download.reveal'), 'download.reveal 命令要删干净');
  assert.ok(!source.includes('ctx.process'), '不再需要宿主的 process 能力');
});

test('publish 把专辑封面带给记录行', () => {
  assert.ok(
    source.includes("cover: String((trackFromSourceKey(snapshot.sourceKey) || {}).cover || '')"),
    '宿主下载的行从解析时记下的歌曲信息里取封面'
  );
  assert.ok(
    source.includes("cover: String((task.track && task.track.cover) || '')"),
    '本地入队的行从内存里的歌曲取封面'
  );
});

test('本地播放的音源候选按本地音乐上报', () => {
  const start = source.indexOf('function localCandidate');
  assert.ok(start > 0, '必须保留 localCandidate');
  const block = source.slice(start, start + 500);
  assert.ok(block.includes("sourceKind: 'local'"), '本地文件要标成本地音源，宿主才会关掉音质切换');
  assert.ok(block.includes("quality: 'standard'"), '音质 id 仍写宿主认识的 standard，乱写会让候选被判无效');
});
