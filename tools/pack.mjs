import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, open, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(String(manifest.version))) {
  throw new Error('版本号必须是 x.y.z（宿主不接受预发布后缀）：' + manifest.version);
}

const dist = path.join(root, 'dist');
const stage = path.join(dist, 'stage');
await rm(stage, { recursive: true, force: true });
await mkdir(stage, { recursive: true });

const payload = ['entry.mjs', 'DownloadPage.qml', 'icon.svg', 'LICENSE', 'README.md'];
for (const file of payload) {
  await copyFile(path.join(root, file), path.join(stage, file));
}

const { distribution, ...packaged } = manifest;
await writeFile(path.join(stage, 'manifest.json'), JSON.stringify(packaged, null, 2) + '\n', 'utf8');

const artifactName = `musicnext-dl-${manifest.version}.echomod`;
const artifactPath = path.join(dist, artifactName);
await rm(artifactPath, { force: true });

const staged = [];
for (const name of await readdir(stage)) staged.push(path.join(stage, name));

const fixedTime = new Date('2024-01-01T00:00:00Z');
for (const file of staged) await utimes(file, fixedTime, fixedTime);

const quoted = staged.map((file) => `'${file.replace(/'/g, "''")}'`).join(',');
const script = `Compress-Archive -LiteralPath @(${quoted}) -DestinationPath '${artifactPath.replace(/'/g, "''")}' -CompressionLevel Optimal`;
const zip = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
if (zip.status !== 0) throw new Error('压缩失败：' + (zip.stderr || zip.stdout));

const sha256 = createHash('sha256').update(await readFile(artifactPath)).digest('hex');
const size = (await open(artifactPath, 'r').then((handle) => handle.stat())).size;

const nextManifest = {
  ...manifest,
  distribution: { artifact: `dist/${artifactName}`, sha256 }
};
await writeFile(manifestPath, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8');

console.log('artifact:', artifactPath);
console.log('bytes:   ', size);
console.log('sha256:  ', sha256);
