#!/usr/bin/env node
/**
 * 打包可安装的 EchoMusic 插件。
 *
 * 产物：dist/kugou-download-helper-<version>.zip
 * 压缩包内为单个顶层目录 kugou-download-helper/，与 EchoMusic 插件安装器预期一致。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PLUGIN_DIR_NAME = 'kugou-download-helper';
const REQUIRED_FIELDS = ['id', 'name', 'version', 'main'];
const EXTRA_FILES = ['README.md', 'LICENSE'];

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

const manifestPath = path.join(ROOT, 'manifest.json');
if (!fs.existsSync(manifestPath)) fail('找不到 manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

for (const field of REQUIRED_FIELDS) {
  if (!manifest[field]) fail(`manifest.json 缺少必填字段 "${field}"`);
}
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)) {
  fail(`manifest.version 不是合法的 semver：${manifest.version}`);
}
if (!manifest.version.startsWith('1.0.0') && !/^0\./.test(manifest.version)) {
  console.warn(`! 当前版本 ${manifest.version} 已超过 1.0.0，确认是正式版后再发布`);
}

const files = [
  'manifest.json',
  manifest.main,
  manifest.icon,
  manifest.style,
  ...EXTRA_FILES
].filter(Boolean);

const dist = path.join(ROOT, 'dist');
const stage = path.join(dist, PLUGIN_DIR_NAME);
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

for (const file of files) {
  const from = path.join(ROOT, file);
  if (!fs.existsSync(from)) fail(`缺少插件文件：${file}`);
  fs.copyFileSync(from, path.join(stage, path.basename(file)));
}

const out = path.join(dist, `${PLUGIN_DIR_NAME}-${manifest.version}.zip`);
fs.rmSync(out, { force: true });

if (process.platform === 'win32') {
  const quote = (value) => `'${value.replaceAll("'", "''")}'`;
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `Compress-Archive -Path ${quote(stage)} -DestinationPath ${quote(out)} -Force`],
    { stdio: 'inherit' }
  );
} else {
  execFileSync('zip', ['-qr', out, PLUGIN_DIR_NAME], { cwd: dist, stdio: 'inherit' });
}

const size = fs.statSync(out).size;
console.log(`\n✔ 已生成 ${path.relative(ROOT, out)}（${(size / 1024).toFixed(1)} KB，版本 ${manifest.version}）`);
console.log(`  安装：EchoMusic → 插件中心 → 从本地安装 → 选择该 zip\n`);
