/*
 * 从 Free Dictionary API 拉取音频候选；不会自动下载或标记可用。
 * 运行：node tools/audio/fetch-candidates.js [数量上限]
 * 例如：node tools/audio/fetch-candidates.js 20
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./audio-lib');

const ROOT = path.join(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'data', '单词音频清单.json');
const OUT = path.join(ROOT, 'data', '音频候选_字典API.json');
const API = 'https://api.dictionaryapi.dev/api/v2/entries/en/';

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function fetchOne(word, fetchImpl) {
  const url = API + encodeURIComponent(word);
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status || 'unknown'));
  const json = await res.json();
  return lib.candidateFromApi(word, json);
}

async function main(argv) {
  const limitArg = Number(argv[2] || 0);
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const keys = lib.uniqueKeys(manifest);
  const keysToFetch = limitArg > 0 ? keys.slice(0, limitArg) : keys;
  const fetchImpl = global.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('当前 Node 版本不支持 fetch，请使用 Node 18+');

  const result = {
    schemaVersion: 1,
    fetchedAt: new Date().toISOString(),
    source: 'dictionaryapi.dev',
    licenseNote: '音频宿主与授权须人工复核；未 approved 的候选不会进入播放器。',
    items: {}
  };
  let okCount = 0;
  let failCount = 0;
  for (let i = 0; i < keysToFetch.length; i++) {
    const key = keysToFetch[i];
    try {
      const candidate = await fetchOne(key, fetchImpl);
      if (candidate) { result.items[key] = candidate; okCount++; }
      else failCount++;
    } catch (e) {
      failCount++;
      console.warn('跳过 ' + key + '：' + e.message);
    }
    if (i % 10 === 9) await sleep(300);
  }
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('候选已写入：' + path.relative(ROOT, OUT));
  console.log('成功 ' + okCount + '，失败/无结果 ' + failCount + '，总计 ' + keysToFetch.length);
}

if (require.main === module) main(process.argv).catch(function (e) { console.error(e); process.exit(1); });
module.exports = { API, fetchOne, main };
