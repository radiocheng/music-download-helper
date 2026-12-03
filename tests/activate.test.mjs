import assert from 'node:assert/strict';
import * as vue from 'vue';
import { createSSRApp } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { activate } from './plugin.mjs';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const createHarness = (songUrlResponse) => {
  const storage = new Map();
  const toasts = [];
  const registered = { pages: [], settings: [], menus: [], playerbar: [], remains: false };
  const listeners = new Set();
  let resolveWait;
  const waitPromise = new Promise((resolve) => {
    resolveWait = resolve;
  });

  const handle = {
    id: 'task-1',
    subscribe(fn) {
      listeners.add(fn);
      fn({
        id: 'task-1',
        runId: 1,
        revision: 1,
        state: 'downloading',
        name: 'demo',
        target: {},
        receivedBytes: 1024,
        totalBytes: 8192,
        bytesPerSecond: 2048,
        createdAt: 0,
        updatedAt: 0,
        canPause: true,
        canResume: false,
        canRetry: false,
      });
      return () => listeners.delete(fn);
    },
    wait: () => waitPromise,
    pause: async () => {},
    resume: async () => {},
    retry: async () => {},
    cancel: async () => {},
    getSnapshot: async () => ({}),
  };

  const directory = {
    id: 'dir-1',
    name: 'Music',
    access: 'read-write',
    kind: 'user',
    available: true,
    displayPath: 'D:\\Music',
  };

  const ctx = {
    manifest: { id: 'kugou-download-helper', name: '酷狗下载助手', version: '1.0.0' },
    id: 'kugou-download-helper',
    vue,
    toast: {
      info: (m) => toasts.push(['info', m]),
      success: (m) => toasts.push(['success', m]),
      warning: (m) => toasts.push(['warning', m]),
      danger: (m) => toasts.push(['danger', m]),
    },
    storage: {
      get: async (key) => storage.get(key) ?? null,
      set: async (key, value) => {
        storage.set(key, value);
      },
      remove: async (key) => {
        storage.delete(key);
      },
    },
    fs: {
      listDirectoryGrants: async () => [directory],
      requestDirectory: async () => ({ ok: true, canceled: false, directory }),
      stat: async () => ({ size: 0 }),
    },
    net: {
      download: async () => handle,
      downloads: { remove: async () => true },
    },
    kugou: {
      music: {
        getSongUrl: async () => songUrlResponse,
        getCloudSongUrl: async () => null,
      },
    },
    kugouVerification: { request: async () => ({ ok: true }) },
    player: {
      currentTrack: vue.ref({
        id: '1',
        title: '晴天',
        artist: '周杰伦',
        albumName: '叶惠美',
        hash: 'ABCDEF',
        albumId: '123',
        albumAudioId: '456',
        mixSongId: '456',
        duration: 269,
      }),
    },
    ui: {
      addPage: (item) => registered.pages.push(item),
      settings: { define: (item) => registered.settings.push(item) },
      addSongContextMenuItem: (item) => registered.menus.push(item),
      playerbar: { register: (item) => registered.playerbar.push(item) },
      sidebar: { addItem: () => {} },
    },
    dispose: (fn) => registered.remains ? null : fn,
  };

  const complete = (path = '周杰伦 - 晴天.flac') => {
    for (const fn of listeners) {
      fn({
        id: 'task-1',
        runId: 1,
        revision: 2,
        state: 'completed',
        name: path,
        target: {},
        receivedBytes: 8192,
        totalBytes: 8192,
        createdAt: 0,
        updatedAt: 0,
        canPause: false,
        canResume: false,
        canRetry: false,
        result: { taskId: 'task-1', file: { kind: 'directory-file', directoryId: 'dir-1', relativePath: path }, bytes: 8192 },
      });
    }
    resolveWait({
      taskId: 'task-1',
      file: { kind: 'directory-file', directoryId: 'dir-1', relativePath: path },
      bytes: 8192,
    });
  };

  return { ctx, registered, toasts, storage, complete, handle };
};

const song = {
  id: '1',
  title: '晴天',
  artist: '周杰伦',
  albumName: '叶惠美',
  hash: 'ABCDEF',
  albumId: '123',
  albumAudioId: '456',
  mixSongId: '456',
  duration: 269,
};

// 1. 正常下载 + 页面渲染
{
  const harness = createHarness({
    status: 1,
    error_code: 0,
    data: { url: ['http://fs.kugou.com/20261/abcdef/res.flac'], extname: 'flac' },
  });
  activate(harness.ctx);
  await wait(20);

  assert.equal(harness.registered.pages.length, 1, '应注册下载中心页面');
  assert.equal(harness.registered.settings.length, 1, '应注册设置面板');
  assert.equal(harness.registered.menus.length, 1, '应注册歌曲右键菜单');
  assert.equal(harness.registered.playerbar.length, 1, '应注册播放栏按钮');

  const menu = harness.registered.menus[0];
  await menu.onSelect(song);
  await flush();

  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'info' && msg.includes('开始下载')),
    '应提示开始下载',
  );
  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'info' && msg.includes('周杰伦 - 晴天.flac')),
    '文件名应按「歌手 - 歌名」生成',
  );

  harness.complete();
  await flush();
  await flush();

  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'success' && msg.includes('周杰伦 - 晴天.flac')),
    '完成后应有成功提示',
  );

  const history = harness.storage.get('history');
  assert.ok(Array.isArray(history) && history.length === 1, '应写入下载记录');
  assert.equal(history[0].fileName, '周杰伦 - 晴天.flac');

  const app = createSSRApp({ render: () => vue.h(harness.registered.pages[0].component) });
  const html = await renderToString(app);
  assert.ok(html.includes('下载中心'), '页面应渲染标题');
  assert.ok(html.includes('周杰伦 - 晴天.flac'), '页面应展示已下载文件');
  assert.ok(html.includes('本次已完成'), '页面应展示已完成分组');
}

// 2. 音源失败时给出错误提示
{
  const harness = createHarness({ status: 0, error_code: 30001, error: '该歌曲版权受限' });
  activate(harness.ctx);
  await wait(20);
  await harness.registered.menus[0].onSelect(song);
  await flush();
  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'danger' && msg.includes('版权受限')),
    '失败时应展示上游错误文案',
  );
}

// 3. 未登录 / 空音源
{
  const harness = createHarness({ status: 0, error_code: 0, data: {} });
  activate(harness.ctx);
  await wait(20);
  await harness.registered.menus[0].onSelect(song);
  await flush();
  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'danger'),
    '空音源应报错',
  );
}

console.log('activate 集成测试：4 个注册入口、下载流程、失败路径、SSR 页面渲染均通过');
