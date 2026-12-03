#!/usr/bin/env node
/**
 * 测试前置：把宿主加载的 index.js 复制为 tests/plugin.mjs。
 *
 * 原因：仓库根目录没有 "type": "module"（加了会影响 EchoMusic 以 CJS 方式加载插件），
 * 而测试用 ESM 语法 import 插件的内部函数，所以复制成 .mjs 让它按 ESM 解析。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const from = path.join(ROOT, 'index.js');
const to = path.join(ROOT, 'tests', 'plugin.mjs');

if (!fs.existsSync(from)) {
  console.error('✖ 找不到 index.js');
  process.exit(1);
}

fs.mkdirSync(path.dirname(to), { recursive: true });
fs.copyFileSync(from, to);
console.log(`✔ tests/plugin.mjs ← index.js（${fs.statSync(to).size} B）`);
