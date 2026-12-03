#!/usr/bin/env node
/**
 * 选择并落地开源许可证。
 *
 * 用法：npm run license -- <SPDX-ID>
 *   例：npm run license -- MIT
 *       npm run license -- Apache-2.0
 *
 * 可选环境变量：
 *   LICENSE_YEAR    覆盖年份（默认当前年份）
 *   LICENSE_AUTHOR  覆盖作者（默认 radiocheng）
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const YEAR = process.env.LICENSE_YEAR || String(new Date().getFullYear());
const AUTHOR = process.env.LICENSE_AUTHOR || 'radiocheng';

const LICENSES = {
  MIT: {
    file: 'MIT.txt',
    name: 'MIT License',
    badge: 'MIT-yellow',
    note: '宽松许可证：可以商用、修改、闭源再发布，只需保留版权声明与许可声明。'
  },
  'BSD-3-Clause': {
    file: 'BSD-3-Clause.txt',
    name: 'BSD 3-Clause License',
    badge: 'BSD--3--Clause-orange',
    note: '宽松许可证：与 MIT 接近，额外禁止用作者名义为衍生品背书。'
  },
  'Apache-2.0': {
    file: 'Apache-2.0.txt',
    name: 'Apache License 2.0',
    badge: 'Apache--2.0-blue',
    note: '宽松许可证 + 明确的专利授权：商用友好，但需保留 `NOTICE` 归属声明。',
    notice: true
  },
  'MPL-2.0': {
    file: 'MPL-2.0.txt',
    name: 'Mozilla Public License 2.0',
    badge: 'MPL--2.0-orange',
    note: '按文件的弱 copyleft：修改过的 MPL 文件需以 MPL 公开，允许与闭源代码共存。'
  },
  'LGPL-3.0': {
    file: 'LGPL-3.0.txt',
    name: 'GNU Lesser General Public License v3.0',
    badge: 'LGPL--3.0-blue',
    note: '面向库的弱 copyleft：允许被闭源程序链接，但库本身的修改需开源。'
  },
  'GPL-3.0': {
    file: 'GPL-3.0.txt',
    name: 'GNU General Public License v3.0',
    badge: 'GPL--3.0-blue',
    note: '强 copyleft：对外分发衍生作品时必须整体以 GPL 开源，不能闭源打包转卖。'
  },
  'AGPL-3.0': {
    file: 'AGPL-3.0.txt',
    name: 'GNU Affero General Public License v3.0',
    badge: 'AGPL--3.0-blue',
    note: '强 copyleft + 网络条款：通过网络提供服务也需开源。本项目为本地插件，通常无需此协议。'
  },
  Unlicense: {
    file: 'Unlicense.txt',
    name: 'The Unlicense',
    badge: 'Unlicense-blue',
    note: '公共领域奉献：放弃全部权利，不要求署名。部分公司的合规策略会禁用。'
  },
  'PolyForm-Noncommercial-1.0.0': {
    file: 'PolyForm-Noncommercial-1.0.0.txt',
    name: 'PolyForm Noncommercial License 1.0.0',
    badge: 'NonCommercial-red',
    note: '源码公开但**禁止商用**：允许个人学习、研究、业余项目使用，不得用于任何商业目的。注意它不属于 OSI 认可的开源许可证。'
  }
};

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function replaceBlock(text, name, body) {
  const re = new RegExp(`(<!-- LICENSE:${name} -->)[\\s\\S]*?(<!-- /LICENSE:${name} -->)`);
  if (!re.test(text)) return null;
  return text.replace(re, `$1\n${body}\n$2`);
}

const id = process.argv[2];
if (!id) {
  console.log('用法：npm run license -- <SPDX-ID>\n');
  console.log('可选值：');
  for (const [key, value] of Object.entries(LICENSES)) {
    console.log(`  ${key.padEnd(14)} ${value.name}`);
  }
  console.log('\n对比与建议见 docs/LICENSING.md');
  process.exit(0);
}

const meta = LICENSES[id];
if (!meta) fail(`未知许可证 "${id}"。可选：${Object.keys(LICENSES).join(' / ')}`);

// 1. LICENSE
const source = path.join(ROOT, 'licenses', meta.file);
if (!fs.existsSync(source)) fail(`缺少许可证模板：${source}`);
const body = fs.readFileSync(source, 'utf8')
  .replaceAll('{{YEAR}}', YEAR)
  .replaceAll('{{AUTHOR}}', AUTHOR);
fs.writeFileSync(path.join(ROOT, 'LICENSE'), body, 'utf8');
console.log(`✔ 已生成 LICENSE（${meta.name}）`);

// 2. package.json
const pkgPath = path.join(ROOT, 'package.json');
if (fs.existsSync(pkgPath)) {
  const raw = fs.readFileSync(pkgPath, 'utf8');
  if (!/"license"\s*:/.test(raw)) {
    console.warn('! package.json 中没有 license 字段，请手动补充');
  } else {
    fs.writeFileSync(pkgPath, raw.replace(/("license"\s*:\s*")[^"]*(")/, `$1${id}$2`), 'utf8');
    console.log(`✔ package.json license → ${id}`);
  }
}

// 3. NOTICE（仅 Apache-2.0）
if (meta.notice) {
  const notice = [
    'kugou-download-helper',
    `Copyright ${YEAR} ${AUTHOR}`,
    '',
    `This product is licensed under the ${meta.name}.`,
    'See the LICENSE file for the full license text.',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'NOTICE'), notice, 'utf8');
  console.log('✔ 已生成 NOTICE');
} else if (fs.existsSync(path.join(ROOT, 'NOTICE'))) {
  console.log('! 已存在 NOTICE，若切换为非 Apache 许可证可自行删除');
}

// 4. README
const readmePath = path.join(ROOT, 'README.md');
if (fs.existsSync(readmePath)) {
  let readme = fs.readFileSync(readmePath, 'utf8');
  const badge = `[![License: ${id}](https://img.shields.io/badge/License-${meta.badge}.svg)](LICENSE)`;
  const note = `本项目使用 **${meta.name}**（\`${id}\`）。${meta.note}完整文本见 [LICENSE](LICENSE)，选型对比见 [docs/LICENSING.md](docs/LICENSING.md)。`;

  const withBadge = replaceBlock(readme, 'BADGE', badge);
  if (withBadge === null) {
    console.warn('! README.md 缺少 <!-- LICENSE:BADGE --> 标记，已跳过徽章更新');
  } else {
    readme = withBadge;
  }

  const withNote = replaceBlock(readme, 'NOTE', note);
  if (withNote === null) {
    console.warn('! README.md 缺少 <!-- LICENSE:NOTE --> 标记，已跳过说明更新');
  } else {
    readme = withNote;
  }

  if (withBadge !== null || withNote !== null) {
    fs.writeFileSync(readmePath, readme, 'utf8');
    console.log('✔ README 许可证段落已更新');
  }
}

console.log(`\n下一步：git add LICENSE README.md package.json${meta.notice ? ' NOTICE' : ''} && git commit -m "chore: adopt ${id} license"\n`);
