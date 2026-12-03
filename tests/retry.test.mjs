import assert from 'assert/strict';
import * as vue from 'vue';
import { createSSRApp } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { activate } from './plugin.mjs';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const song = {
  id: '1',
  title: '虹',
  artist: 'Brian Cheng',
  albumName: '虹',
  hash: 'ABCDEF',
  albumId: '1',
  albumAudioId: '2',
  duration: 212,
};

const buildCtx = ({ urls, extname, downloadImpl }) => {
  const storage = new Map();
  const toasts = [];
  const downloadCalls = [];
  const removed = [];
  const registered = { pages: [], settings: [], menus: [], playerbar: [] };

  const ctx = {
    manifest: { id: 'kugou-download-helper', name: '酷狗下载助手', version: '1.1.0' },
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
      set: async (key, value) => storage.set(key, value),
      remove: async (key) => storage.delete(key),
    },
    fs: {
      listDirectoryGrants: async () => [
        { id: 'dir-1', name: 'Music', access: 'read-write', available: true, displayPath: 'D:\\Music' },
      ],
      requestDirectory: async () => ({
        ok: true,
        canceled: false,
        directory: { id: 'dir-1', name: 'Music', access: 'read-write', available: true, displayPath: 'D:\\Music' },
      }),
    },
    net: {
      download: async (options) => {
        downloadCalls.push(options);
        return downloadImpl(options, downloadCalls.length - 1);
      },
      downloads: { remove: async (id) => removed.push(id) },
    },
    kugou: {
      music: {
        getSongUrl: async () => ({ status: 1, error_code: 0, data: { url: urls, extname } }),
        getCloudSongUrl: async () => null,
      },
    },
    kugouVerification: { request: async () => ({ ok: true }) },
    player: { currentTrack: vue.ref(song) },
    ui: {
      addPage: (item) => registered.pages.push(item),
      settings: { define: (item) => registered.settings.push(item) },
      addSongContextMenuItem: (item) => registered.menus.push(item),
      playerbar: { register: (item) => registered.playerbar.push(item) },
      sidebar: { addItem: () => {} },
    },
    dispose: (fn) => fn,
  };

  return { ctx, registered, toasts, storage, downloadCalls, removed };
};

const succeedHandle = () => {
  const listeners = new Set();
  const handle = {
    id: 'task-ok',
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    wait: async () => {
      for (const fn of listeners) {
        fn({
          id: 'task-ok',
          runId: 1,
          revision: 2,
          state: 'completed',
          receivedBytes: 1024,
          totalBytes: 1024,
          result: {
            taskId: 'task-ok',
            file: { kind: 'directory-file', directoryId: 'dir-1', relativePath: 'Brian Cheng - 虹.mp3' },
            bytes: 1024,
          },
        });
      }
      await flush();
      return {
        taskId: 'task-ok',
        file: { kind: 'directory-file', directoryId: 'dir-1', relativePath: 'Brian Cheng - 虹.mp3' },
        bytes: 1024,
      };
    },
    pause: async () => {},
    resume: async () => {},
    retry: async () => {},
    cancel: async () => {},
    getSnapshot: async () => ({}),
  };
  return handle;
};

const failHandle = (id, message) => ({
  id,
  subscribe: () => () => {},
  wait: async () => {
    throw new Error(message);
  },
  pause: async () => {},
  resume: async () => {},
  retry: async () => {},
  cancel: async () => {},
  getSnapshot: async () => ({}),
});

// 场景 1：首选 http 直链被拦截 → 自动切 https 直链成功
{
  const httpUrl = 'http://sharefs.kugou.com/2026/x/song.mp3';
  const httpsUrl = 'https://backup.kugou.com/2026/x/song.mp3';
  const harness = buildCtx({
    urls: [httpUrl, httpsUrl],
    extname: 'mp3',
    downloadImpl: (options, index) =>
      index === 0 ? failHandle('task-bad', 'net::ERR_BLOCKED_BY_CLIENT') : succeedHandle(),
  });

  activate(harness.ctx);
  await wait(20);
  await harness.registered.menus[0].onSelect(song);
  await wait(50);

  assert.equal(harness.downloadCalls.length >= 2, true, '首个地址失败后应自动换地址重试');
  assert.equal(harness.downloadCalls[0].url, httpUrl);
  assert.equal('Referer' in harness.downloadCalls[0].headers, false, 'http 直链不得携带 Referer');
  assert.deepEqual(harness.removed, ['task-bad'], '失败地址的宿主任务应被移除');

  const retried = harness.downloadCalls.find((call) => call.url.startsWith('https://'));
  assert.ok(retried, '应尝试 https 直链');
  assert.equal(retried.headers.Referer, 'https://www.kugou.com/', 'https 直链保留 Referer');

  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'success' && msg.includes('Brian Cheng - 虹.mp3')),
    '重试成功后应有完成提示',
  );
  const history = harness.storage.get('history');
  assert.ok(Array.isArray(history) && history.length === 1, '应写入下载记录');
  assert.equal(history[0].fileName, 'Brian Cheng - 虹.mp3', '文件名按「歌手 - 歌名」生成');
}

// 场景 2：所有地址都失败 → 展示可读错误 + 复制直链入口
{
  const url = 'https://sharefs.kugou.com/2026/x/song.flac';
  const harness = buildCtx({
    urls: [url],
    extname: 'flac',
    downloadImpl: (options, index) => failHandle(`task-${index}`, 'net::ERR_BLOCKED_BY_CLIENT'),
  });

  activate(harness.ctx);
  await wait(20);
  await harness.registered.menus[0].onSelect(song);
  await wait(80);

  assert.ok(
    harness.toasts.some(([level, msg]) => level === 'danger' && msg.includes('被本机网络层拦截')),
    '全部失败后应给出可读的网络拦截提示',
  );

  const app = createSSRApp({ render: () => vue.h(harness.registered.pages[0].component) });
  const html = await renderToString(app);
  assert.ok(html.includes('复制直链'), '失败卡片应提供复制直链按钮');
  assert.ok(html.includes('失败 / 已取消'), '失败任务应归入失败分组');
}

console.log('retry 集成测试：http 直链无 Referer、失败自动切换 https、全失败提示与复制直链入口均通过');
