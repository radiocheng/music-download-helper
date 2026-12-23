import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPath = path.resolve(here, '..', 'entry.mjs');
const tempPath = path.resolve(here, '.entry.testable.mjs');

const raw = await readFile(entryPath, 'utf8');
assert.ok(
  raw.includes("import { awaitOperation } from 'echo:plugin-sdk';"),
  'entry.mjs 必须从 echo:plugin-sdk 导入 awaitOperation'
);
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

const {
  qualityChain,
  qualityVariantHash,
  sourceUrls,
  extensionOf,
  sanitizeFileName,
  fillTemplate,
  buildFileName,
  normalizeTrack,
  errorText
} = mod;

test('音质降级链', () => {
  assert.deepEqual(qualityChain('flac'), ['flac', 'higher', 'standard']);
  assert.deepEqual(qualityChain('higher'), ['higher', 'standard']);
  assert.deepEqual(qualityChain('standard'), ['standard']);
  assert.deepEqual(qualityChain('automatic'), ['automatic', 'higher', 'standard']);
  assert.deepEqual(qualityChain('unknown'), ['flac', 'higher', 'standard']);
});

test('按 songPrivileges 变体挑 hash', () => {
  const privileges = [{
    hash: 'ABC',
    primary: { hash: 'ABC_STD', quality: 'standard', level: 1 },
    variants: [
      { hash: 'ABC_320', quality: 'higher', level: 4 },
      { hash: 'ABC_FLAC', quality: 'flac', level: 5 }
    ]
  }];
  assert.equal(qualityVariantHash(privileges, 'flac', 'abc'), 'ABC_FLAC');
  assert.equal(qualityVariantHash(privileges, 'higher', 'ABC'), 'ABC_320');
  assert.equal(qualityVariantHash(privileges, 'standard', 'ABC'), 'ABC_STD');
  assert.equal(qualityVariantHash([], 'flac', 'ABC'), 'ABC');
  assert.equal(qualityVariantHash(privileges, 'viperTape', 'ABC'), 'ABC');
});

test('playbackSource 多种返回形态取直链', () => {
  assert.deepEqual(sourceUrls({ url: 'https://a/1.flac' }), ['https://a/1.flac']);
  assert.deepEqual(
    sourceUrls({ urls: ['https://a/1.flac', 'http://b/1.flac'], backup_urls: ['https://c/1.flac'] }),
    ['https://a/1.flac', 'http://b/1.flac', 'https://c/1.flac']
  );
  assert.deepEqual(sourceUrls({ urls: ['https://a/1.flac', 'https://a/1.flac'] }), ['https://a/1.flac']);
  assert.deepEqual(sourceUrls({ url: 'file:///tmp/a.flac' }), []);
  assert.deepEqual(sourceUrls(null), []);
});

test('扩展名识别与白名单', () => {
  assert.equal(extensionOf({ extension: '.FLAC' }, ''), 'flac');
  assert.equal(extensionOf({}, 'https://x/y/abc.mp3?sign=1'), 'mp3');
  assert.equal(extensionOf({ file_name: 'song.ogg' }, ''), 'ogg');
  assert.equal(extensionOf({ extension: 'exe' }, 'https://x/y/a.exe'), '');
  assert.equal(extensionOf({}, 'https://x/y/noext'), '');
});

test('文件名清洗', () => {
  assert.equal(sanitizeFileName('周杰伦 - 晴天'), '周杰伦 - 晴天');
  assert.equal(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j'), 'a_b_c_d_e_f_g_h_i_j');
  assert.equal(sanitizeFileName('  trailing dots...  '), 'trailing dots');
  assert.equal(sanitizeFileName('CON'), '_CON');
  assert.equal(sanitizeFileName('   '), '未知歌曲');
  assert.equal(Array.from(sanitizeFileName('x'.repeat(400))).length, 120);
});

test('命名模板', () => {
  const track = { artist: '周杰伦', title: '晴天', album: '叶惠美' };
  assert.equal(buildFileName(track, 'flac', '{artist} - {title}'), '周杰伦 - 晴天');
  assert.equal(buildFileName(track, 'flac', '{title}'), '晴天');
  assert.equal(buildFileName(track, 'higher', '{artist} - {title} [{quality}]'), '周杰伦 - 晴天 [320K]');
  assert.equal(buildFileName(track, 'flac', '{album}/{title}'), '叶惠美_晴天');
  assert.equal(fillTemplate('{artist} - {unknown}', track, 'flac'), '周杰伦 - {unknown}');
  assert.equal(buildFileName({ title: '晴天' }, 'flac', '{artist} - {title}'), '未知歌手 - 晴天');
});

test('歌曲归一化兼容多种字段', () => {
  const flat = normalizeTrack({
    hash: ' a1b2 ', title: '晴天', artist: '周杰伦', albumId: 12, songId: 34, durationMs: 269000
  });
  assert.equal(flat.hash, 'A1B2');
  assert.equal(flat.albumId, '12');
  assert.equal(flat.songId, '34');
  assert.equal(flat.durationMs, 269000);

  const nested = normalizeTrack({
    data: { FileHash: 'ff00', songname: '稻香', singers: [{ name: '周杰伦' }], album_name: '魔杰座' }
  });
  assert.equal(nested.hash, 'FF00');
  assert.equal(nested.title, '稻香');
  assert.equal(nested.artist, '周杰伦');
  assert.equal(nested.album, '魔杰座');

  assert.equal(normalizeTrack(null).hash, '');
  assert.equal(normalizeTrack(null).title, '未知歌曲');
});

test('错误文案提取', () => {
  assert.equal(errorText(new Error('boom')), 'boom');
  assert.equal(errorText({ errorMessage: '上游错误' }), '上游错误');
  assert.equal(errorText('直接文本'), '直接文本');
  assert.equal(errorText(null), '未知错误');
});
