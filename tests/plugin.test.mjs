import assert from 'node:assert/strict';
import {
  parseSongUrlResponse,
  buildFileName,
  sanitizeFileName,
  qualityChain,
  buildDownloadHeaders,
  buildDownloadPlan,
} from './plugin.mjs';

const cases = [
  {
    name: '标准 tracker 响应（url 数组 + extname）',
    input: {
      status: 1,
      error_code: 0,
      data: { url: ['http://fs.kugou.com/20261/abc/def.flac'], extname: 'flac', bitrate: 999 },
    },
    expect: { count: 1, ext: 'flac', hasError: false },
  },
  {
    name: 'url 直接字符串',
    input: { data: { url: 'http://fs.kugou.com/x/y.mp3' } },
    expect: { count: 1, ext: 'mp3', hasError: false },
  },
  {
    name: 'data 为数组对象',
    input: { data: [{ url: 'https://fs.kugou.com/x/z.ogg', extname: 'ogg' }] },
    expect: { count: 1, ext: 'ogg', hasError: false },
  },
  {
    name: '无后缀时回退空扩展名',
    input: { url: 'http://fs.kugou.com/123456/789abc' },
    expect: { count: 1, ext: '', hasError: false },
  },
  {
    name: '版权错误',
    input: { status: 0, error_code: 30001, error: '版权受限' },
    expect: { count: 0, ext: '', hasError: true, errorIncludes: '版权' },
  },
  {
    name: '空 url 数组',
    input: { status: 1, error_code: 0, data: { url: [], extname: 'mp3' } },
    expect: { count: 0, ext: '', hasError: true },
  },
  {
    name: '嵌套 data.data + backup_url',
    input: { data: { data: { url: [], backup_url: ['https://fs.kugou.com/b/track.aac'] } } },
    expect: { count: 1, ext: 'aac', hasError: false },
  },
  {
    name: 'HLS 清单被跳过',
    input: { data: { url: ['https://fs.kugou.com/live/index.m3u8'] } },
    expect: { count: 0, ext: '', hasError: true },
  },
];

let passed = 0;
for (const testCase of cases) {
  const result = parseSongUrlResponse(testCase.input);
  assert.equal(result.urls.length, testCase.expect.count, `${testCase.name}: url 数量`);
  if (testCase.expect.count > 0) {
    assert.equal(result.ext, testCase.expect.ext, `${testCase.name}: 扩展名`);
  }
  assert.equal(Boolean(result.error), testCase.expect.hasError, `${testCase.name}: 错误状态`);
  if (testCase.expect.errorIncludes) {
    assert.ok(result.error.includes(testCase.expect.errorIncludes), `${testCase.name}: 错误文案`);
  }
  passed += 1;
}

assert.equal(
  buildFileName(
    { artist: 'AC/DC', title: 'Back in Black: Live?', albumName: 'Live', qualityTag: 'FLAC' },
    'flac',
    '{artist} - {title}',
  ),
  'AC DC - Back in Black Live.flac',
);

assert.equal(
  buildFileName({ artist: '', title: '晴天' }, 'mp3'),
  '未知歌手 - 晴天.mp3',
);

assert.equal(sanitizeFileName('CON'), '_CON');
assert.equal(sanitizeFileName('  ..a/b  '), 'a b');
assert.equal(sanitizeFileName('x'.repeat(200)).length, 120);

assert.deepEqual(qualityChain('flac'), ['flac', '320', '128']);
assert.deepEqual(qualityChain('unknown'), ['flac', '320', '128']);

// 复现 net::ERR_BLOCKED_BY_CLIENT 的根因：
// http 明文直链如果带 https 来源的 Referer，Chromium 会直接拒绝请求。
const httpUrl = 'http://sharefs.kugou.com/2026/x/song.mp3';
const httpsUrl = 'https://sharefs.kugou.com/2026/x/song.mp3';

assert.equal(
  'Referer' in buildDownloadHeaders(httpUrl),
  false,
  'http 直链不能携带 Referer（否则会被 Chromium 拦截为 ERR_BLOCKED_BY_CLIENT）',
);
assert.equal(buildDownloadHeaders(httpsUrl).Referer, 'https://www.kugou.com/', 'https 直链保留 Referer');
assert.equal(buildDownloadHeaders(httpUrl)['User-Agent'].includes('Mozilla'), true, 'UA 始终保留');

const httpPlan = buildDownloadPlan([httpUrl, 'https://backup.kugou.com/b.mp3']);
assert.equal(httpPlan[0].url, httpUrl, '首选仍是解析出的原直链');
assert.equal('Referer' in httpPlan[0].headers, false, '首选 http 直链不带 Referer');
assert.equal(httpPlan[1].url, httpsUrl, '第二顺位尝试 https 变体');
assert.ok(httpPlan.some((item) => item.label === '无请求头'), '最后保留无请求头兜底');
assert.ok(httpPlan.length <= 5, '尝试次数有上限');

const httpsPlan = buildDownloadPlan([httpsUrl]);
assert.equal(httpsPlan[0].headers.Referer, 'https://www.kugou.com/', 'https 首选保留 Referer');
assert.equal(httpsPlan.filter((item) => item.url === httpsUrl).length >= 1, true);

assert.equal(buildDownloadPlan([]).length, 0, '空地址不产生计划');
assert.equal(buildDownloadPlan(['https://a.com/x.m3u8']).length, 0, 'm3u8 不进入下载计划');

console.log(`parseSongUrlResponse: ${passed}/${cases.length} 组用例通过`);
console.log('buildFileName / sanitizeFileName / qualityChain: OK');
console.log('buildDownloadHeaders / buildDownloadPlan: OK');
