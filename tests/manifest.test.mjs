import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));

const SUPPORTED_FEATURES = new Set([
  'lifecycle', 'operations', 'commands', 'storage', 'storage.sqlite', 'events', 'timers', 'tasks',
  'files.references', 'files.dialogs', 'files.io', 'files.media', 'files.audioMetadata',
  'net.downloads', 'net.request', 'net.tcp', 'net.webServer', 'net.webSocket', 'net.webSocket.client',
  'kugou.api', 'kugou.playlistSpecialId', 'kugou.verification',
  'ui.pages', 'ui.sidebar', 'ui.songMenu', 'ui.playerbar', 'ui.titlebar', 'ui.actions', 'ui.state',
  'ui.toast', 'ui.shortcuts', 'ui.settings', 'ui.navigation', 'ui.scroll', 'ui.cover',
  'playback.context', 'playback.controls', 'playback.queue', 'playback.queues', 'playback.clock',
  'playback.favorites', 'playback.lyrics', 'playback.audioSource', 'app.autoStarted',
  'lyrics.resolvers', 'lyrics.candidates',
  'manifest.platforms'
]);

const SUPPORTED_CAPABILITIES = new Set([
  'graphics', 'localFiles', 'downloads', 'unrestrictedNetwork', 'lyricEffects', 'kugouApi',
  'kugouAuth', 'kugouVerification', 'windows', 'clipboard', 'sharing', 'process',
  'serverIntercept', 'pluginsRead', 'pluginsControl', 'mediaRead', 'clipboardRead',
  'clipboardWrite', 'pluginsServices', 'pluginsDependencies', 'audioSource',
  'lyrics'
]);

test('包格式字段', () => {
  assert.equal(manifest.format, 'echomod');
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.kind, 'qml-js');
  assert.match(manifest.id, /^[a-z0-9][a-z0-9._-]*$/);
  assert.ok(manifest.version);
  assert.deepEqual(manifest.contexts, ['main']);
});

test('入口与必备文件存在', async () => {
  assert.ok(manifest.entry.endsWith('.mjs'));
  assert.ok(!manifest.entry.includes('..'));
  assert.ok(!manifest.entry.includes('\\'));
  assert.ok(!path.isAbsolute(manifest.entry));
  for (const file of [manifest.entry, manifest.icon, 'DownloadPage.qml', 'LICENSE']) {
    const info = await stat(path.join(root, file));
    assert.ok(info.isFile(), file + ' 缺失');
  }
});

test('版本号必须是 x.y.z（宿主不接受 -beta 等后缀）', () => {

  assert.match(manifest.version, /^[0-9]+\.[0-9]+\.[0-9]+$/);
});

test('requires 只允许宿主认识的字段', () => {
  const allowed = new Set(['hostVersion', 'sdkVersion', 'features', 'platforms']);
  for (const key of Object.keys(manifest.requires)) {
    assert.ok(allowed.has(key), '不支持的 requires 字段：' + key);
  }
});

test('name/tags/icon 符合宿主限制', () => {
  assert.ok(manifest.name.length > 0 && manifest.name.length <= 256);
  assert.equal(manifest.name, '下载歌曲');
  assert.ok(Array.isArray(manifest.tags) && manifest.tags.length <= 12);
  for (const tag of manifest.tags) assert.ok(tag.length <= 64);
  assert.ok(!manifest.icon.includes('..') && !manifest.icon.includes('\\'));
});

test('SDK 与宿主版本范围', () => {
  assert.match(manifest.requires.sdkVersion, /^>=1\.0\.0 <2\.0\.0$/);
  assert.match(manifest.requires.hostVersion, /^>=0\./);
});

test('能力与 feature 都在宿主白名单内', () => {
  for (const capability of manifest.capabilities) {
    assert.ok(SUPPORTED_CAPABILITIES.has(capability), '未支持的能力：' + capability);
  }
  for (const feature of manifest.requires.features) {
    assert.ok(SUPPORTED_FEATURES.has(feature), '未支持的 feature：' + feature);
  }

  assert.ok(manifest.capabilities.includes('downloads'));
  assert.ok(manifest.capabilities.includes('localFiles'));
  assert.ok(manifest.capabilities.includes('kugouApi'));

  assert.ok(!manifest.capabilities.includes('process'));
});
