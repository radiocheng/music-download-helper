#!/usr/bin/env node
/**
 * 校验发布 tag（如 v1.0.0）与 manifest.json / package.json 的版本一致。
 * 用法：node scripts/verify-tag.mjs <tag>
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const tag = (process.argv[2] || '').trim();
const version = tag.replace(/^v/, '');

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

if (!tag) fail('用法：node scripts/verify-tag.mjs <tag>（例：v1.0.0）');
if (!version) fail(`tag 不合法：${tag}`);

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

if (manifest.version !== version) {
  fail(`tag ${tag} 与 manifest.json 版本 ${manifest.version} 不一致`);
}
if (pkg.version !== version) {
  fail(`tag ${tag} 与 package.json 版本 ${pkg.version} 不一致`);
}

console.log(`✔ tag ${tag} 与插件版本一致（${version}）`);
