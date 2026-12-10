/*
 * 生成单词音频清单：
 *   node tools/audio/build-manifest.js
 * 默认读取 data/英语七上_外研版2024_提取数据.json，
 * 如存在 data/音频候选_字典API.json 则自动合并候选。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./audio-lib');

const ROOT = path.join(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'data', '英语七上_外研版2024_提取数据.json');
const CANDIDATES = path.join(ROOT, 'data', '音频候选_字典API.json');
const OUT_JSON = path.join(ROOT, 'data', '单词音频清单.json');
const OUT_JS = path.join(ROOT, 'js', 'audio-manifest.js');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function main() {
  const data = readJson(SOURCE);
  let manifest = lib.buildManifest(data, { sourceFile: path.relative(ROOT, SOURCE).replace(/\\/g, '/') });
  if (fs.existsSync(CANDIDATES)) {
    manifest = lib.applyCandidates(manifest, readJson(CANDIDATES));
  }
  fs.writeFileSync(OUT_JSON, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(OUT_JS, lib.browserModule(manifest), 'utf8');
  console.log('音频清单已生成：' + path.relative(ROOT, OUT_JSON));
  console.log('浏览器清单已生成：' + path.relative(ROOT, OUT_JS));
  console.log(JSON.stringify(manifest.stats, null, 2));
}

if (require.main === module) main();
module.exports = { SOURCE, CANDIDATES, OUT_JSON, OUT_JS, main };
