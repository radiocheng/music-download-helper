import { awaitOperation } from 'echo:plugin-sdk';

const PLUGIN_ID = 'musicnext-dl';
const SOURCE_PREFIX = PLUGIN_ID + ':';

const ACTIVE_STATES = ['queued', 'resolving', 'starting', 'connecting', 'downloading', 'paused', 'verifying', 'committing'];

const DONE_STATES = ['completed', 'canceled', 'interrupted'];
const VALID_QUALITIES = ['viperTape', 'viperAtmos', 'viperClear', 'hiRes', 'flac', 'higher', 'standard', 'automatic'];
const VALID_CONFLICTS = ['rename', 'skip', 'replace'];

const MAX_CONCURRENT = 1;

const QUEUE_LIMIT = 30;
const QUEUE_LIMIT_MESSAGE = '失败：队列歌曲同时下载数量超出限制';

const DEFAULT_SETTINGS = {
  quality: 'flac',
  template: '{artist} - {title}',
  onConflict: 'rename',
  notify: true,

  downloadLyrics: true,
  maxConcurrent: MAX_CONCURRENT,

  settingsRevision: 1
};

export const QUALITY_LABEL = {
  viperTape: '蝰蛇母带',
  viperAtmos: '蝰蛇全景声',
  viperClear: '蝰蛇超清',
  hiRes: 'Hi-Res',
  flac: '无损 FLAC',
  higher: '高品质 320K',
  standard: '标准 128K',
  automatic: '自动'
};

const QUALITY_TAG = {
  viperTape: '母带',
  viperAtmos: '全景声',
  viperClear: '超清',
  hiRes: 'HiRes',
  flac: 'FLAC',
  higher: '320K',
  standard: '128K',
  automatic: 'AUTO'
};

const AUDIO_EXTENSIONS = ['flac', 'mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'ape', 'alac', 'wma'];

export function two(value) {
  return value < 10 ? '0' + value : String(value);
}

export function lrcTime(ms) {
  const total = Math.max(0, Math.round(Number(ms) || 0));
  const millis = total % 1000;
  return '[' + two(Math.floor(total / 60000)) + ':' + two(Math.floor((total % 60000) / 1000)) +
    '.' + (millis < 100 ? (millis < 10 ? '00' : '0') : '') + millis + ']';
}

export function lrcFromDocument(document, meta) {
  const lines = document && Array.isArray(document.lines) ? document.lines : [];
  const offset = Number((document && document.offset_ms) || 0);
  const out = [];
  if (meta && meta.title) out.push('[ti:' + meta.title + ']');
  if (meta && meta.artist) out.push('[ar:' + meta.artist + ']');
  lines.forEach(function (line) {
    const text = String((line && line.text) || '').trim();
    if (!text) return;
    const stamp = lrcTime(Number((line && line.start_ms) || 0) + offset);
    out.push(stamp + text);
    const translation = String((line && line.translation) || '').trim();
    if (translation && translation !== text) out.push(stamp + translation);
  });
  return out.length > 2 ? out.join('\n') + '\n' : '';
}

export function errorText(error) {
  if (error && typeof error.message === 'string' && error.message.length) return error.message;
  if (error && typeof error.errorMessage === 'string' && error.errorMessage.length) return error.errorMessage;
  if (typeof error === 'string' && error.length) return error;
  return '未知错误';
}

export function qualityChain(preferred) {
  if (preferred === 'viperTape') return ['viperTape', 'flac', 'higher', 'standard'];
  if (preferred === 'viperAtmos') return ['viperAtmos', 'viperClear', 'flac', 'higher', 'standard'];
  if (preferred === 'viperClear') return ['viperClear', 'flac', 'higher', 'standard'];
  if (preferred === 'hiRes') return ['hiRes', 'flac', 'higher', 'standard'];
  if (preferred === 'flac') return ['flac', 'higher', 'standard'];
  if (preferred === 'higher') return ['higher', 'standard'];
  if (preferred === 'standard') return ['standard'];
  if (preferred === 'automatic') return ['automatic', 'higher', 'standard'];
  return ['flac', 'higher', 'standard'];
}

export function qualityFromPlayer(value) {
  const text = String(value || '').toLowerCase().replace(/[\s_-]/g, '');
  if (!text) return '';
  if (text === 'standard' || text === '128' || text === 'normal') return 'standard';
  if (text === 'higher' || text === '320' || text === 'hq') return 'higher';
  if (text === 'flac' || text === 'lossless' || text === 'sq') return 'flac';
  if (text === 'hires' || text === '192') return 'hiRes';
  if (text === 'vipertape' || text === 'tape' || text === 'master') return 'viperTape';
  if (text === 'viperclear' || text === 'clear' || text === 'super') return 'viperClear';
  if (text === 'viperatmos' || text === 'atmos') return 'viperAtmos';
  return '';
}

export function qualityRank(quality) {
  const order = ['standard', 'higher', 'flac', 'hiRes', 'viperClear', 'viperAtmos', 'viperTape'];
  const index = order.indexOf(String(quality || ''));
  return index < 0 ? -1 : index;
}

export function qualityFromContainer(requested, extension, fellBack) {
  const rank = qualityRank(requested || '');
  const ext = String(extension || '').toLowerCase().replace(/^\.+/, '');
  const lossy = ['mp3', 'ogg', 'm4a', 'aac', 'wma'].indexOf(ext) >= 0;
  let actual = requested || '';
  if (lossy && rank >= qualityRank('flac')) actual = 'higher';
  return {
    quality: actual,

    degraded: Boolean(fellBack) || actual !== (requested || '')
  };
}

export function qualityVariantHash(privileges, quality, originalHash) {
  const rows = Array.isArray(privileges) ? privileges : [];
  const origin = String(originalHash || '').toUpperCase();
  const row = rows.find(function (item) {
    return item && String(item.hash || '').toUpperCase() === origin;
  }) || rows[0];
  if (!row) return originalHash;
  const variants = [];
  if (row.primary) variants.push(row.primary);
  if (Array.isArray(row.variants)) variants.push.apply(variants, row.variants);
  const matches = variants.filter(function (variant) {
    if (!variant || !variant.hash) return false;
    const label = String(variant.quality || '').toLowerCase();
    const level = Number(variant.level || 0);
    if (quality === 'flac') return level === 5 || /^(flac|lossless|无损|sq)$/.test(label);
    if (quality === 'higher') return level === 4 || /^(higher|320|hq)$/.test(label);
    if (quality === 'standard') return (level > 0 && level <= 2) || /standard|128|normal/.test(label);
    if (quality === 'hiRes') return level === 6 || /hi-?res|192/.test(label);
    if (quality === 'viperTape') return /viper.*(tape|master)|tape|master|母带/.test(label);
    if (quality === 'viperClear') return /viper.*(clear|super)|超清|clear/.test(label);
    if (quality === 'viperAtmos') return /atmos|全景/.test(label);
    return false;
  });
  return matches.length ? String(matches[0].hash) : originalHash;
}

export function sourceUrls(source) {
  const result = [];
  const append = function (values) {
    if (!Array.isArray(values)) return;
    values.forEach(function (url) {
      if (typeof url === 'string' && /^https?:\/\//i.test(url) && result.indexOf(url) < 0) result.push(url);
    });
  };
  if (source && typeof source.url === 'string') append([source.url]);
  append(source && source.urls);
  append(source && source.backup_urls);
  return result;
}

export function extensionOf(source, url) {
  let extension = String((source && source.extension) || '').toLowerCase().replace(/^\./, '');
  if (!extension) {
    const value = String(url || (source && source.file_name) || '');
    const match = value.split('?')[0].split('#')[0].match(/\.([a-z0-9]{2,5})$/i);
    extension = match ? match[1].toLowerCase() : '';
  }
  if (AUDIO_EXTENSIONS.indexOf(extension) < 0) return '';
  return extension;
}

const WINDOWS_RESERVED = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

export function sanitizeFileName(value, maxLength) {
  const limit = Math.max(8, Number(maxLength) || 120);
  let result = String(value === undefined || value === null ? '' : value)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  if (!result) result = '未知歌曲';
  result = Array.from(result).slice(0, limit).join('').replace(/[. ]+$/g, '');
  if (!result) result = '未知歌曲';
  if (WINDOWS_RESERVED.test(result)) result = '_' + result;
  return result;
}

export function fillTemplate(template, track, quality) {
  const values = {
    artist: (track && track.artist) || '未知歌手',
    title: (track && track.title) || '未知歌曲',
    album: (track && track.album) || '',
    quality: QUALITY_TAG[quality] || String(quality || ''),
    songId: (track && track.songId) || ''
  };

  const pattern = String(template || '').trim() || DEFAULT_SETTINGS.template;
  return pattern.replace(/\{(\w+)\}/g, function (all, key) {
    return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : all;
  });
}

export function buildFileName(track, quality, template) {
  const raw = fillTemplate(template, track, quality);
  const cleaned = raw.replace(/\s+/g, ' ').trim();

  const fallback = fillTemplate(DEFAULT_SETTINGS.template, track, quality).replace(/\s+/g, ' ').trim();
  return sanitizeFileName(cleaned || fallback || DEFAULT_SETTINGS.template, 150);
}

export function normalizeTrack(raw) {
  const track = raw && typeof raw === 'object' ? raw : {};
  const data = track.data && typeof track.data === 'object' ? track.data : {};
  const pick = function () {
    for (let i = 0; i < arguments.length; i += 1) {
      const value = arguments[i];
      if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
    return '';
  };
  let artist = pick(track.artist, data.artist, data.singername, data.author);
  if (!artist) {
    const artists = pick(track.artists, data.artists, data.singers);
    if (Array.isArray(artists)) {
      artist = artists.map(function (item) {
        return typeof item === 'string' ? item : item && item.name ? item.name : '';
      }).filter(Boolean).join('、');
    }
  }
  return {
    hash: String(pick(track.hash, data.hash, data.FileHash, data.file_hash)).trim().toUpperCase(),
    songId: String(pick(track.songId, data.songId, data.song_id, data.audio_id)),
    albumId: String(pick(track.albumId, data.albumId, data.album_id, data.album_audio_id)),
    title: String(pick(track.title, data.title, data.songname, data.filename, data.name, '未知歌曲')),
    artist: String(pick(artist, '未知歌手')),
    album: String(pick(track.album, data.album, data.album_title, data.album_name)),
    durationMs: Number(pick(track.durationMs, data.durationMs, data.duration_ms, 0)) || 0,
    cover: String(pick(track.cover, data.cover, data.cover_url, data.img))
  };
}

export function activate(ctx) {
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let directoryRef = null;
  let directoryId = '';
  let directoryLabel = '';
  let directoryPromise = null;
  let snapshots = {};
  let jobs = {};
  let watched = {};
  let completionActive = {};
  let jobSources = {};
  let localTasks = [];
  let queue = [];
  let queueKeys = {};
  let trackMetadata = {};
  let reservedNames = {};
  let existingNames = {};
  let qualityNotes = {};

  let lyricTasks = {};
  let queuePrompt = null;
  let sequence = 0;
  let disposed = false;

  let sidebarTitle = '';

  let mediaLeases = {};
  let resolverLease = null;
  let resolverError = '';

  let lyricResolverLease = null;
  let lyricCache = {};

  let lastPlayedId = '';

  let droppedFiles = {};

  const SOURCE_KIND = 'downloaded';

  const live = function () { return !disposed && ctx.active; };

  function publish() {
    if (!live()) return;
    const tasks = [];
    Object.keys(snapshots).forEach(function (id) {
      const snapshot = snapshots[id];
      if (!snapshot || String(snapshot.sourceKey || '').indexOf(SOURCE_PREFIX) !== 0) return;

      const note = qualityNotes[snapshot.id] || null;
      const requested = note ? note.requested : qualityToken(String(snapshot.sourceKey || '').split(':')[2]);
      const resolvedQuality = note && note.resolved ? note.resolved : '';
      tasks.push({
        id: snapshot.id,
        title: snapshot.name || '下载歌曲',
        state: snapshot.state || 'queued',
        receivedBytes: Number(snapshot.receivedBytes || 0),
        totalBytes: Number(snapshot.totalBytes || 0),
        bytesPerSecond: Number(snapshot.bytesPerSecond || 0),
        remainingSeconds: Number(snapshot.remainingSeconds || 0),
        errorMessage: snapshot.errorCode === 'AlreadyExists'
          ? '保存时会撞上同名路径（宿主 rename 分支的已知问题），点「重试」即可重新保存'
          : (snapshot.errorMessage || ''),
        stageText: snapshot.state === 'completed' && snapshot.result && snapshot.result.file
          ? String(snapshot.result.file.path || '') : '',

        fileSize: Number((snapshot.result && snapshot.result.bytes) || snapshot.totalBytes || 0),
        qualityLabel: QUALITY_LABEL[resolvedQuality || requested] || '',

        qualityKey: resolvedQuality || requested || '',
        requestedLabel: QUALITY_LABEL[requested] || '',
        requestedKey: requested || '',
        degraded: Boolean(note && note.degraded),
        canPause: Boolean(snapshot.canPause),
        canResume: Boolean(snapshot.canResume),
        canRetry: Boolean(snapshot.canRetry),
        native: true,
        hasFile: Boolean(snapshot.state === 'completed' && snapshot.result && snapshot.result.file),

        hasLyric: Boolean(lyricTasks[snapshot.id]),

        cover: String((trackFromSourceKey(snapshot.sourceKey) || {}).cover || ''),

        createdAt: Number(snapshot.createdAt || snapshot.updatedAt || 0),
        updatedAt: Number(snapshot.createdAt || snapshot.updatedAt || 0)
      });
    });
    localTasks.forEach(function (task) {
      tasks.push({
        id: task.id,
        title: task.title,
        state: task.state,
        receivedBytes: 0,
        totalBytes: 0,
        bytesPerSecond: 0,
        remainingSeconds: 0,
        errorMessage: task.errorMessage || '',
        stageText: task.stageText || '',
        fileSize: 0,
        qualityLabel: task.qualityLabel || QUALITY_LABEL[task.resolvedQuality || task.quality] || '',
        qualityKey: task.resolvedQuality || task.quality || '',
        requestedLabel: QUALITY_LABEL[task.quality] || '',
        requestedKey: task.quality || '',
        degraded: Boolean(task.degraded),
        canPause: task.state === 'queued' || task.state === 'resolving',
        canResume: task.state === 'paused',
        canRetry: task.state === 'failed',
        native: false,
        hasFile: false,

        cover: String((task.track && task.track.cover) || ''),
        createdAt: Number(task.createdAt || task.updatedAt || 0),
        updatedAt: Number(task.updatedAt || task.createdAt || 0)
      });
    });

    tasks.sort(function (a, b) {
      const pausedA = a.state === 'paused' ? 0 : 1;
      const pausedB = b.state === 'paused' ? 0 : 1;
      if (pausedA !== pausedB) return pausedA - pausedB;
      const createdA = Number(a.createdAt || 0);
      const createdB = Number(b.createdAt || 0);
      if (createdA !== createdB) return createdB - createdA;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
    let activeCount = 0;
    let completedCount = 0;
    let doneCount = 0;
    let speed = 0;
    tasks.forEach(function (task) {
      if (DONE_STATES.indexOf(task.state) >= 0) {
        doneCount += 1;
        if (task.state === 'completed') completedCount += 1;
      } else {
        activeCount += 1;
      }
      if (task.state === 'downloading') speed += Number(task.bytesPerSecond || 0);
    });
    syncSidebarTitle(activeCount);
    ctx.ui.setState({
      tasks: tasks.slice(0, 400),
      hiddenCount: Math.max(0, tasks.length - 400),
      quality: settings.quality,
      template: settings.template,
      onConflict: settings.onConflict,
      notify: settings.notify,
      downloadLyrics: settings.downloadLyrics !== false,
      maxConcurrent: MAX_CONCURRENT,
      queuePrompt: queuePrompt
        ? {
          total: queuePrompt.total,
          titles: queuePrompt.titles,
          queueTitle: queuePrompt.queueTitle,
          blocked: Boolean(queuePrompt.blocked),
          limit: QUEUE_LIMIT
        }
        : null,
      directoryReady: Boolean(directoryRef),
      directoryLabel: directoryLabel || '',
      directoryPath: directoryLabel || '',

      canPlayFile: canPlayLocalFile(),
      activeCount: activeCount,
      completedCount: completedCount,
      doneCount: doneCount,
      taskCount: tasks.length,
      totalSpeed: speed
    });
  }

  function saveQualityNotes() {
    const ids = Object.keys(qualityNotes);
    if (ids.length > 200) {
      ids.slice(0, ids.length - 200).forEach(function (id) { delete qualityNotes[id]; });
    }
    awaitOperation(ctx.io.writeValue('qualityNotes', qualityNotes)).catch(function () {});
  }

  function markLyricSaved(id) {
    if (!id) return;
    if (lyricTasks[id]) return;
    lyricTasks[id] = 1;
    const ids = Object.keys(lyricTasks);
    if (ids.length > 200) {
      ids.slice(0, ids.length - 200).forEach(function (key) { delete lyricTasks[key]; });
    }
    awaitOperation(ctx.io.writeValue('lyricTasks', lyricTasks)).catch(function () {});

    publish();
  }

  function persistSettings() {
    return awaitOperation(ctx.io.writeValue('settings', settings)).then(function () {
      publish();
      return settings;
    });
  }

  function normalizePath(value) {
    let text = String(value || '').trim();
    if (!text) return '';
    text = text.replace(/\//g, '\\');
    while (text.length > 3 && text.charAt(text.length - 1) === '\\') text = text.slice(0, -1);
    return text.toLowerCase();
  }

  const DIRECTORY_LOCKED_TEXT = '有歌曲下载进行中，无法修改下载目录，请等待下载完成或清空全部';

  function directoryLockedResult() {
    if (activeTaskCount() <= 0) return null;
    if (ctx.active) ctx.toast.warning(DIRECTORY_LOCKED_TEXT);
    return { changed: false, locked: true, message: DIRECTORY_LOCKED_TEXT, directoryLabel: directoryLabel };
  }

  function applyDirectoryPath(args) {
    const locked = directoryLockedResult();
    if (locked) return Promise.resolve(locked);
    const wanted = normalizePath(args && args.path);
    if (!wanted) return { changed: false, directoryLabel: directoryLabel };
    if (wanted === normalizePath(directoryLabel)) return { changed: false, directoryLabel: directoryLabel };
    return awaitOperation(ctx.files.listGrants()).then(function (grants) {
      const list = Array.isArray(grants) ? grants : [];
      const hit = list.find(function (item) {
        return item && item.available && !item.revoked && item.kind === 'directory' &&
          item.access === 'read-write' && normalizePath(item.displayPath || item.name) === wanted;
      });
      if (!hit) {
        if (ctx.active) ctx.toast.warning('这个路径没有授权过：点「更换目录」选一次，之后就能直接填');
        return { changed: false, directoryLabel: directoryLabel };
      }
      directoryRef = hit.file;
      directoryId = hit.id;
      directoryLabel = hit.displayPath || hit.name || directoryLabel;
      return Promise.all([
        awaitOperation(ctx.io.writeValue('directoryId', directoryId)),
        awaitOperation(ctx.io.writeValue('directoryLabel', directoryLabel))
      ]).then(function () {
        publish();
        if (ctx.active) ctx.toast.success('下载目录已切到 ' + directoryLabel);
        return { changed: true, directoryLabel: directoryLabel };
      });
    });
  }

  function chooseDirectory() {
    return awaitOperation(ctx.files.requestDirectory({
      purpose: '选择下载歌曲的保存位置',
      access: 'read-write',
      persist: true
    })).then(function (selection) {
      if (!selection || selection.canceled || !selection.directory) {
        return { canceled: true, directoryLabel: directoryLabel };
      }
      const grant = selection.directory;
      directoryRef = grant.file;
      directoryId = grant.id;
      directoryLabel = grant.displayPath || grant.name || '已授权目录';
      return Promise.all([
        awaitOperation(ctx.io.writeValue('directoryId', directoryId)),
        awaitOperation(ctx.io.writeValue('directoryLabel', directoryLabel))
      ]).then(function () {
        publish();
        return { canceled: false, directoryLabel: directoryLabel };
      });
    });
  }

  function ensureDirectory() {
    if (directoryRef) return Promise.resolve(directoryRef);
    if (directoryPromise) return directoryPromise;
    directoryPromise = chooseDirectory().then(function (result) {
      if (result.canceled || !directoryRef) throw new Error('未选择下载保存目录');
      return directoryRef;
    });
    return directoryPromise.then(function (value) {
      directoryPromise = null;
      return value;
    }, function (error) {
      directoryPromise = null;
      throw error;
    });
  }

  function pathKey(file) {

    return file.grantId + ':' + file.revision + ':' + String(file.path || '').toLowerCase();
  }

  function stemKey(file) {

    return file.grantId + ':' + file.revision + ':' +
      String(file.path || '').replace(/\.[^.\/]+$/, '').toLowerCase();
  }

  function relativeFile(directory, path) {
    return { grantId: directory.grantId, revision: directory.revision, path: path };
  }

  function refreshExistingFiles() {
    const ref = directoryRef;
    if (!ref) return Promise.resolve();
    return awaitOperation(ctx.files.listFiles(ref, { kind: 'audio', depth: 4, limit: 5000, hidden: true }))
      .then(function (result) {
        const entries = result && Array.isArray(result.entries) ? result.entries : [];
        entries.forEach(function (entry) {
          if (!entry.directory && entry.file) existingNames[pathKey(entry.file)] = true;
        });
      }, function () {

      });
  }

  function exists(file) {
    return awaitOperation(ctx.files.stat(file)).then(function () { return true; }, function (error) {
      if (error && error.code === 'NotFound') return false;
      throw error;
    });
  }

  function reserveTarget(directory, stem, ext, allowSkip) {
    function candidate(index) {
      if (index >= 999) return Promise.reject(new Error('同名文件过多，请更换保存目录或命名模板'));
      const suffix = index ? ' (' + index + ')' : '';
      const file = relativeFile(directory, stem + suffix + '.' + ext);
      const key = pathKey(file);
      if (existingNames[key]) {
        if (index === 0 && allowSkip) return Promise.resolve(null);
        return candidate(index + 1);
      }
      if (reservedNames[key]) return candidate(index + 1);
      reservedNames[key] = true;
      return exists(file).then(function (found) {
        if (!found) return file;
        delete reservedNames[key];
        existingNames[key] = true;
        if (index === 0 && allowSkip) return Promise.resolve(null);
        return candidate(index + 1);
      }, function (error) {
        delete reservedNames[key];
        throw error;
      });
    }
    return candidate(0);
  }

  function updateSnapshot(snapshot) {
    if (!snapshot || !snapshot.id) return;
    snapshots[snapshot.id] = snapshot;
    if (snapshot.state === 'completed' && snapshot.result && snapshot.result.file) {
      existingNames[pathKey(snapshot.result.file)] = true;
    }
    publish();
    pumpQueue();
  }

  function watchJob(job) {
    if (!job || !job.id) return;
    jobs[job.id] = job;
    updateSnapshot(job.snapshot);
    if (!watched[job.id]) {
      watched[job.id] = true;
      job.changed.connect(function () {
        if (disposed || !ctx.active || !job.active) return;
        updateSnapshot(job.snapshot);
      });
    }
  }

  function trackFromSourceKey(sourceKey) {
    const value = String(sourceKey || '');
    if (value.indexOf(SOURCE_PREFIX) !== 0) return null;
    const hash = value.slice(SOURCE_PREFIX.length).split(':')[0];
    if (!hash) return null;
    return trackMetadata[hash] || { hash: hash };
  }

  function startNative(options) {
    return awaitOperation(ctx.downloads.start(options)).catch(function (error) {
      if (!error || error.code !== 'QuotaExceeded') throw error;

      return awaitOperation(ctx.downloads.list(0, 64)).then(function (rows) {
        const list = Array.isArray(rows) ? rows : [];
        if (list.length < 64) throw error;
        const old = list.slice().reverse().find(function (row) {
          return row && row.state === 'completed' && !completionActive[row.id] &&
            String(row.sourceKey || '').indexOf(SOURCE_PREFIX) === 0;
        });
        if (!old) throw new Error('下载记录已满，请先清理历史记录');
        return removeTask({ id: old.id, deleteFile: false });
      }).then(function () {
        return awaitOperation(ctx.downloads.start(options));
      });
    });
  }

  function qualityToken(value) {
    const text = String(value || '');
    if (VALID_QUALITIES.indexOf(text) >= 0) return text;
    return qualityFromPlayer(text);
  }

  function noteFor(snapshot) {
    const id = snapshot && snapshot.id;
    if (!id) return null;
    if (qualityNotes[id]) return qualityNotes[id];
    const parts = String(snapshot.sourceKey || '').split(':');
    const requested = qualityToken(parts[2]);
    const path = String((snapshot.target && snapshot.target.path) || '');
    const dot = path.lastIndexOf('.');
    const note = {
      requested: requested,
      extension: dot >= 0 ? path.slice(dot + 1).toLowerCase() : '',
      resolved: requested,
      degraded: false
    };
    qualityNotes[id] = note;
    return note;
  }

  function waitForJob(job, track, source, urlIndex) {
    const urls = source && Array.isArray(source.urls) ? source.urls : [];
    const headers = (source && source.headers) || {};
    return awaitOperation(job.wait()).then(function (result) {

      noteFor(job.snapshot);
      updateSnapshot(job.snapshot);
      publish();

      if (result && result.file) saveLyricsSidecar(track, result.file, job.id).catch(function () {});
      if (result && result.file && ctx.active) {
        const title = (track && track.title) || job.snapshot.name || '歌曲';
        const note = qualityNotes[job.id];
        if (note && note.degraded) {
          ctx.toast.info('已降档：「' + title + '」请求' +
            (QUALITY_LABEL[note.requested] || note.requested) + '，实际为' +
            (QUALITY_LABEL[note.resolved] || note.resolved));
        } else if (settings.notify) {
          ctx.toast.success('已下载：' + title);
        }
      }
      return result;
    }, function (error) {
      updateSnapshot(job.snapshot);
      const snapshot = job.snapshot || {};
      if (snapshot.state === 'canceled' || snapshot.state === 'paused') return null;
      const retriable = snapshot.state === 'failed' && snapshot.canRetry &&
        snapshot.errorCode !== 'AlreadyExists' && snapshot.errorCode !== 'SizeMismatch';
      if (retriable && urlIndex + 1 < urls.length) {
        return exists(snapshot.target).then(function (found) {
          if (found) throw new Error('保存目录中已有同名文件');
          return awaitOperation(job.retry({ url: urls[urlIndex + 1], headers: headers }));
        }).then(function () {
          return waitForJob(job, track, source, urlIndex + 1);
        }, function (retryError) {
          if (ctx.active) ctx.toast.warning((snapshot.name || '下载任务') + '：备用音源重试失败：' + errorText(retryError));
          return null;
        });
      }
      if (ctx.active) ctx.toast.warning((snapshot.name || '下载任务') + '：' + errorText(error));
      return null;
    });
  }

  function watchCompletion(job, track, source) {
    if (!job || !job.id || completionActive[job.id]) return;
    completionActive[job.id] = true;
    waitForJob(job, track, source || jobSources[job.id] || { urls: [], headers: {} }, 0).then(function () {
      completionActive[job.id] = false;
    }, function () {
      completionActive[job.id] = false;
    });
  }

  function resolveIdentifiers(track) {
    if (track.songId && track.albumId) return Promise.resolve(track);
    return awaitOperation(ctx.kugou.request('cloudMatch', { hash: track.hash })).then(function (result) {
      const matches = result && Array.isArray(result.matches) ? result.matches : [];
      const matched = matches.find(function (item) {
        return item && item.audio_info && String(item.audio_info.hash || '').toUpperCase() === track.hash;
      });
      if (!matched) return track;
      return Object.assign({}, track, {
        songId: track.songId || matched.audio_id || '',
        albumId: track.albumId || matched.album_audio_id || ''
      });
    }, function () {
      return track;
    });
  }

  function resolveSource(track, preferredQuality, item) {
    const qualities = qualityChain(preferredQuality || settings.quality);
    const resource = { hash: track.hash };
    if (track.albumId) resource.albumId = track.albumId;
    const stage = function (text) {
      if (!item) return;
      item.stageText = text;
      item.updatedAt = Date.now();
      publish();
    };
    stage('查询音质权限…');
    return awaitOperation(ctx.kugou.request('songPrivileges', { resources: [resource] }))
      .catch(function () { return []; })
      .then(function (privileges) {
        let reason = '酷狗未返回可用音源，请检查登录状态或歌曲版权';
        function attempt(index) {
          if (index >= qualities.length) return Promise.reject(new Error(reason));
          if (item && (item.cancelled || item.paused || disposed)) return Promise.reject(new Error('任务已停止'));
          const quality = qualities[index];
          const hash = qualityVariantHash(privileges, quality, track.hash);
          stage((index ? '回退音质：' : '解析音源：') + (QUALITY_TAG[quality] || quality));
          return awaitOperation(ctx.kugou.request('playbackSource', {
            hash: hash,
            albumId: track.albumId || '0',
            songId: track.songId || '0',
            quality: quality,
            originPage: 'plugin-download'
          })).then(function (source) {
            const urls = sourceUrls(source);
            if (!urls.length) return attempt(index + 1);
            const ext = extensionOf(source, urls[0]);
            if (!ext) {
              reason = '未识别音频格式，请换一个音质再试';
              return attempt(index + 1);
            }

            const verdict = qualityFromContainer(quality, ext, index > 0);
            return {
              urls: urls,
              url: urls[0],
              headers: {},
              extension: ext,
              quality: quality,

              degraded: verdict.degraded,
              actual: verdict.quality || quality
            };
          }, function (error) {
            reason = errorText(error);
            return attempt(index + 1);
          });
        }
        return attempt(0);
      });
  }

  function startDownload(item, directory, resolved) {

    const requested = relativeFile(directory, item.stem + '.' + resolved.extension);
    const picking = settings.onConflict === 'replace'
      ? Promise.resolve(requested)
      : reserveTarget(directory, item.stem, resolved.extension, settings.onConflict === 'skip');
    return picking.then(function (target) {
      if (!target) {
        localTasks = localTasks.filter(function (task) { return task !== item; });
        delete queueKeys[item.key];
        if (ctx.active) ctx.toast.info('已跳过同名歌曲：' + item.track.title);
        publish();
        return null;
      }
      const key = pathKey(target);
      if (item.cancelled || item.paused || disposed) {
        delete reservedNames[key];
        throw new Error('任务已停止');
      }
      item.state = 'starting';
      item.stageText = '创建下载任务…';

      item.resolvedQuality = resolved.actual || resolved.quality || item.quality;
      item.degraded = Boolean(resolved.degraded);
      item.qualityLabel = QUALITY_LABEL[item.resolvedQuality] || '';
      item.updatedAt = Date.now();
      publish();
      const options = {
        url: resolved.url,
        target: target,
        name: item.title.slice(0, 500),
        sourceKey: item.sourceKey,
        idempotencyKey: SOURCE_PREFIX + item.id,
        conflict: 'replace',
        resume: true,
        headers: resolved.headers,
        connectTimeoutMs: 12000,
        idleTimeoutMs: 30000
      };
      return startNative(options).then(function (job) {
        delete reservedNames[key];
        delete queueKeys[item.key];
        qualityNotes[job.id] = {
          requested: item.quality,
          extension: resolved.extension || '',

          resolved: resolved.actual || resolved.quality || item.quality,
          degraded: Boolean(resolved.degraded)
        };
        item.qualityLabel = QUALITY_LABEL[item.resolvedQuality || item.quality] || '';

        saveQualityNotes();
        localTasks = localTasks.filter(function (task) { return task !== item; });
        if (item.cancelled || disposed) return awaitOperation(job.cancel());
        jobSources[job.id] = resolved;
        watchJob(job);
        watchCompletion(job, item.track, resolved);
        return job;
      }, function (error) {
        delete reservedNames[key];
        throw error;
      });
    });
  }

  function processItem(item) {
    item.state = 'resolving';
    item.stageText = '准备下载…';
    item.updatedAt = Date.now();
    publish();
    return Promise.resolve(item.directory).then(function (directory) {
      if (item.cancelled || item.paused) throw new Error(item.cancelled ? '任务已取消' : '任务已暂停');
      return resolveIdentifiers(item.track).then(function (identified) {
        if (item.cancelled || item.paused) throw new Error(item.cancelled ? '任务已取消' : '任务已暂停');
        item.track = identified;
        trackMetadata[identified.hash] = identified;
        return resolveSource(identified, item.quality, item).then(function (resolved) {
          if (item.cancelled || item.paused) throw new Error(item.cancelled ? '任务已取消' : '任务已暂停');
          return startDownload(item, directory, resolved);
        });
      });
    }).then(function () {
      return true;
    }, function (error) {
      item.state = item.cancelled ? 'canceled' : item.paused ? 'paused' : 'failed';
      item.stageText = '';
      item.errorMessage = item.cancelled || item.paused ? '' : errorText(error);
      item.updatedAt = Date.now();
      if (!item.cancelled && !item.paused) delete queueKeys[item.key];
      publish();
      if (live() && !item.cancelled && !item.paused) {
        ctx.toast.warning(item.track.title + '：' + item.errorMessage);
      }
      return false;
    });
  }

  function pumpQueue() {
    if (!live()) return;
    const limit = MAX_CONCURRENT;
    let running = 0;
    Object.keys(snapshots).forEach(function (id) {
      const snapshot = snapshots[id];
      if (snapshot && snapshot.state !== 'paused' && ACTIVE_STATES.indexOf(snapshot.state) >= 0) {
        running += 1;
      }
    });

    localTasks.forEach(function (task) {
      if (task.state === 'resolving' || task.state === 'starting') running += 1;
    });
    let started = 0;
    while (queue.length && running + started < limit) {
      const item = queue.shift();
      started += 1;
      processItem(item);
    }
  }

  function addTracks(input, forcedQuality) {
    const tracks = Array.isArray(input) ? input : [input];
    let added = 0;
    let skipped = 0;
    const directory = directoryRef;
    if (!directory) return { added: 0, skipped: tracks.length };
    tracks.forEach(function (raw) {
      const track = normalizeTrack(raw);
      if (!track.hash) { skipped += 1; return; }
      const quality = qualityToken(forcedQuality) || settings.quality;
      const sourceKey = SOURCE_PREFIX + track.hash + ':' + quality;
      const stem = buildFileName(track, quality, settings.template);
      const key = sourceKey + ':' + directory.grantId + ':' + stem;
      const inFlight = Object.keys(snapshots).some(function (id) {
        const snapshot = snapshots[id];
        return snapshot && snapshot.sourceKey === sourceKey && snapshot.target &&
          snapshot.target.grantId === directory.grantId &&
          (ACTIVE_STATES.indexOf(snapshot.state) >= 0 || snapshot.canResume) &&
          stemKey(snapshot.target) === stemKey(relativeFile(directory, stem + '.audio'));
      });
      if (queueKeys[key] || inFlight) { skipped += 1; return; }
      sequence += 1;
      const item = {
        id: 'local-' + Date.now() + '-' + sequence,
        title: track.artist + ' - ' + track.title,
        state: 'queued',
        stageText: '排队中…',
        errorMessage: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        track: track,
        quality: quality,
        sourceKey: sourceKey,
        key: key,
        directory: directory,
        stem: stem,
        cancelled: false,
        paused: false
      };
      trackMetadata[track.hash] = track;
      queueKeys[key] = true;
      queue.push(item);
      localTasks.push(item);
      added += 1;
    });
    if (added) {
      publish();
      pumpQueue();
      if (ctx.active) ctx.toast.success('已加入 ' + added + ' 首' + (skipped ? '，跳过 ' + skipped + ' 首' : ''));
      persistMetadata();
    } else if (skipped && ctx.active) {
      ctx.toast.info('没有新增任务：歌曲已在队列中或缺少音源信息');
    }
    return { added: added, skipped: skipped };
  }

  function persistMetadata() {
    const keys = Object.keys(trackMetadata);
    if (keys.length > 256) {
      const trimmed = {};
      keys.slice(keys.length - 256).forEach(function (key) { trimmed[key] = trackMetadata[key]; });
      trackMetadata = trimmed;
    }
    awaitOperation(ctx.io.writeValue('trackMetadata', trackMetadata)).catch(function () {});
  }

  function enqueueTracks(tracks, quality) {

    if (Array.isArray(tracks) && tracks.length > QUEUE_LIMIT) {
      if (ctx.active) ctx.toast.danger(QUEUE_LIMIT_MESSAGE);
      return Promise.resolve({ added: 0, skipped: tracks.length, blocked: true });
    }
    return ensureDirectory().then(function () {
      return refreshExistingFiles();
    }).then(function () {
      return addTracks(tracks, quality);
    }, function (error) {
      if (ctx.active) ctx.toast.warning(errorText(error));
      return { added: 0, skipped: 1 };
    });
  }

  function findJob(id) {
    if (jobs[id]) return Promise.resolve(jobs[id]);
    return awaitOperation(ctx.downloads.attach(id)).then(function (job) {
      watchJob(job);
      return job;
    });
  }

  function taskAction(args) {
    const id = String((args && args.id) || '');
    const action = String((args && args.action) || '');
    if (!id || ['pause', 'resume', 'retry', 'cancel'].indexOf(action) < 0) {
      return Promise.reject(new Error('无效的下载任务操作'));
    }
    if (id.indexOf('local-') === 0) {
      const local = localTasks.find(function (task) { return task.id === id; });
      if (!local) return Promise.resolve({ removed: true });
      if (action === 'cancel') {
        local.cancelled = true;
        delete queueKeys[local.key];
        queue = queue.filter(function (task) { return task !== local; });
        localTasks = localTasks.filter(function (task) { return task !== local; });
        publish();
        return Promise.resolve({ canceled: true });
      }
      if (action === 'pause' && (local.state === 'queued' || local.state === 'resolving')) {
        local.paused = true;
        local.state = 'paused';
        local.stageText = '';
        local.updatedAt = Date.now();
        queue = queue.filter(function (task) { return task !== local; });
        publish();
        return Promise.resolve({ paused: true });
      }
      if ((action === 'retry' && local.state === 'failed') || (action === 'resume' && local.state === 'paused')) {
        local.cancelled = false;
        local.paused = false;
        local.state = 'queued';
        local.errorMessage = '';
        local.stageText = '重新排队…';
        local.updatedAt = Date.now();
        queueKeys[local.key] = true;
        if (!queue.some(function (task) { return task === local; })) queue.push(local);
        publish();
        pumpQueue();
        return Promise.resolve({ queued: true });
      }
      return Promise.reject(new Error('该任务当前不能执行此操作'));
    }
    return findJob(id).then(function (job) {
      const snapshot = job.snapshot || {};
      if (action === 'retry') {

        const track = trackFromSourceKey(snapshot.sourceKey);
        if (!track) return Promise.reject(new Error('请从歌曲菜单重新下载'));
        if (!track.title) {
          const parts = String(snapshot.name || '').split(' - ');
          track.artist = parts.length > 1 ? parts.shift() : '';
          track.title = parts.join(' - ');
        }
        const quality = String(snapshot.sourceKey || '').split(':')[2];
        const result = addTracks([track], VALID_QUALITIES.indexOf(quality) >= 0 ? quality : settings.quality);
        if (!result.added) throw new Error('歌曲已在队列中');
        return removeTask({ id: id, deleteFile: false });
      }
      if (action === 'resume') {
        return exists(snapshot.target).then(function (found) {
          if (found) throw new Error('保存位置已被占用，请重新添加歌曲');
          return awaitOperation(job.resume());
        }).then(function (value) {
          updateSnapshot(value || job.snapshot);

          watchJob(job);
          if (!completionActive[job.id]) {
            watchCompletion(job, trackFromSourceKey(snapshot.sourceKey), jobSources[job.id] ||
              { urls: [], headers: {} });
          }
          publish();
          return value || job.snapshot;
        });
      }
      const operation = action === 'pause' ? job.pause() : job.cancel();
      return awaitOperation(operation).then(function (value) {
        updateSnapshot(value || job.snapshot);
        return value || job.snapshot;
      });
    });
  }

  function canPlayLocalFile() {
    return Boolean(ctx.files && typeof ctx.files.openMedia === 'function' &&
      ctx.player && ctx.player.audioSource &&
      typeof ctx.player.audioSource.registerResolver === 'function' &&
      ctx.playlist && typeof ctx.playlist.replace === 'function');
  }

  function isOwnLocalSource(track) {
    const target = track || {};
    const data = target.data && typeof target.data === 'object' ? target.data : null;
    if (data && data.kdhTaskId) return true;
    const value = String(target.sourceId || '');
    if (!value) return false;
    if (value === SOURCE_KIND || value === 'local') return true;
    return value.slice(-(SOURCE_KIND.length + 1)) === '/' + SOURCE_KIND ||
      value.slice(-6) === '/local';
  }

  function taskIdCandidates(track) {
    const target = track || {};
    const data = target.data && typeof target.data === 'object' ? target.data : {};
    const list = [];
    function push(value) {
      const text = String(value || '');
      if (text && list.indexOf(text) < 0) list.push(text);
    }
    push(data.kdhTaskId);
    push(target.id);
    const raw = String(target.id || '');
    ['/', ':', '|'].forEach(function (separator) {
      const index = raw.lastIndexOf(separator);
      if (index >= 0) push(raw.slice(index + 1));
    });
    return list;
  }

  function leaseHit(ids) {
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      const entry = mediaLeases[id];
      const live = entry ? leaseUrl(entry.lease) : '';
      if (live) {
        entry.url = live;
        return { id: id, url: live };
      }
    }
    return null;
  }

  function fileHit(ids) {
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      const snapshot = snapshots[id];
      const file = snapshot && snapshot.result && snapshot.result.file;
      if (file) return { id: id, file: file };
      if (droppedFiles[id]) return { id: id, file: droppedFiles[id] };
    }

    const keys = Object.keys(snapshots);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const matched = ids.some(function (id) {
        return id.length > 6 && (key.slice(-id.length) === id || id.slice(-key.length) === key);
      });
      const file = matched && snapshots[key].result && snapshots[key].result.file;
      if (file) return { id: key, file: file };
    }
    return null;
  }

  function releaseMediaLease(id) {
    const entry = mediaLeases[id];
    if (!entry) return;
    delete mediaLeases[id];
    if (entry.lease && typeof entry.lease.dispose === 'function') {
      try {
        entry.lease.dispose();
      } catch (error) {}
    }
  }

  function leaseUrl(lease) {
    if (!lease) return '';
    const raw = lease.url;
    if (!raw) return '';
    if (typeof raw === 'string') return raw;
    if (typeof raw.toString === 'function') return raw.toString();
    return String(raw);
  }

  function ensureMediaLease(id, file) {
    const entry = mediaLeases[id];
    if (entry && entry.lease && entry.lease.active !== false) {
      const live = leaseUrl(entry.lease);
      if (live) {
        entry.url = live;
        return Promise.resolve(live);
      }
    }
    releaseMediaLease(id);

    return awaitOperation(ctx.files.openMedia(file, { lifetime: 'scope' })).then(function (lease) {
      const url = leaseUrl(lease);
      if (!url) throw new Error('没能取到本地文件的播放地址');
      mediaLeases[id] = { url: url, lease: lease };
      return url;
    });
  }

  function localCandidate(url) {
    return { urls: [url], quality: 'standard', effect: 'none', sourceKind: 'local' };
  }

  function canProvideLyrics() {

    if (settings.downloadLyrics === false) return false;
    return Boolean(ctx.lyrics && typeof ctx.lyrics.registerResolver === 'function' &&
      ctx.kugou && typeof ctx.kugou.request === 'function');
  }

  function lyricMetaFor(track) {
    const ids = taskIdCandidates(track || {});
    for (let i = 0; i < ids.length; i += 1) {
      const snapshot = snapshots[ids[i]];
      if (!snapshot) continue;
      const meta = trackFromSourceKey(snapshot.sourceKey);
      if (meta && meta.hash) {
        if (!meta.durationMs && snapshot.durationMs) meta.durationMs = snapshot.durationMs;
        return meta;
      }
    }
    return null;
  }

  function fetchLyrics(meta) {
    const hash = String((meta && meta.hash) || '');
    if (!hash) return Promise.resolve('');
    if (Object.prototype.hasOwnProperty.call(lyricCache, hash)) {
      return Promise.resolve(lyricCache[hash]);
    }
    const params = { hash: hash, durationMs: Number((meta && meta.durationMs) || 0), allCandidates: false };
    if (meta && meta.songId) params.songId = String(meta.songId);
    return awaitOperation(ctx.kugou.request('lyricCandidates', params)).then(function (candidates) {
      const list = Array.isArray(candidates) ? candidates : [];
      const hit = list.length ? list[0] : null;
      if (!hit || !hit.source_id || !hit.access_key) return '';
      return awaitOperation(ctx.kugou.request('lyric', {
        id: String(hit.source_id),
        accessKey: String(hit.access_key)
      })).then(function (document) {
        return lrcFromDocument(document, meta);
      });
    }).then(function (text) {
      lyricCache[hash] = text;
      return text;
    }).catch(function () {
      return '';
    });
  }

  function lyricFileFor(resultFile) {
    const audioPath = String((resultFile && resultFile.path) || '');
    if (!audioPath) return null;
    const slash = Math.max(audioPath.lastIndexOf('/'), audioPath.lastIndexOf('\\'));
    const dot = audioPath.lastIndexOf('.');
    const base = dot > slash ? audioPath.slice(0, dot) : audioPath;
    return { grantId: resultFile.grantId, revision: resultFile.revision, path: base + '.lrc' };
  }

  function splitPath(path) {
    const text = String(path || '');
    if (!text) return null;
    const slash = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'));
    const folder = slash >= 0 ? text.slice(0, slash) : '';
    const name = slash >= 0 ? text.slice(slash + 1) : text;
    const dot = name.lastIndexOf('.');
    if (dot <= 0) return { folder: folder, stem: name, ext: '' };
    return { folder: folder, stem: name.slice(0, dot), ext: name.slice(dot) };
  }

  function lyricPathOf(path) {
    const info = splitPath(path);
    if (!info || !info.stem) return '';
    return (info.folder ? info.folder + '/' : '') + info.stem + '.lrc';
  }

  function deleteRef(path, stored) {
    const rel = String(path || '');
    if (!rel) return null;
    if (directoryRef && directoryRef.grantId) {
      return { grantId: directoryRef.grantId, revision: directoryRef.revision, path: rel };
    }
    if (stored && stored.grantId) return { grantId: stored.grantId, revision: stored.revision, path: rel };
    return null;
  }

  function dropFile(path, stored, misses) {
    const rel = String(path || '');
    if (!rel) return Promise.resolve(false);
    if (!ctx.files || typeof ctx.files.deleteFile !== 'function') return Promise.resolve(false);
    const first = deleteRef(rel, stored);
    const second = stored && stored.grantId &&
      (!first || first.grantId !== stored.grantId || first.revision !== stored.revision)
      ? { grantId: stored.grantId, revision: stored.revision, path: rel }
      : null;
    const giveUp = function () {
      if (misses) misses.push(rel);
      return false;
    };
    const attempt = function (ref, fallback) {
      if (!ref) return Promise.resolve(giveUp());
      return awaitOperation(ctx.files.deleteFile(ref)).then(function () { return true; }, function () {
        return fallback ? attempt(fallback, null) : giveUp();
      });
    };
    return attempt(first, second);
  }

  function listDirectoryPaths() {
    if (!directoryRef || !ctx.files || typeof ctx.files.listFiles !== 'function') return Promise.resolve([]);
    const read = function (options) {
      return awaitOperation(ctx.files.listFiles(directoryRef, options)).then(function (result) {
        const entries = result && Array.isArray(result.entries) ? result.entries : [];
        return entries.filter(function (entry) { return entry && entry.file && !entry.directory; })
          .map(function (entry) { return String(entry.file.path || ''); }).filter(Boolean);
      }, function () { return null; });
    };

    return read({ depth: 4, limit: 5000, hidden: true }).then(function (paths) {
      if (paths) return paths;
      return read({ kind: 'audio', depth: 4, limit: 5000, hidden: true }).then(function (again) { return again || []; });
    });
  }

  function activeFilePaths() {
    const exact = {};
    const stems = {};
    Object.keys(snapshots).forEach(function (id) {
      const snapshot = snapshots[id];
      if (!snapshot || ACTIVE_STATES.indexOf(String(snapshot.state)) < 0) return;
      const paths = [];
      if (snapshot.target && snapshot.target.path) paths.push(String(snapshot.target.path));
      if (snapshot.result && snapshot.result.file && snapshot.result.file.path) {
        paths.push(String(snapshot.result.file.path));
      }
      paths.forEach(function (path) {
        exact[path.toLowerCase()] = true;
        const info = splitPath(path);
        if (!info || !info.stem) return;
        const bare = /^(.*\S)\s*\(\d+\)$/.exec(info.stem);
        const stem = (bare ? bare[1] : info.stem).toLowerCase();
        stems[info.folder.toLowerCase() + '|' + stem] = true;
      });
    });
    return { exact: exact, stems: stems };
  }

  function sweepDuplicates(audioPaths, misses) {
    const bases = {};
    (audioPaths || []).forEach(function (path) {
      const info = splitPath(path);
      if (!info || !info.stem) return;
      bases[info.folder.toLowerCase() + '|' + info.stem.toLowerCase()] = info;
    });
    const keys = Object.keys(bases);
    if (!keys.length) return Promise.resolve(0);

    const busy = activeFilePaths().stems;
    return listDirectoryPaths().then(function (paths) {
      const targets = [];
      paths.forEach(function (path) {
        const info = splitPath(path);
        if (!info || !info.stem) return;
        const match = /^(.*\S)\s*\((\d+)\)$/.exec(info.stem);
        if (!match) return;
        const base = bases[info.folder.toLowerCase() + '|' + match[1].toLowerCase()];
        if (!base) return;
        if (busy[info.folder.toLowerCase() + '|' + match[1].toLowerCase()]) return;
        const ext = String(info.ext || '').toLowerCase();

        if (ext !== String(base.ext || '').toLowerCase() && ext !== '.lrc') return;
        targets.push(path);
      });
      if (!targets.length) return 0;
      return targets.reduce(function (chain, path) {
        return chain.then(function (count) {
          return dropFile(path, null, misses).then(function (ok) { return count + (ok ? 1 : 0); });
        });
      }, Promise.resolve(0));
    });
  }

  function saveLyricsSidecar(track, resultFile, id) {
    if (settings.downloadLyrics === false) return Promise.resolve(false);
    const meta = track && track.hash ? track : null;
    if (!meta || !ctx.files || typeof ctx.files.writeText !== 'function') return Promise.resolve(false);
    const lyricFile = lyricFileFor(resultFile);
    if (!lyricFile) return Promise.resolve(false);
    return fetchLyrics(meta).then(function (text) {
      if (!text) return false;
      return exists(lyricFile).then(function (found) {

        if (found) {
          markLyricSaved(id);
          return true;
        }
        return awaitOperation(ctx.files.writeText(lyricFile, text, { conflict: 'replace' }))
          .then(function () { markLyricSaved(id); return true; }, function () { return false; });
      }, function () { return false; });
    }).catch(function () { return false; });
  }

  function applyLyricSetting() {
    if (settings.downloadLyrics === false) {
      if (lyricResolverLease && typeof lyricResolverLease.dispose === 'function') {
        try {
          lyricResolverLease.dispose();
        } catch (error) {}
      }
      lyricResolverLease = null;
      lyricCache = {};
      return;
    }
    registerLyricProvider();
  }

  function registerLyricProvider() {
    if (!canProvideLyrics() || lyricResolverLease) return;
    try {
      lyricResolverLease = ctx.lyrics.registerResolver(SOURCE_KIND, {
        order: 100,
        match: function (context) {
          if (settings.downloadLyrics === false) return false;
          return isOwnLocalSource((context && context.track) || {});
        },
        resolve: function (context) {
          if (settings.downloadLyrics === false) return null;
          const meta = lyricMetaFor((context && context.track) || {});
          if (!meta) return null;
          return fetchLyrics(meta).then(function (text) {
            if (!text) return null;
            return { format: 'lrc', content: text, source: '酷狗歌词' };
          });
        }
      });
    } catch (error) {
      lyricResolverLease = null;
    }
  }

  function registerLocalAudioSource() {
    if (!canPlayLocalFile()) {
      resolverError = '宿主缺少文件媒体或音源接口';
      return;
    }
    if (resolverLease) return;
    try {
      resolverLease = ctx.player.audioSource.registerResolver(SOURCE_KIND, {
        position: 'before-catalog',
        order: 900,
        match: function (context) {
          return isOwnLocalSource((context && context.track) || {});
        },
        resolve: function (context) {
          const track = (context && context.track) || {};
          const ids = taskIdCandidates(track);
          const hit = leaseHit(ids) || (lastPlayedId ? leaseHit([lastPlayedId]) : null);
          if (hit) return localCandidate(hit.url);

          const target = fileHit(ids) || (lastPlayedId && snapshots[lastPlayedId] &&
            snapshots[lastPlayedId].result && snapshots[lastPlayedId].result.file
            ? { id: lastPlayedId, file: snapshots[lastPlayedId].result.file }
            : null);
          if (!target) return null;
          return ensureMediaLease(target.id, target.file).then(function (url) {
            return url ? localCandidate(url) : null;
          }).catch(function () { return null; });
        }
      });
      if (!resolverLease) resolverError = '音源注册被宿主拒绝';
    } catch (error) {
      resolverLease = null;
      resolverError = String((error && error.message) || error);
    }
  }

  function queueLocalTrack(id, file, meta) {
    const info = meta || {};
    return ensureMediaLease(id, file).then(function () {
      const track = {
        id: id,
        title: String(info.title || '本地文件'),
        artist: String(info.artist || ''),
        album: String(info.album || ''),
        cover: String(info.cover || ''),
        sourceId: SOURCE_KIND,
        data: { kdhTaskId: id, v: 1 }
      };
      if (Number(info.durationMs) > 0) track.durationMs = Number(info.durationMs);
      return awaitOperation(ctx.playlist.replace('files', '本地文件', [track], 0)).then(function () {
        return { played: true, id: id };
      });
    });
  }

  function playTask(args) {
    const id = String((args && args.id) || '');
    const snapshot = snapshots[id];
    const file = snapshot && snapshot.result && snapshot.result.file;
    if (!snapshot || !file) {
      if (ctx.active) ctx.toast.warning('这条记录还没有可播放的文件');
      return { played: false };
    }
    if (!canPlayLocalFile()) {
      if (ctx.active) ctx.toast.danger('当前宿主版本不支持播放本地文件');
      return { played: false };
    }
    if (!resolverLease) registerLocalAudioSource();
    if (!resolverLease) {
      if (ctx.active) ctx.toast.danger('音源注册失败：' + (resolverError || '未知原因'));
      return { played: false };
    }
    const meta = trackFromSourceKey(snapshot.sourceKey) || {};
    if (!meta.title) meta.title = snapshot.name || '本地文件';
    lastPlayedId = id;
    return queueLocalTrack(id, file, meta).catch(function (error) {
      releaseMediaLease(id);
      if (ctx.active) ctx.toast.danger('播放失败：' + ((error && error.message) || '未知原因'));
      return { played: false };
    });
  }

  function droppedFileRef(path) {
    if (!directoryRef) return null;
    const root = normalizePath(directoryLabel);
    const normalized = normalizePath(path);
    if (!root || !normalized || normalized.indexOf(root) !== 0) return null;
    const original = String(path || '').replace(/\//g, '\\');
    let cut = root.length;
    while (original.charAt(cut) === '\\') cut += 1;
    const relative = original.slice(cut);
    if (!relative) return null;
    return { grantId: directoryRef.grantId, revision: directoryRef.revision, path: relative };
  }

  function fileNameOf(path) {
    const text = String(path || '').replace(/\//g, '\\');
    const index = text.lastIndexOf('\\');
    return index >= 0 ? text.slice(index + 1) : text;
  }

  function stableId(text) {
    const source = String(text || '');
    let hash = 2166136261;
    for (let i = 0; i < source.length; i += 1) {
      hash = (hash ^ source.charCodeAt(i)) >>> 0;
      hash = (hash * 16777619) >>> 0;
    }
    return 'drop:' + hash.toString(16) + ':' + source.length;
  }

  function playPath(args) {
    const path = String((args && args.path) || '');
    if (!path) return { played: false };
    if (!canPlayLocalFile()) {
      if (ctx.active) ctx.toast.danger('当前宿主版本不支持播放本地文件');
      return { played: false };
    }
    const file = droppedFileRef(path);
    if (!file) {
      if (ctx.active) {
        ctx.toast.warning(directoryLabel
          ? '只能播放下载目录（' + directoryLabel + '）里的文件'
          : '先选一个下载目录，再拖文件进来');
      }
      return { played: false };
    }
    if (!resolverLease) registerLocalAudioSource();
    if (!resolverLease) {
      if (ctx.active) ctx.toast.danger('音源注册失败：' + (resolverError || '未知原因'));
      return { played: false };
    }
    const name = fileNameOf(path);
    const dot = name.lastIndexOf('.');
    const id = stableId(normalizePath(path));
    droppedFiles[id] = file;
    lastPlayedId = id;
    return queueLocalTrack(id, file, {
      title: dot > 0 ? name.slice(0, dot) : name,
      artist: ''
    }).catch(function (error) {
      releaseMediaLease(id);
      if (ctx.active) ctx.toast.danger('播放失败：' + ((error && error.message) || '未知原因'));
      return { played: false };
    });
  }

  function removeTask(args) {
    const id = String((args && args.id) || '');
    const deleteFile = Boolean(args && args.deleteFile);
    if (!id) return Promise.reject(new Error('缺少任务 ID'));
    if (id.indexOf('local-') === 0) {
      const local = localTasks.find(function (task) { return task.id === id; });
      if (local) {
        local.cancelled = true;
        delete queueKeys[local.key];
      }
      queue = queue.filter(function (task) { return task !== local; });
      localTasks = localTasks.filter(function (task) { return task !== local; });
      publish();
      return Promise.resolve({ removed: true });
    }
    const snapshot = snapshots[id];
    const target = snapshot && snapshot.result && snapshot.result.file;

    const audioPaths = [];
    const busy = deleteFile ? activeFilePaths().exact : {};
    if (deleteFile && target) {
      const resultPath = String(target.path || '');
      if (resultPath) audioPaths.push(resultPath);
      const declared = snapshot && snapshot.target ? String(snapshot.target.path || '') : '';

      if (declared && audioPaths.indexOf(declared) < 0 && !busy[declared.toLowerCase()]) {
        audioPaths.push(declared);
      }
    }
    const misses = [];
    const cleanup = audioPaths.length
      ? audioPaths.reduce(function (chain, path) {
          return chain
            .then(function () { return dropFile(path, target, misses); })
            .then(function () {

              const lyricPath = lyricPathOf(path);
              const lyricRef = deleteRef(lyricPath, target);
              if (!lyricRef) return false;
              return exists(lyricRef).catch(function () { return false; })
                .then(function (found) { return found ? dropFile(lyricPath, target, misses) : false; });
            });
        }, Promise.resolve())
      : Promise.resolve(null);
    return cleanup.then(function () {
      return awaitOperation(ctx.downloads.remove(id));
    }).then(function () {
      const removed = snapshots[id];
      if (removed && removed.result && removed.result.file) delete existingNames[pathKey(removed.result.file)];
      delete snapshots[id];
      delete jobs[id];
      delete watched[id];
      delete completionActive[id];
      delete jobSources[id];
      delete qualityNotes[id];
      delete lyricTasks[id];
      releaseMediaLease(id);
      saveQualityNotes();
      publish();

      const collector = args && Array.isArray(args.fileMisses) ? args.fileMisses : null;
      if (collector) misses.forEach(function (path) { collector.push(path); });
      else if (misses.length && ctx.active) {
        ctx.toast.warning('有 ' + misses.length + ' 个文件没删掉（可能已经不在下载目录里）');
      }
      return { removed: true, deletedFile: Boolean(deleteFile && target), missedFiles: misses.length };
    });
  }

  function clearCompleted(args) {
    const deleteFiles = Boolean(args && args.deleteFiles);

    const scope = String((args && args.scope) || '');
    const wantActive = scope !== 'done';
    const wantDone = scope !== 'active';
    const inScope = function (state) {
      const ended = DONE_STATES.indexOf(String(state)) >= 0;
      return ended ? wantDone : wantActive;
    };

    return awaitOperation(ctx.downloads.list(0, 256)).catch(function () { return []; }).
      then(function (rows) {
        (Array.isArray(rows) ? rows : []).forEach(function (snapshot) {
          if (!snapshot || !snapshot.id) return;
          if (String(snapshot.sourceKey || '').indexOf(SOURCE_PREFIX) !== 0) return;
          snapshots[snapshot.id] = snapshot;
        });

        const ids = Object.keys(snapshots).filter(function (id) {
          const snapshot = snapshots[id];
          if (!snapshot) return false;
          return inScope(snapshot.state);
        });
        const locals = localTasks.filter(function (task) {
          return inScope(task.state);
        }).map(function (task) { return task.id; });
        const every = ids.concat(locals);
        if (!every.length) {
          publish();
          return { count: 0, failed: 0, deletedFiles: deleteFiles, scope: scope };
        }

        const failed = [];

        const clearedPaths = deleteFiles ? ids.map(function (id) {
          const snapshot = snapshots[id];
          const file = snapshot && snapshot.result && snapshot.result.file;
          return file ? String(file.path || '') : '';
        }).filter(Boolean) : [];
        const fileMisses = [];

        const wipe = function (id) {
          return removeTask({ id: id, deleteFile: deleteFiles, fileMisses: fileMisses });
        };
        const cancelThenWipe = function (id) {
          const job = jobs[id];
          const stop = job
            ? awaitOperation(job.cancel()).catch(function () { return null; })
            : Promise.resolve(null);
          return stop.then(function () { return wipe(id); });
        };
        const removeOne = function (id) {
          return cancelThenWipe(id).catch(function () {

            return awaitOperation(ctx.downloads.attach(id)).catch(function () { return null; })
              .then(function (job) {
                return job ? awaitOperation(job.cancel()).catch(function () { return null; })
                           : Promise.resolve(null);
              })
              .then(function () { return wipe(id); });
          }).catch(function () { failed.push(id); });
        };
        const step = function (index) {
          if (index >= every.length) return Promise.resolve();
          return removeOne(every[index]).then(function () { return step(index + 1); });
        };

        return step(0).then(function () {
          publish();
          if (failed.length && ctx.active) {
            ctx.toast.warning('还有 ' + failed.length + ' 条没清掉，再点一次「清空全部」试试');
          }
          const sweep = clearedPaths.length
            ? sweepDuplicates(clearedPaths, fileMisses).catch(function () { return 0; })
            : Promise.resolve(0);
          return sweep.then(function (swept) {

            if (swept) refreshExistingFiles().catch(function () {});
            if (fileMisses.length && ctx.active) {
              ctx.toast.warning('记录清掉了，但有 ' + fileMisses.length + ' 个文件没删掉');
            }
            return {
              count: every.length - failed.length,
              failed: failed.length,
              deletedFiles: deleteFiles,
              deletedDuplicates: swept,
              missedFiles: fileMisses.length,
              scope: scope
            };
          });
        });
      });
  }

  function bulkAction(action) {
    const ids = [];
    Object.keys(snapshots).forEach(function (id) {
      const snapshot = snapshots[id];
      if (!snapshot) return;
      if (action === 'pause' && snapshot.canPause && snapshot.state !== 'paused') ids.push(id);
      if (action === 'resume' && (snapshot.canResume || snapshot.state === 'paused')) ids.push(id);
    });
    localTasks.forEach(function (task) {
      if (action === 'pause' && (task.state === 'queued' || task.state === 'resolving')) ids.push(task.id);
      if (action === 'resume' && task.state === 'paused') ids.push(task.id);
    });
    if (!ids.length) {
      if (ctx.active) {
        ctx.toast.info(action === 'pause' ? '当前没有正在下载的任务' : '当前没有已暂停的任务');
      }
      return Promise.resolve({ affected: 0 });
    }
    return Promise.all(ids.map(function (id) {
      return Promise.resolve(taskAction({ id: id, action: action })).catch(function () { return null; });
    })).then(function () {
      publish();
      if (ctx.active) {
        ctx.toast.success((action === 'pause' ? '已暂停 ' : '已继续 ') + ids.length + ' 个任务');
      }
      return { affected: ids.length };
    });
  }

  function refreshHistory() {
    return awaitOperation(ctx.downloads.list(0, 64)).then(function (list) {
      (Array.isArray(list) ? list : []).forEach(function (snapshot) {
        if (!snapshot || String(snapshot.sourceKey || '').indexOf(SOURCE_PREFIX) !== 0) return;
        snapshots[snapshot.id] = snapshot;
      });
      const pending = [];
      Object.keys(snapshots).forEach(function (id) {
        const snapshot = snapshots[id];
        if (!snapshot || ACTIVE_STATES.indexOf(snapshot.state) < 0 || jobs[id]) return;
        pending.push(awaitOperation(ctx.downloads.attach(id)).then(function (job) {
          watchJob(job);
          watchCompletion(job, trackFromSourceKey(snapshot.sourceKey), jobSources[job.id]);
        }, function () {}));
      });
      return Promise.all(pending).then(function () {
        publish();
        return { count: Object.keys(snapshots).length };
      });
    });
  }

  function patchSettings(patch) {
    if (patch && VALID_QUALITIES.indexOf(patch.quality) >= 0) settings.quality = patch.quality;
    if (patch && VALID_CONFLICTS.indexOf(patch.onConflict) >= 0) settings.onConflict = patch.onConflict;
    if (patch && typeof patch.notify === 'boolean') settings.notify = patch.notify;

    if (patch && typeof patch.downloadLyrics === 'boolean') {
      settings.downloadLyrics = patch.downloadLyrics;

      applyLyricSetting();
    }

    if (patch && typeof patch.template === 'string') {
      settings.template = patch.template.trim()
        ? patch.template.trim().slice(0, 120)
        : DEFAULT_SETTINGS.template;
    }

    settings.maxConcurrent = MAX_CONCURRENT;
    return persistSettings().then(function () {
      pumpQueue();
      return settings;
    });
  }

  function activeQueueTracks() {

    const queues = ctx.playlist.snapshot || [];
    let activeQueue = null;
    for (let i = 0; i < queues.length; i += 1) {
      if (queues[i] && queues[i].active) { activeQueue = queues[i]; break; }
    }
    if (!activeQueue) return null;
    const tracks = [];
    for (let offset = 0; offset < activeQueue.count; offset += 500) {
      const page = ctx.playlist.tracks(activeQueue.key, offset, 500) || [];
      for (let j = 0; j < page.length; j += 1) tracks.push(page[j]);
    }
    return { key: activeQueue.key, title: activeQueue.title || '', tracks: tracks };
  }

  function previewQueue() {
    const activeQueue = activeQueueTracks();
    if (!activeQueue || !activeQueue.tracks.length) return { total: 0, titles: [], queueTitle: '' };
    const titles = activeQueue.tracks.map(function (track) {
      const item = normalizeTrack(track);
      return item.artist ? item.artist + ' - ' + item.title : item.title;
    });
    return {
      total: titles.length,
      titles: titles.slice(0, 200),
      queueTitle: activeQueue.title,
      truncated: titles.length > 200
    };
  }

  function enqueueQueue() {
    const activeQueue = activeQueueTracks();
    if (!activeQueue) return { added: 0, skipped: 0 };
    const tracks = activeQueue.tracks;
    if (!tracks.length) {
      if (ctx.active) ctx.toast.warning('当前播放队列为空');
      return { added: 0, skipped: 0 };
    }
    if (tracks.length > QUEUE_LIMIT) {
      if (ctx.active) ctx.toast.danger(QUEUE_LIMIT_MESSAGE);
      return { added: 0, skipped: 0, blocked: true };
    }
    return enqueueTracks(tracks);
  }

  function askQueue() {
    const preview = previewQueue();
    if (!preview.total) {
      if (ctx.active) ctx.toast.warning('当前播放队列为空');
      return { prompted: false, total: 0 };
    }
    if (preview.total > QUEUE_LIMIT) {

      if (ctx.active) ctx.toast.danger(QUEUE_LIMIT_MESSAGE);
      queuePrompt = {
        total: preview.total,
        titles: preview.titles,
        queueTitle: preview.queueTitle,
        blocked: true,
        limit: QUEUE_LIMIT
      };
      publish();
      return { prompted: true, blocked: true, total: preview.total };
    }
    queuePrompt = preview;
    publish();
    return { prompted: true, total: preview.total };
  }

  function currentTrack() {
    const snapshot = ctx.player.snapshot;
    const track = snapshot && snapshot.track;
    if (!track || !track.hash) return null;
    return track;
  }

  function currentPlaybackQuality() {
    const snapshot = ctx.player && ctx.player.snapshot ? ctx.player.snapshot : {};
    const candidates = [snapshot.effectiveQuality, snapshot.resolvedQuality, snapshot.quality];
    for (let i = 0; i < candidates.length; i += 1) {
      const quality = qualityFromPlayer(candidates[i]);
      if (quality) return quality;
    }
    return '';
  }

  function openDownloadsPage() {
    try {
      return awaitOperation(ctx.ui.navigate('downloads')).catch(function () {});
    } catch (error) {
      return Promise.resolve();
    }
  }

  function activeTaskCount() {
    let total = 0;
    Object.keys(snapshots).forEach(function (id) {
      const snapshot = snapshots[id];
      if (snapshot && String(snapshot.sourceKey || '').indexOf(SOURCE_PREFIX) === 0 &&
        ACTIVE_STATES.indexOf(snapshot.state) >= 0) total += 1;
    });
    localTasks.forEach(function (task) {
      if (ACTIVE_STATES.indexOf(task.state) >= 0) total += 1;
    });
    return total;
  }

  function registerCommands() {

    ctx.registerCommand('download.current', function () {
      const track = currentTrack();
      if (!track) {
        ctx.toast.warning('当前没有可下载的歌曲');
        return { added: 0 };
      }
      return enqueueTracks([track], settings.quality || undefined);
    });
    ctx.registerCommand('download.tracks', function (args) {
      const tracks = args && Array.isArray(args.tracks) ? args.tracks : [];
      if (!tracks.length) return { added: 0, skipped: 0 };
      return enqueueTracks(tracks);
    });
    ctx.registerCommand('download.queue', function (args) {
      if (args && args.cancel) {
        queuePrompt = null;
        publish();
        return { canceled: true };
      }
      if (args && args.confirm) {
        queuePrompt = null;
        publish();
        return enqueueQueue();
      }
      return askQueue();
    });
    ctx.registerCommand('download.action', function (args) { return taskAction(args); });
    ctx.registerCommand('download.play', function (args) { return playTask(args); });
    ctx.registerCommand('download.playPath', function (args) { return playPath(args); });
    ctx.registerCommand('download.remove', function (args) { return removeTask(args); });
    ctx.registerCommand('download.clearCompleted', function (args) { return clearCompleted(args); });
    ctx.registerCommand('download.clearAll', function (args) { return clearCompleted(args); });
    ctx.registerCommand('download.pauseAll', function () { return bulkAction('pause'); });
    ctx.registerCommand('download.resumeAll', function () { return bulkAction('resume'); });
    ctx.registerCommand('download.directory', function () {

      const locked = directoryLockedResult();
      return locked || chooseDirectory();
    });
    ctx.registerCommand('download.directoryPath', function (args) { return applyDirectoryPath(args); });
    ctx.registerCommand('download.settings', function (args) { return patchSettings(args); });
    ctx.registerCommand('download.refresh', function () { return refreshHistory(); });
  }

  function sidebarTitleFor(count) {
    const total = Math.max(0, Number(count) || 0);
    return total > 0 ? '下载歌曲 (' + total + ')' : '下载歌曲';
  }

  function sidebarDefinition(count) {
    return {
      title: sidebarTitleFor(count),
      icon: 'cloud-download',
      pageId: 'downloads',
      order: 36
    };
  }

  function syncSidebarTitle(count) {
    if (!ctx.active) return;
    const title = sidebarTitleFor(count);
    if (title === sidebarTitle) return;
    sidebarTitle = title;
    try {
      ctx.ui.registerSidebarItem('downloads', sidebarDefinition(count));
    } catch (error) {
      sidebarTitle = '';
    }
  }

  function registerUi() {
    if (!ctx.ui.registerPage('downloads', 'DownloadPage.qml')) throw new Error('下载页面注册失败');
    if (!ctx.ui.registerSidebarItem('downloads', sidebarDefinition(0))) throw new Error('侧边栏入口注册失败');
    sidebarTitle = sidebarTitleFor(0);
    if (!ctx.ui.registerSongMenuItem('download', {
      label: '下载到本地',
      order: 40,
      visible: function (menu) {
        return Boolean(menu && menu.track && normalizeTrack(menu.track).hash);
      },
      enabled: function (menu) {
        return Boolean(menu && menu.track && normalizeTrack(menu.track).hash);
      },
      onSelect: function (menu) {
        const selected = menu && Array.isArray(menu.selectedTracks) && menu.selectedTracks.length
          ? menu.selectedTracks
          : [menu && menu.track];
        return enqueueTracks(selected);
      }
    })) throw new Error('歌曲菜单注册失败');
    if (!ctx.ui.registerPlayerbarAction('download-current', '下载当前歌曲', 'cloud-download', function () {
      const track = currentTrack();
      if (!track) {
        ctx.toast.warning('当前没有可下载的歌曲');
        return;
      }

      const quality = currentPlaybackQuality();
      if (quality && quality !== settings.quality) {
        ctx.toast.info('按当前播放音质下载：' + (QUALITY_LABEL[quality] || quality));
      }
      return enqueueTracks([track], quality || undefined).then(function (result) {

        if ((result && result.added) || activeTaskCount()) openDownloadsPage();
        return result;
      });
    })) throw new Error('播放栏入口注册失败');
  }

  function restoreState() {
    return Promise.all([
      awaitOperation(ctx.io.readValue('settings')),
      awaitOperation(ctx.io.readValue('directoryId')),
      awaitOperation(ctx.io.readValue('directoryLabel')),
      awaitOperation(ctx.files.listGrants()),
      awaitOperation(ctx.io.readValue('trackMetadata')),
      awaitOperation(ctx.io.readValue('qualityNotes')).catch(function () { return null; }),
      awaitOperation(ctx.io.readValue('lyricTasks')).catch(function () { return null; })
    ]).then(function (values) {
      const stored = values[0];

      let migrated = false;
      if (stored && typeof stored === 'object') {
        if (VALID_QUALITIES.indexOf(stored.quality) >= 0) settings.quality = stored.quality;
        if (typeof stored.template === 'string' && stored.template.trim()) settings.template = stored.template.trim().slice(0, 120);
        if (VALID_CONFLICTS.indexOf(stored.onConflict) >= 0) settings.onConflict = stored.onConflict;
        if (typeof stored.notify === 'boolean') settings.notify = stored.notify;

        if (typeof stored.downloadLyrics === 'boolean') settings.downloadLyrics = stored.downloadLyrics;
        settings.maxConcurrent = MAX_CONCURRENT;
        if (Number(stored.settingsRevision || 0) < Number(DEFAULT_SETTINGS.settingsRevision)) {
          settings.downloadLyrics = true;
          settings.settingsRevision = DEFAULT_SETTINGS.settingsRevision;
          migrated = true;
        }
      }
      directoryId = String(values[1] || '');
      directoryLabel = String(values[2] || '');
      trackMetadata = values[4] && typeof values[4] === 'object' ? values[4] : {};

      qualityNotes = values[5] && typeof values[5] === 'object' ? values[5] : {};

      lyricTasks = values[6] && typeof values[6] === 'object' ? values[6] : {};
      const grants = Array.isArray(values[3]) ? values[3] : [];
      const grant = grants.find(function (item) {
        return item && item.id === directoryId && item.available && !item.revoked &&
          item.kind === 'directory' && item.access === 'read-write';
      });
      if (grant) {
        directoryRef = grant.file;
        directoryLabel = grant.displayPath || grant.name || directoryLabel;
      } else {
        directoryRef = null;
        directoryLabel = '';
      }

      if (migrated) applyLyricSetting();
      return refreshHistory().then(function (result) {
        return migrated ? persistSettings().then(function () { return result; }) : result;
      });
    });
  }

  ctx.onDispose(function () {
    disposed = true;
    Object.keys(mediaLeases).forEach(function (id) { releaseMediaLease(id); });
    mediaLeases = {};
    droppedFiles = {};
    if (resolverLease && typeof resolverLease.dispose === 'function') {
      try {
        resolverLease.dispose();
      } catch (error) {}
    }
    resolverLease = null;
    if (lyricResolverLease && typeof lyricResolverLease.dispose === 'function') {
      try {
        lyricResolverLease.dispose();
      } catch (error) {}
    }
    lyricResolverLease = null;
    lyricCache = {};
    queue = [];
    localTasks = [];
    jobs = {};
    watched = {};
    completionActive = {};
    queueKeys = {};
    reservedNames = {};
  });

  registerCommands();
  registerUi();
  registerLocalAudioSource();
  registerLyricProvider();
  return restoreState().then(function () {
    publish();

    if (!resolverLease) registerLocalAudioSource();
    registerLyricProvider();
    return true;
  });
}

export function deactivate() {

}
