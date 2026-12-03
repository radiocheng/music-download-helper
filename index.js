/**
 * 酷狗下载助手 · EchoMusic 插件
 *
 * 设计要点：
 * 1. 不自己伪造酷狗鉴权。音源地址一律通过宿主 ctx.kugou.music.getSongUrl()
 *    获取，由 EchoMusic 自动附带当前登录态、设备态并完成 auth 聚合。
 * 2. 酷狗 CDN 的文件名是哈希串（抓包看到的“乱码”），所以落盘文件名完全
 *    由歌曲元数据重建，例如「周杰伦 - 晴天.flac」。
 * 3. 下载走宿主 ctx.net.download()：主进程流式写入、支持续传/暂停/校验，
 *    不会把整首歌读进渲染进程内存。
 * 4. 音质按「无损 → 320k → 128k」自动降级，避免非会员直接失败。
 */

const AUDIO_EXTENSIONS = ['flac', 'mp3', 'ogg', 'm4a', 'aac', 'wav', 'ape', 'opus', 'wma'];

const DEFAULT_SETTINGS = {
  quality: 'flac',
  nameTemplate: '{artist} - {title}',
  onConflict: 'rename',
  notifyOnComplete: true,
};

const QUALITY_CHAIN = {
  flac: ['flac', '320', '128'],
  high: ['high', 'flac', '320', '128'],
  '320': ['320', '128'],
  '128': ['128'],
  viper_tape: ['viper_tape', 'flac', '320', '128'],
};

const QUALITY_LABEL = {
  flac: '无损 FLAC',
  high: 'Hi-Res',
  '320': '高品质 320k',
  '128': '标准 128k',
  viper_tape: '蝰蛇母带',
};

const QUALITY_TAG = {
  flac: 'FLAC',
  high: 'HiRes',
  '320': '320K',
  '128': '128K',
  viper_tape: 'Master',
};

const QUALITY_EXT = {
  flac: 'flac',
  high: 'flac',
  '320': 'mp3',
  '128': 'mp3',
  viper_tape: 'flac',
};

const STATE_TEXT = {
  resolving: '解析音源',
  queued: '排队中',
  connecting: '连接中',
  downloading: '下载中',
  paused: '已暂停',
  interrupted: '已中断',
  verifying: '校验文件',
  committing: '写入文件',
  completed: '已完成',
  failed: '失败',
  canceled: '已取消',
};

const FINAL_STATES = new Set(['completed', 'failed', 'canceled']);

const isFinalState = (state) => FINAL_STATES.has(String(state || ''));

const UPSTREAM_ERRORS = {
  20010: '参数错误，请重试',
  20017: '需要登录酷狗账号后下载',
  20018: '账号权限不足',
  20028: '需要完成安全验证',
  30001: '该歌曲版权受限，无法下载',
  30002: '该歌曲暂不提供下载',
  30010: '登录状态已失效，请重新登录',
};

/* ------------------------------------------------------------------ */
/* 纯函数：响应解析                                                     */
/* ------------------------------------------------------------------ */

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const looksLikeHttpUrl = (value) => /^https?:\/\//i.test(String(value || '').trim());

/**
 * 递归收集响应里的播放地址。兼容：
 * { data: { url: [...] } }、{ data: [{ url }] }、{ data: 'http://...' }、
 * { url, backup_url } 以及被 request 层原样返回的 body 等形态。
 */
const collectUrls = (value, out, depth = 0) => {
  if (depth > 6 || value === null || value === undefined) return;
  if (typeof value === 'string') {
    const url = value.trim();
    // HLS 清单不是可直接落盘的音频文件，跳过以免下载到一段文本。
    if (looksLikeHttpUrl(url) && !/\.m3u8(?:[?#]|$)/i.test(url) && !out.includes(url)) out.push(url);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrls(item, out, depth + 1);
    return;
  }
  if (!isPlainObject(value)) return;

  let foundAtThisLevel = false;
  const keys = ['url', 'play_url', 'playUrl', 'backup_url', 'backupUrl', 'backupUrls', 'src'];
  for (const key of keys) {
    if (!(key in value)) continue;
    const before = out.length;
    collectUrls(value[key], out, depth + 1);
    if (out.length > before) foundAtThisLevel = true;
  }
  if (foundAtThisLevel) return;
  for (const key of ['data', 'info', 'result']) {
    if (key in value) collectUrls(value[key], out, depth + 1);
  }
};

const findDeepValue = (value, keys, depth = 0) => {
  if (!isPlainObject(value) || depth > 5) return undefined;
  for (const key of keys) {
    const candidate = value[key];
    if (candidate !== undefined && candidate !== null && candidate !== '') return candidate;
  }
  for (const key of ['data', 'info', 'result']) {
    const child = value[key];
    if (child) {
      const found = findDeepValue(child, keys, depth + 1);
      if (found !== undefined) return found;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findDeepValue(item, keys, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
};

const normalizeExtension = (value) => {
  const text = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  if (!text) return '';
  return AUDIO_EXTENSIONS.includes(text) ? text : '';
};

const extensionFromUrl = (url) => {
  try {
    const pathname = new URL(url).pathname;
    const match = /\.([a-z0-9]{2,5})$/.exec(pathname.toLowerCase());
    return match ? normalizeExtension(match[1]) : '';
  } catch {
    return '';
  }
};

const readUpstreamError = (payload) => {
  if (!isPlainObject(payload)) return '';
  const status = Number(payload.status ?? NaN);
  const errorCode = Number(payload.error_code ?? payload.errcode ?? 0);
  if (errorCode && UPSTREAM_ERRORS[errorCode]) return UPSTREAM_ERRORS[errorCode];
  const message = findDeepValue(payload, ['error', 'errmsg', 'msg', 'message']);
  if (typeof message === 'string' && message.trim()) return message.trim();
  if (status === 2) return '该音源需要付费或 VIP 授权';
  if (errorCode) return `酷狗接口返回错误码 ${errorCode}`;
  return '';
};

/**
 * 解析 getSongUrl / getCloudSongUrl 的返回体。
 * @returns {{urls: string[], ext: string, bitrate: number|null, error: string}}
 */
export function parseSongUrlResponse(payload) {
  const urls = [];
  collectUrls(payload, urls, 0);

  const extRaw = findDeepValue(payload, ['extname', 'extName', 'ext', 'extension', 'format']);
  const extCandidate = normalizeExtension(extRaw);
  const ext = extCandidate || (urls.length ? extensionFromUrl(urls[0]) : '');

  const bitrateRaw = findDeepValue(payload, ['bitrate', 'bitRate']);
  const bitrateValue = Number(bitrateRaw);

  const status = Number(isPlainObject(payload) ? payload.status : NaN);
  const failed = urls.length === 0;
  const error = failed ? readUpstreamError(payload) || '未获取到可用音源地址' : '';

  return {
    urls,
    ext,
    bitrate: Number.isFinite(bitrateValue) && bitrateValue > 0 ? bitrateValue : null,
    error: status === 0 && !error ? '酷狗返回空音源（可能无版权或未登录）' : error,
  };
}

/* ------------------------------------------------------------------ */
/* 纯函数：文件名                                                       */
/* ------------------------------------------------------------------ */

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function sanitizeFileName(name, maxLength = 120) {
  let text = String(name || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .replace(/[. ]+$/g, '')
    .trim();

  if (!text) text = '未命名歌曲';
  if (WINDOWS_RESERVED.test(text)) text = `_${text}`;
  if (text.length > maxLength) {
    text = text.slice(0, maxLength).replace(/[. ]+$/g, '').trim() || '未命名歌曲';
  }
  return text;
}

/**
 * 按模板生成文件名（不含目录）。占位符：{artist} {title} {album} {quality} {hash}
 */
export function buildFileName(song, ext, template = DEFAULT_SETTINGS.nameTemplate) {
  const quality = String(song?.qualityTag || '').trim();
  const vars = {
    artist: String(song?.artist || '').trim() || '未知歌手',
    title: String(song?.title || song?.name || '').trim() || '未命名歌曲',
    album: String(song?.albumName || song?.album || '').trim(),
    quality,
    hash: String(song?.hash || '').trim(),
  };

  const source = String(template || DEFAULT_SETTINGS.nameTemplate);
  let name = source.replace(/\{(\w+)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match,
  );

  name = name
    .replace(/\s*-\s*(?=\s*$)/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!name) name = `${vars.artist} - ${vars.title}`;

  const safeBase = sanitizeFileName(name);
  const safeExt = normalizeExtension(ext) || 'mp3';
  return `${safeBase}.${safeExt}`;
}

export function qualityChain(quality) {
  return QUALITY_CHAIN[String(quality || '')] || QUALITY_CHAIN.flac;
}

/* ------------------------------------------------------------------ */
/* 纯函数：下载请求头与重试计划                                          */
/* ------------------------------------------------------------------ */

const DOWNLOAD_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

/**
 * 构造下载请求头。
 *
 * 关键：Chromium 网络栈会拒绝「https 来源的 Referer 发往 http 明文地址」的请求，
 * 表现为 net::ERR_BLOCKED_BY_CLIENT，且一个字节都不会传输。
 * 酷狗有相当一部分直链是 http://，因此 http 直链一律不下发 Referer。
 */
export function buildDownloadHeaders(url) {
  const headers = {
    'User-Agent': DOWNLOAD_USER_AGENT,
    Accept: '*/*',
    'Accept-Encoding': 'identity',
  };
  if (/^https:\/\//i.test(String(url || '').trim())) headers.Referer = 'https://www.kugou.com/';
  return headers;
}

/**
 * 为解析出的直链生成下载尝试序列：
 *   1. 首选直链（按协议裁剪 Referer）
 *   2. http 直链的 https 变体
 *   3. 接口返回的备用 CDN 地址
 *   4. 首选直链不带任何请求头（排除请求头触发的策略拦截）
 */
export function buildDownloadPlan(urls, maxAttempts = 5) {
  const list = (Array.isArray(urls) ? urls : [urls])
    .map((url) => String(url || '').trim())
    .filter((url) => looksLikeHttpUrl(url) && !/\.m3u8(?:[?#]|$)/i.test(url));

  const plan = [];
  const push = (url, headers, label) => {
    if (!url) return;
    const duplicated = plan.some(
      (item) => item.url === url && JSON.stringify(item.headers) === JSON.stringify(headers),
    );
    if (!duplicated) plan.push({ url, headers, label });
  };

  if (!list.length) return plan;

  push(list[0], buildDownloadHeaders(list[0]), '首选直链');
  if (/^http:\/\//i.test(list[0])) {
    const secure = list[0].replace(/^http:/i, 'https:');
    push(secure, buildDownloadHeaders(secure), 'https 直链');
  }
  for (let index = 1; index < list.length; index += 1) {
    push(list[index], buildDownloadHeaders(list[index]), `备用地址 ${index}`);
  }
  push(list[0], {}, '无请求头');

  return plan.slice(0, Math.max(1, maxAttempts));
}

const NETWORK_ERROR_HINTS = [
  [
    /ERR_BLOCKED_BY_CLIENT/i,
    '下载被本机网络层拦截：http 直链不能携带 https Referer（插件已自动规避），若仍失败请检查安全软件或代理规则',
  ],
  [/ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_EMPTY_RESPONSE/i, '连接被中断，请检查代理或网络后重试'],
  [/ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/i, '网络不可用或域名解析失败，请检查网络后重试'],
  [/ERR_CONNECTION_TIMED_OUT|ERR_TIMED_OUT/i, '连接超时，请稍后重试'],
  [/ERR_CERT|ERR_SSL/i, 'HTTPS 证书校验失败，请检查系统时间或代理软件'],
];

const friendlyDownloadError = (error, attempts = 0) => {
  const raw = errorText(error);
  const hint = NETWORK_ERROR_HINTS.find(([pattern]) => pattern.test(raw));
  const suffix = attempts > 1 ? `（已尝试 ${attempts} 个音源地址）` : '';
  if (!hint) return `${raw}${suffix}`;
  return `${hint[1]}${suffix}`;
};

/* ------------------------------------------------------------------ */
/* 插件入口                                                             */
/* ------------------------------------------------------------------ */

const formatBytes = (value) => {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let index = 0;
  let size = bytes;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size >= 100 || index === 0 ? Math.round(size) : size.toFixed(1)}${units[index]}`;
};

const formatTime = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const joinPath = (base, relativePath) => {
  if (!base) return relativePath;
  if (!relativePath) return base;
  const separator = base.includes('\\') ? '\\' : '/';
  return `${base.replace(/[\\/]+$/, '')}${separator}${relativePath}`;
};

const errorText = (error) => {
  if (!error) return '未知错误';
  const body = error?.response?.body ?? error?.response?.data;
  if (body && typeof body === 'object') {
    const upstream = readUpstreamError(body);
    if (upstream) return upstream;
  }
  if (typeof error === 'string') return error;
  if (error.message) return String(error.message);
  return String(error);
};

const toPlainSong = (song) => ({
  id: song?.id != null ? String(song.id) : '',
  title: String(song?.title || song?.name || '').trim(),
  artist: String(song?.artist || '').trim(),
  albumName: String(song?.albumName || song?.album || '').trim(),
  duration: Number(song?.duration) || 0,
  hash: String(song?.hash || '').trim(),
  albumId: song?.albumId != null ? String(song.albumId) : '',
  albumAudioId: song?.albumAudioId != null ? String(song.albumAudioId) : '',
  mixSongId: song?.mixSongId != null ? String(song.mixSongId) : '',
  cloudFileId: song?.cloudFileId != null ? String(song.cloudFileId) : '',
  audioUrl: String(song?.audioUrl || '').trim(),
  source: String(song?.source || '').trim(),
});

export function activate(ctx) {
  const { defineComponent, h, reactive, computed } = ctx.vue;

  /* ------------------------------ 状态 ------------------------------ */

  const settings = reactive({ ...DEFAULT_SETTINGS });
  const tasks = reactive([]);
  const history = reactive([]);
  const folder = reactive({ id: '', name: '', path: '', available: false });

  const handles = new Map();
  const disposers = new Set();

  const loadSettings = async () => {
    const saved = await ctx.storage.get('settings');
    if (saved && typeof saved === 'object') {
      Object.assign(settings, {
        quality: QUALITY_CHAIN[saved.quality] ? saved.quality : DEFAULT_SETTINGS.quality,
        nameTemplate:
          typeof saved.nameTemplate === 'string' && saved.nameTemplate.trim()
            ? saved.nameTemplate
            : DEFAULT_SETTINGS.nameTemplate,
        onConflict: ['fail', 'rename', 'replace'].includes(saved.onConflict)
          ? saved.onConflict
          : DEFAULT_SETTINGS.onConflict,
        notifyOnComplete:
          typeof saved.notifyOnComplete === 'boolean'
            ? saved.notifyOnComplete
            : DEFAULT_SETTINGS.notifyOnComplete,
      });
    }
  };

  const loadFolder = async () => {
    const saved = await ctx.storage.get('folder');
    if (saved && typeof saved === 'object' && saved.id) {
      folder.id = String(saved.id);
      folder.name = String(saved.name || '');
      folder.path = String(saved.path || '');
      await refreshFolder();
    }
  };

  const refreshFolder = async () => {
    if (!folder.id) {
      folder.available = false;
      return false;
    }
    try {
      const grants = await ctx.fs.listDirectoryGrants();
      const grant = Array.isArray(grants) ? grants.find((item) => String(item.id) === folder.id) : null;
      folder.available = Boolean(grant && grant.available);
      if (grant) {
        folder.name = String(grant.name || folder.name || '');
        folder.path = String(grant.displayPath || folder.path || '');
      }
    } catch {
      folder.available = false;
    }
    return folder.available;
  };

  const persistFolder = async () => {
    await ctx.storage.set('folder', {
      id: folder.id,
      name: folder.name,
      path: folder.path,
    });
  };

  const chooseFolder = async () => {
    const result = await ctx.fs.requestDirectory({
      access: 'read-write',
      purpose: '保存下载的音乐文件',
      persist: true,
    });
    if (!result || !result.ok) {
      ctx.toast.warning(result?.error?.message || '无法打开目录选择器');
      return false;
    }
    if (result.canceled) return false;
    folder.id = String(result.directory.id);
    folder.name = String(result.directory.name || '');
    folder.path = String(result.directory.displayPath || '');
    folder.available = Boolean(result.directory.available);
    await persistFolder();
    ctx.toast.success(`下载目录已设为：${folder.path || folder.name}`);
    return true;
  };

  const ensureFolder = async () => {
    if (folder.id && (await refreshFolder())) return folder.id;
    const ok = await chooseFolder();
    return ok ? folder.id : '';
  };

  /* ---------------------------- 音源解析 ---------------------------- */

  const requestWithVerification = async (runOnce, attempt = 0) => {
    const body = await runOnce();
    const challenge = body?.ssaCode || body?.eventId || body?.data?.ssaCode || '';
    const errorCode = Number(body?.error_code ?? 0);
    if (attempt < 1 && challenge && typeof ctx.kugouVerification?.request === 'function') {
      const verified = await ctx.kugouVerification.request(challenge);
      if (verified && verified.ok) return requestWithVerification(runOnce, attempt + 1);
      throw new Error(verified?.error || '酷狗安全验证未通过');
    }
    return body;
  };

  const resolveFromCatalog = async (song, quality) => {
    const body = await requestWithVerification(() =>
      ctx.kugou.music.getSongUrl(song.hash, quality, undefined, {
        albumId: song.albumId || undefined,
        albumAudioId: song.albumAudioId || song.mixSongId || undefined,
      }),
    );
    return parseSongUrlResponse(body);
  };

  const resolveFromCloud = async (song) => {
    if (typeof ctx.kugou.music.getCloudSongUrl !== 'function') return null;
    const body = await ctx.kugou.music.getCloudSongUrl(song.hash, {
      cloudFileId: song.cloudFileId || undefined,
      albumAudioId: song.albumAudioId || undefined,
      name: song.title || undefined,
    });
    if (!body) return null;
    // getCloudSongUrl 返回 { url, urls, payload }，真正的元信息在 payload 里。
    const parsed = parseSongUrlResponse(body.payload || body);
    return parsed.urls.length ? parsed : null;
  };

  /**
   * 依次尝试音质链，返回 {url, quality, ext}；全部失败时抛出可读错误。
   */
  const resolveAudio = async (song) => {
    const isCloud = song.source === 'cloud' || Boolean(song.cloudFileId);

    if (isCloud) {
      try {
        const cloud = await resolveFromCloud(song);
        if (cloud) {
          const cloudExt = cloud.ext || 'flac';
          return {
            url: cloud.urls[0],
            urls: cloud.urls,
            quality: cloudExt === 'flac' ? 'flac' : '320',
            ext: cloudExt,
          };
        }
      } catch {
        /* 云盘解析失败时继续尝试曲库音源 */
      }
    }

    if (!song.hash) {
      if (song.audioUrl && looksLikeHttpUrl(song.audioUrl)) {
        return {
          url: song.audioUrl,
          urls: [song.audioUrl],
          quality: 'custom',
          ext: extensionFromUrl(song.audioUrl) || 'mp3',
        };
      }
      throw new Error('这首歌没有酷狗 hash，无法解析音源');
    }

    const chain = qualityChain(settings.quality);
    let lastError = '';
    for (const quality of chain) {
      try {
        const parsed = await resolveFromCatalog(song, quality);
        if (parsed.urls.length) {
          return {
            url: parsed.urls[0],
            urls: parsed.urls,
            quality,
            ext: parsed.ext || QUALITY_EXT[quality] || 'mp3',
          };
        }
        lastError = parsed.error || lastError;
      } catch (error) {
        lastError = errorText(error) || lastError;
      }
    }
    throw new Error(lastError || '暂时无法获取音源，可能无版权或需要会员');
  };

  /* ----------------------------- 下载流程 ---------------------------- */

  const activeCount = computed(
    () => tasks.filter((task) => !isFinalState(task.state)).length,
  );

  const appendHistory = async (record) => {
    const item = {
      id: record.key,
      taskId: record.taskId || '',
      title: record.title,
      artist: record.artist,
      fileName: record.fileName,
      path: record.path,
      quality: record.qualityLabel,
      bytes: record.total || record.received || 0,
      finishedAt: record.finishedAt || Date.now(),
      song: record.song,
    };
    history.unshift(item);
    const trimmed = history.slice(0, 100).map((entry) => ({ ...entry }));
    await ctx.storage.set('history', trimmed);
  };

  const subscribeHandle = (record, handle) => {
    const unsubscribe = handle.subscribe((snapshot) => {
      record.taskId = snapshot.id;
      record.state = snapshot.state;
      record.received = snapshot.receivedBytes || 0;
      record.total = snapshot.totalBytes || 0;
      record.speed = snapshot.bytesPerSecond || 0;
      if (snapshot.state === 'completed' && snapshot.result) {
        record.path = snapshot.result.file?.relativePath || record.path;
        record.bytes = snapshot.result.bytes || record.received;
      }
      if (snapshot.state === 'failed' && snapshot.error) {
        record.rawMessage = snapshot.error.message || '';
      }
    });
    disposers.add(unsubscribe);
    return unsubscribe;
  };

  /**
   * 按候选地址依次尝试下载：某个地址失败就立刻换下一个，
   * 失败地址对应的宿主任务会被移除，避免下载中心被无效任务刷屏。
   */
  const runDownloadAttempts = async (record, directoryId, plan) => {
    let lastError = null;

    for (let index = 0; index < plan.length; index += 1) {
      if (record.state === 'canceled') return;
      const attempt = plan[index];
      record.sourceUrl = attempt.url;
      record.attempt = index + 1;

      let handle = null;
      let unsubscribe = null;
      try {
        handle = await ctx.net.download({
          url: attempt.url,
          headers: attempt.headers,
          target: { directoryId, relativePath: record.fileName },
          name: record.fileName,
          conflict: settings.onConflict,
          sourceKey: `${record.songKey}:${attempt.url}`,
        });

        record.taskId = handle.id;
        record.state = 'queued';
        if (index > 0) record.message = `已切换第 ${index + 1} 个音源地址（${attempt.label}）`;
        handles.set(record.key, handle);
        unsubscribe = subscribeHandle(record, handle);

        const result = await handle.wait();
        unsubscribe?.();
        if (unsubscribe) disposers.delete(unsubscribe);
        handles.delete(record.key);
        record.state = 'completed';
        record.path = result.file?.relativePath || record.fileName;
        record.bytes = result.bytes || record.received;
        record.total = record.total || record.bytes;
        record.finishedAt = Date.now();
        record.message = '';
        record.rawMessage = '';
        await appendHistory(record);
        if (settings.notifyOnComplete) {
          ctx.toast.success(`已下载：${record.path || record.fileName}`);
        }
        return;
      } catch (error) {
        unsubscribe?.();
        if (unsubscribe) disposers.delete(unsubscribe);
        if (handle) {
          handles.delete(record.key);
          await ctx.net.downloads.remove(handle.id).catch(() => {});
        }
        lastError = error;
        if (record.state === 'canceled' || record.state === 'completed') return;
        record.state = 'failed';
        record.message = errorText(error);
        record.rawMessage = errorText(error);
      }
    }

    record.state = 'failed';
    record.finishedAt = Date.now();
    record.message = friendlyDownloadError(lastError, plan.length);
    ctx.toast.danger(`下载失败：${record.message}`);
  };

  const startDownload = async (inputSong, options = {}) => {
    const song = toPlainSong(inputSong);
    if (!song.title) {
      ctx.toast.warning('缺少歌曲信息，无法下载');
      return;
    }

    const quality = options.quality || settings.quality;
    const songKey = `${song.hash || song.audioUrl}|${quality}`;
    const duplicated = tasks.find(
      (task) => !isFinalState(task.state) && task.songKey === songKey,
    );
    if (duplicated) {
      ctx.toast.info(`《${duplicated.title}》正在下载中`);
      return;
    }

    const directoryId = await ensureFolder();
    if (!directoryId) {
      ctx.toast.info('未选择下载目录，已取消');
      return;
    }

    const raw = {
      key: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      songKey,
      taskId: '',
      title: song.title,
      artist: song.artist || '未知歌手',
      album: song.albumName,
      quality,
      qualityLabel: QUALITY_LABEL[quality] || quality,
      fileName: '',
      path: '',
      state: 'resolving',
      message: '',
      rawMessage: '',
      sourceUrl: '',
      attempt: 0,
      planSize: 0,
      received: 0,
      total: 0,
      speed: 0,
      createdAt: Date.now(),
      finishedAt: 0,
      song,
    };
    tasks.unshift(raw);
    const record = tasks[0];

    try {
      const source = await resolveAudio(song);
      record.ext = source.ext;
      record.quality = source.quality;
      record.qualityLabel = QUALITY_LABEL[source.quality] || '自定义音源';
      record.fileName = buildFileName(
        { ...song, qualityTag: QUALITY_TAG[source.quality] || '' },
        source.ext,
        settings.nameTemplate,
      );

      const urls = Array.isArray(source.urls) && source.urls.length ? source.urls : [source.url];
      const plan = buildDownloadPlan(urls);
      if (!plan.length) throw new Error('未获取到可下载的音源地址');

      record.planSize = plan.length;
      ctx.toast.info(`开始下载：${record.fileName}`);

      // 不阻塞菜单/按钮回调，后台逐个候选地址尝试即可。
      void runDownloadAttempts(record, directoryId, plan).catch((error) => {
        record.state = 'failed';
        record.message = friendlyDownloadError(error, plan.length);
        record.finishedAt = Date.now();
        ctx.toast.danger(`下载失败：${record.message}`);
      });
    } catch (error) {
      if (record.state !== 'completed') {
        record.state = 'failed';
        record.message = errorText(error);
        record.finishedAt = Date.now();
        ctx.toast.danger(`下载失败：${record.message}`);
      }
      handles.delete(record.key);
    }
  };

  const downloadCurrent = async () => {
    const track = ctx.player?.currentTrack?.value || null;
    if (!track) {
      ctx.toast.info('当前没有正在播放的歌曲');
      return;
    }
    await startDownload(track);
  };

  /* ---------------------------- 任务控制 ---------------------------- */

  const pauseTask = async (record) => {
    const handle = handles.get(record.key);
    if (!handle) return;
    try {
      await handle.pause();
    } catch (error) {
      ctx.toast.warning(`暂停失败：${errorText(error)}`);
    }
  };

  const resumeTask = async (record) => {
    const handle = handles.get(record.key);
    if (!handle) return;
    try {
      await handle.resume();
    } catch (error) {
      ctx.toast.warning(`继续失败：${errorText(error)}`);
    }
  };

  const cancelTask = async (record) => {
    const handle = handles.get(record.key);
    if (!handle) return;
    try {
      await handle.cancel();
    } catch (error) {
      ctx.toast.warning(`取消失败：${errorText(error)}`);
    }
  };

  const retryTask = async (record) => {
    // 旧直链可能已过期，统一重新解析音源再下载，而不是复用旧任务。
    const previousSong = record.song;
    const previousQuality = record.quality;
    removeRecord(record);
    await startDownload(previousSong, { quality: previousQuality });
  };

  const removeRecord = (record) => {
    const index = tasks.findIndex((item) => item.key === record.key);
    if (index >= 0) tasks.splice(index, 1);
    const handle = handles.get(record.key);
    handles.delete(record.key);
    if (handle) {
      void handle.cancel().catch(() => {});
      void ctx.net.downloads.remove(handle.id).catch(() => {});
    }
  };

  const clearFinished = async () => {
    for (const record of [...tasks]) {
      if (isFinalState(record.state)) removeRecord(record);
    }
    ctx.toast.success('已清理完成的任务');
  };

  const removeHistory = async (entry) => {
    const index = history.findIndex((item) => item.id === entry.id);
    if (index >= 0) history.splice(index, 1);
    await ctx.storage.set('history', history.map((item) => ({ ...item })));
    const taskId = entry.taskId;
    if (taskId) {
      void ctx.net.downloads.remove(taskId).catch(() => {});
    }
  };

  /* ---------------------------- 页面组件 ---------------------------- */

  const renderProgress = (record) => {
    const percent =
      record.total > 0 ? Math.min(100, (record.received / record.total) * 100) : 0;
    const indeterminate = !(record.total > 0);
    return h('div', { class: 'dl-progress' }, [
      h('div', { class: `dl-progress-track${indeterminate ? ' is-indeterminate' : ''}` }, [
        h('div', {
          class: 'dl-progress-fill',
          style: indeterminate ? undefined : { width: `${percent.toFixed(1)}%` },
        }),
      ]),
      h('div', { class: 'dl-progress-meta' }, [
        h(
          'span',
          {},
          record.total > 0
            ? `${formatBytes(record.received)} / ${formatBytes(record.total)} · ${percent.toFixed(0)}%`
            : `已接收 ${formatBytes(record.received)}`,
        ),
        h(
          'span',
          {},
          record.state === 'downloading' && record.speed
            ? `${formatBytes(record.speed)}/s`
            : STATE_TEXT[record.state] || record.state,
        ),
      ]),
    ]);
  };

  const actionButton = (label, onClick, variant = 'ghost') =>
    h(
      'button',
      {
        class: `dl-btn dl-btn--${variant}`,
        type: 'button',
        onClick: (event) => {
          event?.stopPropagation?.();
          void onClick();
        },
      },
      label,
    );

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      ctx.toast.success('直链已复制到剪贴板');
    } catch {
      ctx.toast.warning('复制失败，请手动复制');
    }
  };

  // 宿主的 window.open 只把 https 链接交给系统浏览器，http 链接只能复制。
  const openSourceUrl = async (url) => {
    if (!/^https:\/\//i.test(String(url || ''))) {
      await copyText(url);
      return;
    }
    try {
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      await copyText(url);
    }
  };

  const renderTask = (record) => {
    const active = !isFinalState(record.state);
    const canPause = ['queued', 'connecting', 'downloading'].includes(record.state);
    const canResume = record.state === 'paused';
    const canCancel = active || record.state === 'paused';
    const canRetry = ['failed', 'interrupted', 'canceled'].includes(record.state);

    return h('div', { class: 'dl-task', key: record.key }, [
      h('div', { class: 'dl-task-main' }, [
        h('div', { class: 'dl-task-title' }, [
          h('span', { class: 'dl-task-name' }, record.fileName || record.title),
          h('span', { class: 'dl-chip' }, record.qualityLabel),
        ]),
        h(
          'div',
          { class: 'dl-task-sub' },
          [record.artist, record.album].filter(Boolean).join(' · ') || record.title,
        ),
        active || record.state === 'paused' || record.state === 'failed'
          ? renderProgress(record)
          : null,
        record.message
          ? h(
              'div',
              {
                class: `dl-task-note${record.state === 'failed' ? ' is-error' : ''}`,
                title: record.rawMessage || '',
              },
              record.message,
            )
          : null,
        record.path && record.state === 'completed'
          ? h('div', { class: 'dl-task-note' }, joinPath(folder.path, record.path))
          : null,
      ]),
      h('div', { class: 'dl-task-actions' }, [
        canPause ? actionButton('暂停', () => pauseTask(record)) : null,
        canResume ? actionButton('继续', () => resumeTask(record), 'primary') : null,
        canCancel ? actionButton('取消', () => cancelTask(record)) : null,
        canRetry ? actionButton('重试', () => retryTask(record), 'primary') : null,
        record.state === 'failed' && record.sourceUrl
          ? actionButton('复制直链', () => copyText(record.sourceUrl))
          : null,
        record.state === 'failed' && /^https:/i.test(record.sourceUrl || '')
          ? actionButton('浏览器打开', () => openSourceUrl(record.sourceUrl))
          : null,
        !active ? actionButton('移除', () => removeRecord(record)) : null,
      ]),
    ]);
  };

  const renderHistory = (entry) =>
    h('div', { class: 'dl-history-item', key: entry.id }, [
      h('div', { class: 'dl-history-main' }, [
        h('div', { class: 'dl-task-title' }, [
          h('span', { class: 'dl-task-name' }, entry.fileName || entry.title),
          h('span', { class: 'dl-chip' }, entry.quality || ''),
        ]),
        h(
          'div',
          { class: 'dl-task-sub' },
          [entry.artist, entry.path ? joinPath(folder.path, entry.path) : '', formatTime(entry.finishedAt)]
            .filter(Boolean)
            .join(' · '),
        ),
      ]),
      h('div', { class: 'dl-task-actions' }, [
        actionButton('重新下载', () => startDownload(entry.song, { quality: settings.quality })),
        actionButton('移除记录', () => removeHistory(entry)),
      ]),
    ]);

  const DownloadPage = defineComponent({
    name: 'KugouDownloadPage',
    setup() {
      return () =>
        h('div', { class: 'dl-page' }, [
          h('div', { class: 'dl-header' }, [
            h('div', {}, [
              h('h2', { class: 'dl-title' }, '下载中心'),
              h(
                'p',
                { class: 'dl-subtitle' },
                '通过 EchoMusic 的酷狗音源解析下载，文件按「歌手 - 歌名」自动命名。',
              ),
            ]),
          ]),

          h('div', { class: 'dl-folder' }, [
            h('div', { class: 'dl-folder-text' }, [
              h('span', { class: 'dl-folder-label' }, '保存目录'),
              h(
                'span',
                { class: 'dl-folder-path' },
                folder.available
                  ? folder.path || folder.name
                  : folder.id
                    ? '目录授权已失效，请重新选择'
                    : '尚未选择目录',
              ),
            ]),
            h('div', { class: 'dl-folder-actions' }, [
              actionButton(folder.id ? '更换目录' : '选择目录', () => chooseFolder(), 'primary'),
            ]),
          ]),

          h('div', { class: 'dl-toolbar' }, [
            h('div', { class: 'dl-toolbar-left' }, [
              h('span', { class: 'dl-toolbar-label' }, '优先音质'),
              h(
                'select',
                {
                  class: 'dl-select',
                  value: settings.quality,
                  onChange: (event) => {
                    settings.quality = event.target.value;
                    void ctx.storage.set('settings', { ...settings });
                    ctx.toast.info(`优先音质已设为 ${QUALITY_LABEL[settings.quality]}`);
                  },
                },
                Object.keys(QUALITY_CHAIN).map((value) =>
                  h('option', { value, selected: settings.quality === value }, QUALITY_LABEL[value]),
                ),
              ),
            ]),
            h('div', { class: 'dl-toolbar-right' }, [
              actionButton('下载当前歌曲', () => downloadCurrent(), 'primary'),
              actionButton('清理已完成', () => clearFinished()),
            ]),
          ]),

          h('div', { class: 'dl-section' }, [
            h('div', { class: 'dl-section-head' }, [
              h('h3', {}, '进行中的任务'),
              h('span', { class: 'dl-section-count' }, String(activeCount.value)),
            ]),
            tasks.filter((task) => !isFinalState(task.state)).length === 0
              ? h('div', { class: 'dl-empty' }, '暂无进行中的任务。在歌曲右键菜单或播放栏点击下载即可。')
              : h(
                  'div',
                  { class: 'dl-list' },
                  tasks.filter((task) => !isFinalState(task.state)).map(renderTask),
                ),
          ]),

          tasks.filter((task) => task.state === 'completed').length > 0
            ? h('div', { class: 'dl-section' }, [
                h('div', { class: 'dl-section-head' }, [h('h3', {}, '本次已完成')]),
                h('div', { class: 'dl-list' }, tasks.filter((task) => task.state === 'completed').map(renderTask)),
              ])
            : null,

          tasks.filter((task) => task.state === 'failed' || task.state === 'canceled').length > 0
            ? h('div', { class: 'dl-section' }, [
                h('div', { class: 'dl-section-head' }, [h('h3', {}, '失败 / 已取消')]),
                h(
                  'div',
                  { class: 'dl-list' },
                  tasks
                    .filter((task) => task.state === 'failed' || task.state === 'canceled')
                    .map(renderTask),
                ),
              ])
            : null,

          h('div', { class: 'dl-section' }, [
            h('div', { class: 'dl-section-head' }, [h('h3', {}, '下载记录')]),
            history.length === 0
              ? h('div', { class: 'dl-empty' }, '还没有下载记录。')
              : h('div', { class: 'dl-list' }, history.map(renderHistory)),
          ]),
        ]);
    },
  });

  /* ---------------------------- 设置组件 ---------------------------- */

  const SettingsPanel = defineComponent({
    name: 'KugouDownloadSettings',
    setup() {
      const draft = reactive({
        quality: settings.quality,
        nameTemplate: settings.nameTemplate,
        onConflict: settings.onConflict,
        notifyOnComplete: settings.notifyOnComplete,
      });

      const save = async () => {
        settings.quality = QUALITY_CHAIN[draft.quality] ? draft.quality : DEFAULT_SETTINGS.quality;
        settings.nameTemplate = String(draft.nameTemplate || '').trim() || DEFAULT_SETTINGS.nameTemplate;
        settings.onConflict = ['fail', 'rename', 'replace'].includes(draft.onConflict)
          ? draft.onConflict
          : DEFAULT_SETTINGS.onConflict;
        settings.notifyOnComplete = Boolean(draft.notifyOnComplete);
        await ctx.storage.set('settings', { ...settings });
        ctx.toast.success('下载设置已保存');
      };

      return () =>
        h('div', { class: 'dl-settings' }, [
          h('div', { class: 'dl-field' }, [
            h('label', {}, '优先音质'),
            h(
              'select',
              {
                class: 'dl-select',
                value: draft.quality,
                onChange: (event) => {
                  draft.quality = event.target.value;
                },
              },
              Object.keys(QUALITY_CHAIN).map((value) =>
                h('option', { value, selected: draft.quality === value }, QUALITY_LABEL[value]),
              ),
            ),
            h('span', { class: 'dl-hint' }, '无损不可用时自动降级到 320k / 128k。'),
          ]),

          h('div', { class: 'dl-field' }, [
            h('label', {}, '文件名模板'),
            h('input', {
              class: 'dl-input',
              value: draft.nameTemplate,
              onInput: (event) => {
                draft.nameTemplate = event.target.value;
              },
            }),
            h(
              'span',
              { class: 'dl-hint' },
              '占位符：{artist} {title} {album} {quality} {hash}；默认「{artist} - {title}」。',
            ),
          ]),

          h('div', { class: 'dl-field' }, [
            h('label', {}, '同名文件处理'),
            h(
              'select',
              {
                class: 'dl-select',
                value: draft.onConflict,
                onChange: (event) => {
                  draft.onConflict = event.target.value;
                },
              },
              [
                h('option', { value: 'rename', selected: draft.onConflict === 'rename' }, '自动重命名（推荐）'),
                h('option', { value: 'fail', selected: draft.onConflict === 'fail' }, '跳过并报错'),
                h('option', { value: 'replace', selected: draft.onConflict === 'replace' }, '覆盖旧文件'),
              ],
            ),
          ]),

          h('div', { class: 'dl-field dl-field--inline' }, [
            h('label', {}, '下载完成提示'),
            h('input', {
              type: 'checkbox',
              checked: draft.notifyOnComplete,
              onChange: (event) => {
                draft.notifyOnComplete = Boolean(event.target.checked);
              },
            }),
          ]),

          h('div', { class: 'dl-folder' }, [
            h('div', { class: 'dl-folder-text' }, [
              h('span', { class: 'dl-folder-label' }, '保存目录'),
              h(
                'span',
                { class: 'dl-folder-path' },
                folder.available ? folder.path || folder.name : folder.id ? '授权已失效' : '未选择',
              ),
            ]),
            actionButton(folder.id ? '更换' : '选择', () => chooseFolder()),
          ]),

          h('div', { class: 'dl-actions' }, [
            actionButton('保存设置', save, 'primary'),
          ]),
        ]);
    },
  });

  /* ---------------------------- 注册入口 ---------------------------- */

  ctx.ui.addPage({
    id: 'downloads',
    title: '下载中心',
    icon: 'tabler:download',
    component: DownloadPage,
    sidebar: { order: 20 },
  });

  ctx.ui.settings.define({
    title: '酷狗下载助手设置',
    component: SettingsPanel,
  });

  ctx.ui.addSongContextMenuItem({
    id: 'download-song',
    label: '下载到本地',
    order: 120,
    visible: (song) => Boolean(song && (song.hash || song.cloudFileId || song.audioUrl)),
    onSelect: async (song) => {
      await startDownload(song);
    },
  });

  ctx.ui.playerbar.register({
    id: 'download-current-song',
    title: '下载当前歌曲',
    icon: 'tabler:download',
    tooltip: '把当前播放的歌曲下载到本地',
    defaultPlacement: 'more',
    order: 400,
    badge: () => {
      const count = activeCount.value;
      return count > 0 ? String(count) : null;
    },
    badgeTitle: '进行中的下载',
    visible: () => Boolean(ctx.player?.currentTrack?.value),
    onClick: () => downloadCurrent(),
  });

  /* ---------------------------- 初始化 ---------------------------- */

  const bootstrap = async () => {
    await loadSettings();
    await loadFolder();
    const saved = await ctx.storage.get('history');
    if (Array.isArray(saved)) {
      for (const item of saved.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        history.push({ ...item });
      }
    }
  };

  void bootstrap();

  ctx.dispose(() => {
    for (const unsubscribe of disposers) {
      try {
        unsubscribe();
      } catch {
        /* ignore */
      }
    }
    disposers.clear();
    handles.clear();
  });
}

export function deactivate() {
  // 宿主会自动清理注册项与下载任务；这里无需额外动作。
}
